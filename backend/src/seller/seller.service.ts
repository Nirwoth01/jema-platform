import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type {
  CreateSellerListingDto,
  CreateSellerProfileDto,
  CreateSellerVariantDto,
  UpdateSellerProfileDto,
  UpdateSellerListingDto,
  UpdateSellerStockDto,
  UpdateSellerVariantDto,
} from './seller.dto.js';

type SellerProfileRow = {
  id: string;
  displayName: string;
  slug: string;
  description: string | null;
  defaultCurrencyCode: 'CDF' | 'USD';
  profileStatus: 'pending' | 'active' | 'suspended' | 'closed';
  verificationStatus: 'not_started' | 'pending' | 'verified' | 'rejected' | 'expired';
  createdAt: Date;
  verificationNote?: string | null;
};

type SellerListingRow = {
  id: string;
  slug: string;
  categorySlug: string;
  title: string;
  description: string | null;
  listingType: 'product' | 'service';
  status: 'draft' | 'pending_review' | 'published' | 'paused' | 'rejected' | 'archived' | 'sold_out';
  price: string;
  currencyCode: 'CDF' | 'USD';
  priceNegotiable: boolean;
  conditionCode: 'new' | 'used' | 'refurbished' | null;
  serviceDurationMinutes: number | null;
  createdAt: Date;
  updatedAt: Date;
  stockQuantity: number | null;
  stockReservedQuantity: number | null;
  hasActiveVariants: boolean;
  media: { id: string; altText: string | null; sortOrder: number }[];
};

type SellerVariantRow = {
  id: string;
  label: string;
  isActive: boolean;
  priceOverride: string | null;
  currencyCode: 'CDF' | 'USD' | null;
  stockQuantity: number | null;
  stockReservedQuantity: number | null;
};

type OwnedListingRow = {
  id: string;
  sellerProfileId: string;
  listingType: 'product' | 'service';
  status: string;
  currencyCode: 'CDF' | 'USD';
};

const profileSelect = `
  SELECT id, display_name AS "displayName", slug, description,
         default_currency_code AS "defaultCurrencyCode",
         profile_status AS "profileStatus", verification_status AS "verificationStatus",
         created_at AS "createdAt",
         (SELECT reviewer_note FROM seller_verification_cases
          WHERE seller_profile_id = seller_profiles.id AND status = 'rejected'
          ORDER BY submitted_at DESC LIMIT 1) AS "verificationNote"
  FROM seller_profiles
  WHERE owner_user_id = $1 AND seller_type = 'merchant'
  LIMIT 1`;

const listingSelect = `
  SELECT l.id, l.slug, c.slug AS "categorySlug", COALESCE(t.title, l.slug) AS title, t.description,
         l.listing_type AS "listingType", l.status,
         l.base_price::text AS price, l.currency_code AS "currencyCode",
         l.price_negotiable AS "priceNegotiable", l.condition_code AS "conditionCode",
         CASE WHEN l.status = 'rejected' THEN
           (SELECT reason FROM moderation_actions
            WHERE target_type = 'listing' AND target_id = l.id AND action_code = 'listing_rejected'
            ORDER BY created_at DESC LIMIT 1)
         ELSE NULL END AS "moderationNote",
         l.service_duration_minutes AS "serviceDurationMinutes", l.created_at AS "createdAt",
         l.updated_at AS "updatedAt",
         (SELECT stock.on_hand_quantity FROM inventory_balances stock
          WHERE stock.listing_id = l.id AND stock.variant_id IS NULL
            AND stock.stock_owner_seller_profile_id = l.seller_profile_id) AS "stockQuantity",
         (SELECT stock.reserved_quantity FROM inventory_balances stock
          WHERE stock.listing_id = l.id AND stock.variant_id IS NULL
            AND stock.stock_owner_seller_profile_id = l.seller_profile_id) AS "stockReservedQuantity",
         EXISTS (SELECT 1 FROM listing_variants active_variant
                 WHERE active_variant.listing_id = l.id AND active_variant.is_active) AS "hasActiveVariants",
         COALESCE((SELECT json_agg(json_build_object('id', fa.id, 'altText', lm.alt_text, 'sortOrder', lm.sort_order)
                   ORDER BY lm.sort_order)
                   FROM listing_media lm JOIN file_assets fa ON fa.id = lm.file_asset_id
                   WHERE lm.listing_id = l.id), '[]'::json) AS media
  FROM listings l
  JOIN categories c ON c.id = l.category_id
  LEFT JOIN listing_translations t ON t.listing_id = l.id AND t.language_code = 'fr'`;

const statusTargets = {
  submit: { from: ['draft', 'rejected'], to: 'pending_review', message: 'Seules les annonces en brouillon ou refusées peuvent être soumises.' },
  withdraw: { from: ['pending_review'], to: 'draft', message: 'Cette annonce ne peut plus être retirée de la révision.' },
  pause: { from: ['published'], to: 'paused', message: 'Seule une annonce publiée peut être mise en pause.' },
  resume: { from: ['paused'], to: 'pending_review', message: 'Seule une annonce en pause peut être soumise à une nouvelle révision.' },
  archive: { from: ['draft', 'pending_review', 'published', 'paused', 'rejected', 'sold_out'], to: 'archived', message: 'Cette annonce est déjà archivée.' },
} as const;

type ListingAction = keyof typeof statusTargets;

function slugPart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64) || 'jema';
}

function isValidPrice(value: string, currencyCode: 'CDF' | 'USD'): boolean {
  const [whole = '0', fraction = ''] = value.split('.');
  const unsupportedDecimals = currencyCode === 'CDF' ? fraction : fraction.slice(2);
  return unsupportedDecimals.replace(/0/g, '') === ''
    && BigInt(`${whole}${fraction.padEnd(4, '0')}`) > 0n;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}

@Injectable()
export class SellerService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  async getWorkspace(userId: string) {
    const profileResult = await this.database.query<SellerProfileRow>(profileSelect, [userId]);
    const profile = profileResult.rows[0] ?? null;
    if (!profile) {
      return {
        profile: null,
        listings: [],
        counts: { total: 0, draft: 0, pendingReview: 0, published: 0, paused: 0, rejected: 0 },
      };
    }

    const [listingResult, countResult] = await Promise.all([
      this.database.query<SellerListingRow>(
        `${listingSelect}\nWHERE l.seller_profile_id = $1\nORDER BY l.created_at DESC, l.id DESC\nLIMIT 100`,
        [profile.id],
      ),
      this.database.query<{
        total: string;
        draft: string;
        pendingReview: string;
        published: string;
        paused: string;
        rejected: string;
      }>(
        `SELECT count(*)::text AS total,
                count(*) FILTER (WHERE status = 'draft')::text AS draft,
                count(*) FILTER (WHERE status = 'pending_review')::text AS "pendingReview",
                count(*) FILTER (WHERE status = 'published')::text AS published,
                count(*) FILTER (WHERE status = 'paused')::text AS paused,
                count(*) FILTER (WHERE status = 'rejected')::text AS rejected
         FROM listings WHERE seller_profile_id = $1`,
        [profile.id],
      ),
    ]);
    const counts = countResult.rows[0];

    return {
      profile: this.mapProfile(profile),
      listings: listingResult.rows.map((listing) => this.mapListing(listing)),
      counts: {
        total: Number(counts?.total ?? 0),
        draft: Number(counts?.draft ?? 0),
        pendingReview: Number(counts?.pendingReview ?? 0),
        published: Number(counts?.published ?? 0),
        paused: Number(counts?.paused ?? 0),
        rejected: Number(counts?.rejected ?? 0),
      },
    };
  }

  async getReviewQueue() {
    const [sellerCases, listingResult] = await Promise.all([
      this.database.query<{
        id: string;
        displayName: string;
        slug: string;
        description: string | null;
        caseId: string;
        submittedAt: Date;
        firstName: string;
        lastName: string | null;
        email: string | null;
        phoneE164: string | null;
      }>(
        `SELECT sp.id, sp.display_name AS "displayName", sp.slug, sp.description,
                verification_case.id AS "caseId", verification_case.submitted_at AS "submittedAt",
                u.first_name AS "firstName", u.last_name AS "lastName", u.email, u.phone_e164 AS "phoneE164"
         FROM seller_profiles sp
         JOIN LATERAL (
           SELECT id, submitted_at FROM seller_verification_cases
           WHERE seller_profile_id = sp.id AND status IN ('submitted', 'in_review', 'needs_information')
           ORDER BY submitted_at DESC LIMIT 1
         ) verification_case ON true
         JOIN users u ON u.id = sp.owner_user_id
         WHERE sp.seller_type = 'merchant' AND sp.verification_status = 'pending'
         ORDER BY verification_case.submitted_at ASC, sp.id
         LIMIT 100`,
      ),
      this.database.query<SellerListingRow & { sellerName: string; sellerVerificationStatus: string }>(
        `${listingSelect.replace(
          'SELECT l.id,',
          'SELECT s.display_name AS "sellerName", s.verification_status AS "sellerVerificationStatus", l.id,',
        )}
         JOIN seller_profiles s ON s.id = l.seller_profile_id
         WHERE l.status = 'pending_review'
         ORDER BY l.updated_at ASC, l.id
         LIMIT 100`,
      ),
    ]);

    return {
      sellers: sellerCases.rows.map((seller) => ({ ...seller, submittedAt: seller.submittedAt.toISOString() })),
      listings: listingResult.rows.map((listing) => ({
        ...this.mapListing(listing),
        sellerName: listing.sellerName,
        sellerVerificationStatus: listing.sellerVerificationStatus,
      })),
    };
  }

  async createProfile(userId: string, dto: CreateSellerProfileDto) {
    const slug = `${slugPart(dto.displayName)}-${randomBytes(6).toString('hex')}`;
    try {
      const profile = await this.database.transaction(async (client) => {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM seller_profiles WHERE owner_user_id = $1 AND seller_type = 'merchant' LIMIT 1 FOR UPDATE`,
          [userId],
        );
        if (existing.rows[0]) throw new ConflictException('Un espace vendeur existe déjà pour ce compte.');

        const inserted = await client.query<SellerProfileRow>(
          `INSERT INTO seller_profiles (
             owner_user_id, seller_type, display_name, slug, description, default_currency_code,
             profile_status, verification_status
           ) VALUES ($1, 'merchant', $2, $3, $4, $5, 'pending', 'pending')
           RETURNING id, display_name AS "displayName", slug, description,
                     default_currency_code AS "defaultCurrencyCode",
                     profile_status AS "profileStatus", verification_status AS "verificationStatus",
                     created_at AS "createdAt"`,
          [userId, dto.displayName, slug, dto.description || null, dto.defaultCurrencyCode ?? 'CDF'],
        );
        const created = inserted.rows[0];
        if (!created) throw new Error('La création de l’espace vendeur a échoué.');

        await client.query(
          `INSERT INTO seller_verification_cases (seller_profile_id, submitted_by_user_id, status)
           VALUES ($1, $2, 'submitted')`,
          [created.id, userId],
        );
        const role = await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           SELECT $1, id FROM roles WHERE code = 'seller'
           ON CONFLICT (user_id, role_id) DO NOTHING`,
          [userId],
        );
        if (role.rowCount !== 1) {
          const existingRole = await client.query(
            `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = $1 AND r.code = 'seller' LIMIT 1`,
            [userId],
          );
          if (existingRole.rowCount !== 1) throw new Error('Le rôle vendeur est indisponible.');
        }
        return created;
      });
      return this.mapProfile(profile);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Un espace vendeur existe déjà pour ce compte.');
      }
      throw error;
    }
  }

  async updateProfile(userId: string, dto: UpdateSellerProfileDto) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Fournissez au moins un champ à modifier.');
    }
    const profile = await this.database.transaction(async (client) => {
      const currentResult = await client.query<SellerProfileRow>(`${profileSelect} FOR UPDATE`, [userId]);
      const current = currentResult.rows[0];
      if (!current) throw new NotFoundException('Espace vendeur introuvable.');
      if (!['rejected', 'expired'].includes(current.verificationStatus)) {
        throw new BadRequestException('Votre espace peut être modifié après un refus ou l’expiration de sa vérification.');
      }
      const displayName = dto.displayName ?? current.displayName;
      const slug = dto.displayName ? `${slugPart(displayName)}-${randomBytes(6).toString('hex')}` : current.slug;
      const updated = await client.query<SellerProfileRow>(
        `UPDATE seller_profiles
         SET display_name = $2, slug = $3, description = $4, default_currency_code = $5
         WHERE id = $1
         RETURNING id, display_name AS "displayName", slug, description,
                   default_currency_code AS "defaultCurrencyCode", profile_status AS "profileStatus",
                   verification_status AS "verificationStatus", created_at AS "createdAt"`,
        [current.id, displayName, slug, dto.description === undefined ? current.description : dto.description || null,
          dto.defaultCurrencyCode ?? current.defaultCurrencyCode],
      );
      const result = updated.rows[0];
      if (!result) throw new NotFoundException('Espace vendeur introuvable.');
      return result;
    });
    return this.mapProfile(profile);
  }

  async resubmitVerification(userId: string) {
    const result = await this.database.transaction(async (client) => {
      const profileResult = await client.query<SellerProfileRow>(
        `${profileSelect} FOR UPDATE`,
        [userId],
      );
      const profile = profileResult.rows[0];
      if (!profile) throw new NotFoundException('Espace vendeur introuvable.');
      if (!['rejected', 'expired'].includes(profile.verificationStatus)) {
        throw new BadRequestException('Votre espace ne nécessite pas de nouvelle demande de vérification.');
      }
      await client.query(
        `INSERT INTO seller_verification_cases (seller_profile_id, submitted_by_user_id, status)
         VALUES ($1, $2, 'submitted')`,
        [profile.id, userId],
      );
      const updated = await client.query<SellerProfileRow>(
        `UPDATE seller_profiles SET verification_status = 'pending'
         WHERE id = $1
         RETURNING id, display_name AS "displayName", slug, description,
                   default_currency_code AS "defaultCurrencyCode", profile_status AS "profileStatus",
                   verification_status AS "verificationStatus", created_at AS "createdAt"`,
        [profile.id],
      );
      const nextProfile = updated.rows[0];
      if (!nextProfile) throw new NotFoundException('Espace vendeur introuvable.');
      return nextProfile;
    });
    return this.mapProfile(result);
  }

  async reviewSeller(sellerProfileId: string, moderatorId: string, approve: boolean, reviewerNote?: string) {
    if (!approve && !reviewerNote?.trim()) throw new BadRequestException('Indiquez le motif du refus.');
    const reviewed = await this.database.transaction(async (client) => {
      const profileResult = await client.query<SellerProfileRow & { ownerUserId: string }>(
        `SELECT id, owner_user_id AS "ownerUserId", display_name AS "displayName", slug, description,
                default_currency_code AS "defaultCurrencyCode", profile_status AS "profileStatus",
                verification_status AS "verificationStatus", created_at AS "createdAt"
         FROM seller_profiles WHERE id = $1 AND seller_type = 'merchant' LIMIT 1 FOR UPDATE`,
        [sellerProfileId],
      );
      const profile = profileResult.rows[0];
      if (!profile) throw new NotFoundException('Espace vendeur introuvable.');
      if (profile.verificationStatus !== 'pending') {
        throw new BadRequestException('Cette demande vendeur a déjà été traitée.');
      }
      const caseResult = await client.query<{ id: string }>(
        `SELECT id FROM seller_verification_cases
         WHERE seller_profile_id = $1 AND status IN ('submitted', 'in_review', 'needs_information')
         ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE`,
        [sellerProfileId],
      );
      const verificationCase = caseResult.rows[0];
      if (!verificationCase) throw new BadRequestException('Aucune demande de vérification active.');

      await client.query(
        `UPDATE seller_verification_cases
         SET status = $2, assigned_to_user_id = $3, reviewer_note = $4, resolved_at = now()
         WHERE id = $1`,
        [verificationCase.id, approve ? 'approved' : 'rejected', moderatorId, reviewerNote?.trim() || null],
      );
      const updated = await client.query<SellerProfileRow>(
        `UPDATE seller_profiles
         SET profile_status = $2, verification_status = $3
         WHERE id = $1
         RETURNING id, display_name AS "displayName", slug, description,
                   default_currency_code AS "defaultCurrencyCode", profile_status AS "profileStatus",
                   verification_status AS "verificationStatus", created_at AS "createdAt"`,
        [sellerProfileId, approve ? 'active' : 'pending', approve ? 'verified' : 'rejected'],
      );
      await client.query(
        `INSERT INTO moderation_actions (moderator_user_id, target_type, target_id, action_code, reason)
         VALUES ($1, 'seller_profile', $2, $3, $4)`,
        [moderatorId, sellerProfileId, approve ? 'seller_approved' : 'seller_rejected', reviewerNote?.trim() || null],
      );
      await this.notifications.createInTransaction(client, profile.ownerUserId, {
        type: 'seller_review',
        title: approve ? 'Votre espace vendeur est vérifié' : 'Votre demande vendeur nécessite une correction',
        body: approve
          ? 'Votre boutique peut maintenant publier des annonces sur Jema.'
          : `Consultez la note de révision et mettez à jour votre demande.${reviewerNote?.trim() ? ` Motif : ${reviewerNote.trim()}` : ''}`,
        payload: { sellerProfileId },
      });
      const result = updated.rows[0];
      if (!result) throw new NotFoundException('Espace vendeur introuvable.');
      return result;
    });
    return this.mapProfile(reviewed);
  }

  async reviewListing(listingId: string, moderatorId: string, approve: boolean, reviewerNote?: string) {
    if (!approve && !reviewerNote?.trim()) throw new BadRequestException('Indiquez le motif du refus.');
    await this.database.transaction(async (client) => {
      const listingResult = await client.query<{
        id: string;
        slug: string;
        title: string;
        ownerUserId: string | null;
        status: string;
        profileStatus: string;
        verificationStatus: string;
      }>(
        `SELECT l.id, l.slug, COALESCE(t.title, l.slug) AS title,
                s.owner_user_id AS "ownerUserId", l.status,
                s.profile_status AS "profileStatus", s.verification_status AS "verificationStatus"
         FROM listings l JOIN seller_profiles s ON s.id = l.seller_profile_id
         LEFT JOIN listing_translations t ON t.listing_id = l.id AND t.language_code = 'fr'
         WHERE l.id = $1 LIMIT 1 FOR UPDATE OF l, s`,
        [listingId],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.status !== 'pending_review') throw new BadRequestException('Cette annonce n’est plus en attente de révision.');
      if (approve && (listing.profileStatus !== 'active' || listing.verificationStatus !== 'verified')) {
        throw new BadRequestException('Le vendeur doit être vérifié avant la publication de ses annonces.');
      }
      await client.query(
        `UPDATE listings
         SET status = $2, published_at = CASE WHEN $2 = 'published' THEN COALESCE(published_at, now()) ELSE published_at END
         WHERE id = $1`,
        [listingId, approve ? 'published' : 'rejected'],
      );
      await client.query(
        `INSERT INTO moderation_actions (moderator_user_id, target_type, target_id, action_code, reason)
         VALUES ($1, 'listing', $2, $3, $4)`,
        [moderatorId, listingId, approve ? 'listing_published' : 'listing_rejected', reviewerNote?.trim() || null],
      );
      if (listing.ownerUserId) {
        await this.notifications.createInTransaction(client, listing.ownerUserId, {
          type: 'listing_review',
          title: approve ? 'Votre annonce est publiée' : 'Votre annonce nécessite une correction',
          body: approve
            ? `« ${listing.title} » est maintenant visible dans le catalogue Jema.`
            : `Consultez la note de révision et modifiez « ${listing.title} ».${reviewerNote?.trim() ? ` Motif : ${reviewerNote.trim()}` : ''}`,
          payload: { listingId, listingSlug: listing.slug, status: approve ? 'published' : 'rejected' },
        });
      }
    });
    const result = await this.database.query<SellerListingRow>(`${listingSelect} WHERE l.id = $1 LIMIT 1`, [listingId]);
    const listing = result.rows[0];
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    return this.mapListing(listing);
  }

  async createListing(userId: string, dto: CreateSellerListingDto) {
    if (!isValidPrice(dto.price, dto.currencyCode)) {
      throw new BadRequestException(dto.currencyCode === 'CDF'
        ? 'Le prix en CDF doit être un montant positif sans fraction.'
        : 'Le prix en USD doit être positif et ne pas dépasser deux décimales.');
    }
    if (dto.listingType === 'product' && dto.serviceDurationMinutes !== undefined) {
      throw new BadRequestException('La durée concerne uniquement les services.');
    }
    if (dto.listingType === 'service' && dto.conditionCode !== undefined && dto.conditionCode !== 'new') {
      throw new BadRequestException('Un service ne peut pas avoir l’état usagé ou reconditionné.');
    }

    const slug = `${slugPart(dto.title)}-${randomBytes(3).toString('hex')}`;
    const listingId = await this.database.transaction(async (client) => {
      const sellerResult = await client.query<{ id: string; profile_status: string }>(
        `SELECT id, profile_status FROM seller_profiles
         WHERE owner_user_id = $1 AND seller_type = 'merchant'
         LIMIT 1 FOR UPDATE`,
        [userId],
      );
      const seller = sellerResult.rows[0];
      if (!seller) throw new BadRequestException('Créez d’abord votre espace vendeur.');
      if (seller.profile_status === 'suspended' || seller.profile_status === 'closed') {
        throw new BadRequestException('Votre espace vendeur ne peut pas publier d’annonces.');
      }

      const categoryResult = await client.query<{ id: string; category_kind: string }>(
        `SELECT id, category_kind FROM categories WHERE slug = $1 AND is_active FOR SHARE`,
        [dto.categorySlug],
      );
      const category = categoryResult.rows[0];
      if (!category) throw new BadRequestException('Cette catégorie n’est pas disponible.');
      if (category.category_kind !== dto.listingType && category.category_kind !== 'both') {
        throw new BadRequestException('Cette catégorie ne correspond pas au type d’annonce choisi.');
      }

      const status = dto.submitForReview ? 'pending_review' : 'draft';
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO listings (
           seller_profile_id, category_id, listing_type, sale_model, status, slug,
           condition_code, base_price, currency_code, price_negotiable, service_duration_minutes
         ) VALUES ($1, $2, $3, 'marketplace', $4, $5, $6, $7::numeric, $8, $9, $10)
         RETURNING id`,
        [
          seller.id,
          category.id,
          dto.listingType,
          status,
          slug,
          dto.listingType === 'product' ? dto.conditionCode ?? 'new' : null,
          dto.price,
          dto.currencyCode,
          dto.priceNegotiable ?? false,
          dto.listingType === 'service' ? dto.serviceDurationMinutes ?? null : null,
        ],
      );
      const created = inserted.rows[0];
      if (!created) throw new Error('La création de l’annonce a échoué.');
      await client.query(
        `INSERT INTO listing_translations (listing_id, language_code, title, description)
         VALUES ($1, 'fr', $2, $3)`,
        [created.id, dto.title, dto.description],
      );
      return created.id;
    });

    return this.getOwnedListing(userId, listingId);
  }

  async getVariants(userId: string, listingId: string) {
    const listingResult = await this.database.query<OwnedListingRow & { title: string; price: string }>(
      `SELECT l.id, l.seller_profile_id AS "sellerProfileId", l.listing_type AS "listingType",
              l.status, l.currency_code AS "currencyCode", l.base_price::text AS price,
              COALESCE(translation.title, l.slug) AS title
       FROM listings l
       JOIN seller_profiles s ON s.id = l.seller_profile_id
       LEFT JOIN listing_translations translation ON translation.listing_id = l.id AND translation.language_code = 'fr'
       WHERE l.id = $1 AND s.owner_user_id = $2 AND s.seller_type = 'merchant'
       LIMIT 1`,
      [listingId, userId],
    );
    const listing = listingResult.rows[0];
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    if (listing.listingType !== 'product') throw new BadRequestException('Les variantes concernent uniquement les biens.');

    const variantsResult = await this.database.query<SellerVariantRow>(
      `SELECT variant.id, variant.label, variant.is_active AS "isActive",
              variant.price_override::text AS "priceOverride", variant.currency_code AS "currencyCode",
              stock.on_hand_quantity AS "stockQuantity", stock.reserved_quantity AS "stockReservedQuantity"
       FROM listing_variants variant
       LEFT JOIN inventory_balances stock
         ON stock.listing_id = variant.listing_id AND stock.variant_id = variant.id
        AND stock.stock_owner_seller_profile_id = $2
       WHERE variant.listing_id = $1
       ORDER BY variant.created_at, variant.id`,
      [listingId, listing.sellerProfileId],
    );

    return {
      listing: { id: listing.id, title: listing.title, status: listing.status, currencyCode: listing.currencyCode, price: listing.price },
      variants: variantsResult.rows,
    };
  }

  async createVariant(userId: string, listingId: string, dto: CreateSellerVariantDto) {
    this.assertVariantPrice(dto.priceOverride, dto.currencyCode);
    await this.database.transaction(async (client) => {
      const listing = await this.lockOwnedListing(client, userId, listingId);
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.listingType !== 'product') throw new BadRequestException('Les variantes concernent uniquement les biens.');
      this.assertVariantContentEditable(listing.status);

      const countResult = await client.query<{ count: number }>(
        'SELECT count(*)::integer AS count FROM listing_variants WHERE listing_id = $1 AND is_active',
        [listingId],
      );
      if ((countResult.rows[0]?.count ?? 0) >= 50) {
        throw new BadRequestException('Une annonce peut contenir au maximum 50 variantes actives.');
      }
      await this.assertVariantLabelAvailable(client, listingId, dto.label);

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO listing_variants (listing_id, label, price_override, currency_code)
         VALUES ($1, $2, $3::numeric, $4) RETURNING id`,
        [listingId, dto.label, dto.priceOverride ?? null, dto.currencyCode ?? null],
      );
      const variant = inserted.rows[0];
      if (!variant) throw new Error('La variante n’a pas pu être créée.');

      const balance = await client.query<{ id: string }>(
        `INSERT INTO inventory_balances (
           listing_id, variant_id, stock_owner_seller_profile_id, on_hand_quantity, reserved_quantity
         ) VALUES ($1, $2, $3, $4, 0) RETURNING id`,
        [listingId, variant.id, listing.sellerProfileId, dto.quantity],
      );
      const inventory = balance.rows[0];
      if (!inventory) throw new Error('Le stock initial de la variante n’a pas pu être créé.');
      if (dto.quantity > 0) {
        await client.query(
          `INSERT INTO stock_movements (inventory_balance_id, movement_type, quantity_delta, note, actor_user_id)
           VALUES ($1, 'received', $2, $3, $4)`,
          [inventory.id, dto.quantity, `Stock initial de la variante « ${dto.label} ».`, userId],
        );
      }
      if (listing.status !== 'draft') {
        await client.query("UPDATE listings SET status = 'draft', updated_at = now() WHERE id = $1", [listingId]);
      }
    });
    return this.getVariants(userId, listingId);
  }

  async transitionListing(userId: string, listingId: string, action: ListingAction) {
    const transition = statusTargets[action];
    const profile = await this.database.query<{ id: string }>(profileSelect, [userId]);
    const sellerId = profile.rows[0]?.id;
    if (!sellerId) throw new NotFoundException('Espace vendeur introuvable.');

    const changed = await this.database.query<{ id: string }>(
      `UPDATE listings
       SET status = $3
       WHERE id = $1 AND seller_profile_id = $2 AND status = ANY($4::text[])
       RETURNING id`,
      [listingId, sellerId, transition.to, transition.from],
    );
    if (!changed.rows[0]) {
      const current = await this.database.query<{ status: string }>(
        'SELECT status FROM listings WHERE id = $1 AND seller_profile_id = $2 LIMIT 1',
        [listingId, sellerId],
      );
      if (!current.rows[0]) throw new NotFoundException('Annonce introuvable.');
      throw new BadRequestException(transition.message);
    }
    return this.getOwnedListing(userId, listingId);
  }

  async updateListing(userId: string, listingId: string, dto: UpdateSellerListingDto) {
    const hasChanges = Object.values(dto).some((value) => value !== undefined);
    if (!hasChanges) throw new BadRequestException('Fournissez au moins un champ à modifier.');

    await this.database.transaction(async (client) => {
      const listingResult = await client.query<{
        id: string;
        sellerProfileId: string;
        categoryId: string;
        categorySlug: string;
        listingType: 'product' | 'service';
        status: string;
        price: string;
        currencyCode: 'CDF' | 'USD';
        priceNegotiable: boolean;
        conditionCode: 'new' | 'used' | 'refurbished' | null;
  moderationNote?: string | null;
        serviceDurationMinutes: number | null;
        title: string;
        description: string | null;
      }>(
        `SELECT l.id, l.seller_profile_id AS "sellerProfileId", l.category_id AS "categoryId",
                c.slug AS "categorySlug", l.listing_type AS "listingType", l.status,
                l.base_price::text AS price, l.currency_code AS "currencyCode",
                l.price_negotiable AS "priceNegotiable", l.condition_code AS "conditionCode",
                l.service_duration_minutes AS "serviceDurationMinutes",
                t.title, t.description
         FROM listings l
         JOIN seller_profiles s ON s.id = l.seller_profile_id
         JOIN categories c ON c.id = l.category_id
         JOIN listing_translations t ON t.listing_id = l.id AND t.language_code = 'fr'
         WHERE l.id = $1 AND s.owner_user_id = $2 AND s.seller_type = 'merchant'
         LIMIT 1 FOR UPDATE OF l`,
        [listingId, userId],
      );
      const current = listingResult.rows[0];
      if (!current) throw new NotFoundException('Annonce introuvable.');
      if (!['draft', 'rejected', 'paused'].includes(current.status)) {
        throw new BadRequestException('Une annonce en cours de révision ou publiée ne peut pas être modifiée.');
      }

      const listingType = dto.listingType ?? current.listingType;
      const price = dto.price ?? current.price;
      const currencyCode = dto.currencyCode ?? current.currencyCode;
      if (!isValidPrice(price, currencyCode)) {
        throw new BadRequestException(currencyCode === 'CDF'
          ? 'Le prix en CDF doit être un montant positif sans fraction.'
          : 'Le prix en USD doit être positif et ne pas dépasser deux décimales.');
      }
      const conditionCode = listingType === 'product'
        ? dto.conditionCode === null ? null : dto.conditionCode ?? current.conditionCode ?? 'new'
        : null;
      const serviceDuration = listingType === 'service'
        ? dto.serviceDurationMinutes === null ? null : dto.serviceDurationMinutes ?? current.serviceDurationMinutes
        : null;
      if (listingType === 'service' && dto.conditionCode && dto.conditionCode !== 'new') {
        throw new BadRequestException('Un service ne peut pas avoir l’état usagé ou reconditionné.');
      }
      if (listingType === 'product' && dto.serviceDurationMinutes !== undefined && dto.serviceDurationMinutes !== null) {
        throw new BadRequestException('La durée concerne uniquement les services.');
      }

      const categorySlug = dto.categorySlug ?? current.categorySlug;
      const categoryResult = await client.query<{ id: string; category_kind: string }>(
        'SELECT id, category_kind FROM categories WHERE slug = $1 AND is_active FOR SHARE',
        [categorySlug],
      );
      const category = categoryResult.rows[0];
      if (!category) throw new BadRequestException('Cette catégorie n’est pas disponible.');
      if (category.category_kind !== listingType && category.category_kind !== 'both') {
        throw new BadRequestException('Cette catégorie ne correspond pas au type d’annonce choisi.');
      }

      await client.query(
        `UPDATE listings
         SET category_id = $2, listing_type = $3, condition_code = $4,
             base_price = $5::numeric, currency_code = $6,
             price_negotiable = $7, service_duration_minutes = $8, status = 'draft'
         WHERE id = $1`,
        [
          current.id,
          category.id,
          listingType,
          conditionCode,
          price,
          currencyCode,
          dto.priceNegotiable ?? current.priceNegotiable,
          serviceDuration,
        ],
      );
      await client.query(
        `UPDATE listing_translations SET title = $2, description = $3
         WHERE listing_id = $1 AND language_code = 'fr'`,
        [current.id, dto.title ?? current.title, dto.description ?? current.description],
      );
    });

    return this.getOwnedListing(userId, listingId);
  }

  async updateStock(userId: string, listingId: string, dto: UpdateSellerStockDto) {
    return this.database.transaction(async (client) => {
      const listing = await this.lockOwnedListing(client, userId, listingId);
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.listingType !== 'product') {
        throw new BadRequestException('Le stock concerne uniquement les biens.');
      }
      return this.setInventoryQuantity(client, userId, listing, null, dto.quantity);
    });
  }

  async updateVariant(userId: string, listingId: string, variantId: string, dto: UpdateSellerVariantDto) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Fournissez au moins un champ à modifier.');
    }

    await this.database.transaction(async (client) => {
      const listing = await this.lockOwnedListing(client, userId, listingId);
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.listingType !== 'product') throw new BadRequestException('Les variantes concernent uniquement les biens.');
      this.assertVariantContentEditable(listing.status);

      const currentResult = await client.query<{
        id: string;
        label: string;
        priceOverride: string | null;
        currencyCode: 'CDF' | 'USD' | null;
      }>(
        `SELECT id, label, price_override::text AS "priceOverride", currency_code AS "currencyCode"
         FROM listing_variants
         WHERE id = $1 AND listing_id = $2 AND is_active
         FOR UPDATE`,
        [variantId, listingId],
      );
      const current = currentResult.rows[0];
      if (!current) throw new NotFoundException('Variante introuvable.');

      const label = dto.label?.trim() ?? current.label;
      await this.assertVariantLabelAvailable(client, listingId, label, variantId);
      const priceOverride = dto.priceOverride === undefined ? current.priceOverride : dto.priceOverride;
      const currencyCode = dto.currencyCode === undefined ? current.currencyCode : dto.currencyCode;
      this.assertVariantPrice(priceOverride, currencyCode);

      await client.query(
        `UPDATE listing_variants
         SET label = $3, price_override = $4::numeric, currency_code = $5
         WHERE id = $1 AND listing_id = $2`,
        [variantId, listingId, label, priceOverride, currencyCode],
      );
      if (listing.status !== 'draft') {
        await client.query("UPDATE listings SET status = 'draft', updated_at = now() WHERE id = $1", [listingId]);
      }
    });
    return this.getVariants(userId, listingId);
  }

  async deactivateVariant(userId: string, listingId: string, variantId: string) {
    await this.database.transaction(async (client) => {
      const listing = await this.lockOwnedListing(client, userId, listingId);
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.listingType !== 'product') throw new BadRequestException('Les variantes concernent uniquement les biens.');
      this.assertVariantContentEditable(listing.status);

      const variant = await client.query<{ id: string }>(
        `SELECT id FROM listing_variants
         WHERE id = $1 AND listing_id = $2 AND is_active
         FOR UPDATE`,
        [variantId, listingId],
      );
      if (!variant.rows[0]) throw new NotFoundException('Variante introuvable.');

      const balance = await client.query<{ reservedQuantity: number }>(
        `SELECT reserved_quantity AS "reservedQuantity" FROM inventory_balances
         WHERE listing_id = $1 AND variant_id = $2 AND stock_owner_seller_profile_id = $3
         FOR UPDATE`,
        [listingId, variantId, listing.sellerProfileId],
      );
      if ((balance.rows[0]?.reservedQuantity ?? 0) > 0) {
        throw new BadRequestException('Cette variante ne peut pas être retirée tant que des unités sont réservées.');
      }

      await client.query('UPDATE listing_variants SET is_active = false WHERE id = $1', [variantId]);
      if (listing.status !== 'draft') {
        await client.query("UPDATE listings SET status = 'draft', updated_at = now() WHERE id = $1", [listingId]);
      }
    });
  }

  async updateVariantStock(userId: string, listingId: string, variantId: string, dto: UpdateSellerStockDto) {
    return this.database.transaction(async (client) => {
      const listing = await this.lockOwnedListing(client, userId, listingId);
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      if (listing.listingType !== 'product') throw new BadRequestException('Le stock concerne uniquement les biens.');

      const variant = await client.query<{ id: string }>(
        `SELECT id FROM listing_variants
         WHERE id = $1 AND listing_id = $2 AND is_active
         FOR UPDATE`,
        [variantId, listingId],
      );
      if (!variant.rows[0]) throw new NotFoundException('Variante introuvable.');

      return this.setInventoryQuantity(client, userId, listing, variantId, dto.quantity);
    });
  }

  private async lockOwnedListing(client: PoolClient, userId: string, listingId: string): Promise<OwnedListingRow | null> {
    const result = await client.query<OwnedListingRow>(
      `SELECT l.id, l.seller_profile_id AS "sellerProfileId", l.listing_type AS "listingType",
              l.status, l.currency_code AS "currencyCode"
       FROM listings l
       JOIN seller_profiles s ON s.id = l.seller_profile_id
       WHERE l.id = $1 AND s.owner_user_id = $2 AND s.seller_type = 'merchant'
       LIMIT 1 FOR UPDATE OF l`,
      [listingId, userId],
    );
    return result.rows[0] ?? null;
  }

  private assertVariantContentEditable(status: string) {
    if (!['draft', 'rejected', 'paused'].includes(status)) {
      throw new BadRequestException('Retirez l’annonce de la révision ou mettez-la en pause avant de modifier ses variantes.');
    }
  }

  private assertVariantPrice(
    priceOverride: string | null | undefined,
    currencyCode: 'CDF' | 'USD' | null | undefined,
  ) {
    const hasPrice = typeof priceOverride === 'string';
    const hasCurrency = currencyCode !== undefined && currencyCode !== null;
    if (hasPrice !== hasCurrency) {
      throw new BadRequestException('Le prix spécifique et sa devise doivent être fournis ensemble.');
    }
    if (hasPrice && currencyCode && !isValidPrice(priceOverride, currencyCode)) {
      throw new BadRequestException(currencyCode === 'CDF'
        ? 'Le prix de la variante en CDF doit être positif et sans fraction.'
        : 'Le prix de la variante en USD doit être positif et ne pas dépasser deux décimales.');
    }
  }

  private async assertVariantLabelAvailable(
    client: PoolClient,
    listingId: string,
    label: string,
    excludeVariantId?: string,
  ) {
    const result = excludeVariantId
      ? await client.query<{ id: string }>(
        `SELECT id FROM listing_variants
         WHERE listing_id = $1 AND is_active AND lower(label) = lower($2) AND id <> $3
         LIMIT 1`,
        [listingId, label, excludeVariantId],
      )
      : await client.query<{ id: string }>(
        `SELECT id FROM listing_variants
         WHERE listing_id = $1 AND is_active AND lower(label) = lower($2)
         LIMIT 1`,
        [listingId, label],
      );
    if (result.rows[0]) throw new ConflictException('Une variante active porte déjà ce nom.');
  }

  private async setInventoryQuantity(
    client: PoolClient,
    userId: string,
    listing: OwnedListingRow,
    variantId: string | null,
    quantity: number,
  ) {
    if (!variantId) {
      const activeVariants = await client.query<{ exists: boolean }>(
        'SELECT EXISTS(SELECT 1 FROM listing_variants WHERE listing_id = $1 AND is_active) AS exists',
        [listing.id],
      );
      if (activeVariants.rows[0]?.exists) {
        throw new BadRequestException('Choisissez une variante pour modifier le stock de ce bien.');
      }
    }

    await client.query(
      `INSERT INTO inventory_balances (
         listing_id, variant_id, stock_owner_seller_profile_id, on_hand_quantity, reserved_quantity
       ) VALUES ($1, $2, $3, 0, 0)
       ON CONFLICT (listing_id, variant_id, stock_owner_seller_profile_id) DO NOTHING`,
      [listing.id, variantId, listing.sellerProfileId],
    );
    const balanceResult = await client.query<{
      id: string;
      onHandQuantity: number;
      reservedQuantity: number;
    }>(
      `SELECT id, on_hand_quantity AS "onHandQuantity", reserved_quantity AS "reservedQuantity"
       FROM inventory_balances
       WHERE listing_id = $1 AND variant_id IS NOT DISTINCT FROM $2 AND stock_owner_seller_profile_id = $3
       FOR UPDATE`,
      [listing.id, variantId, listing.sellerProfileId],
    );
    const balance = balanceResult.rows[0];
    if (!balance) throw new Error('Le solde du stock est introuvable après sa création.');
    if (quantity < balance.reservedQuantity) {
      throw new BadRequestException(
        `La quantité ne peut pas être inférieure au stock réservé (${balance.reservedQuantity}).`,
      );
    }

    const quantityDelta = quantity - balance.onHandQuantity;
    if (quantityDelta !== 0) {
      await client.query(
        'UPDATE inventory_balances SET on_hand_quantity = $2, updated_at = now() WHERE id = $1',
        [balance.id, quantity],
      );
      await client.query(
        `INSERT INTO stock_movements (
           inventory_balance_id, movement_type, quantity_delta, note, actor_user_id
         ) VALUES ($1, $2, $3, $4, $5)`,
        [
          balance.id,
          quantityDelta > 0 ? 'received' : 'adjustment',
          quantityDelta,
          variantId ? 'Mise à jour manuelle du stock d’une variante.' : 'Mise à jour manuelle du stock depuis l’espace vendeur.',
          userId,
        ],
      );
    }

    return {
      quantity,
      reservedQuantity: balance.reservedQuantity,
      availableQuantity: quantity - balance.reservedQuantity,
    };
  }

  private async getOwnedListing(userId: string, listingId: string) {
    const result = await this.database.query<SellerListingRow>(
      `${listingSelect}
       JOIN seller_profiles s ON s.id = l.seller_profile_id
       WHERE l.id = $1 AND s.owner_user_id = $2 AND s.seller_type = 'merchant'
       LIMIT 1`,
      [listingId, userId],
    );
    const listing = result.rows[0];
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    return this.mapListing(listing);
  }

  private mapProfile(profile: SellerProfileRow) {
    return { ...profile, createdAt: profile.createdAt.toISOString() };
  }

  private mapListing(listing: SellerListingRow) {
    return {
      ...listing,
      createdAt: listing.createdAt.toISOString(),
      updatedAt: listing.updatedAt.toISOString(),
    };
  }
}
