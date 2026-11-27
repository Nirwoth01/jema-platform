import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { CatalogCategoriesQueryDto, CatalogListingDetailQueryDto, CatalogListingsQueryDto } from './catalog.dto.js';

type CatalogCategoryRow = {
  id: string;
  slug: string;
  name: string;
  kind: 'product' | 'service' | 'both';
};

type CatalogSellerRow = {
  slug: string;
  displayName: string;
  listingCount: number;
};

type CatalogSellerProfileRow = {
  id: string;
  slug: string;
  displayName: string;
  description: string | null;
  locationName: string | null;
  listingCount: number;
  createdAt: Date;
};

type CatalogListingRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  categorySlug: string;
  categoryName: string;
  type: 'product' | 'service';
  price: string;
  currency: 'CDF' | 'USD';
  negotiable: boolean;
  locationName: string | null;
  sellerName: string;
  publishedAt: Date | null;
  media: { id: string; altText: string | null; sortOrder: number }[];
};

const sortOrders = {
  recent: 'l.published_at DESC NULLS LAST, l.id DESC',
  price_asc: 'l.base_price ASC, l.currency_code ASC, l.published_at DESC NULLS LAST, l.id DESC',
  price_desc: 'l.base_price DESC, l.currency_code ASC, l.published_at DESC NULLS LAST, l.id DESC',
} as const;

function decimalUnits(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
}

@Injectable()
export class CatalogService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async categories(query: CatalogCategoriesQueryDto): Promise<CatalogCategoryRow[]> {
    const values: unknown[] = [query.language ?? 'fr'];
    let typeFilter = '';

    if (query.type) {
      values.push(query.type);
      typeFilter = "AND c.category_kind IN ($" + values.length + ", 'both')";
    }

    const result = await this.database.query<CatalogCategoryRow>(
      [
        'SELECT c.id, c.slug, COALESCE(translation.name, c.slug) AS name, c.category_kind AS kind',
        'FROM categories c',
        'LEFT JOIN LATERAL (',
        '  SELECT name',
        '  FROM category_translations',
        '  WHERE category_id = c.id',
        "  ORDER BY CASE language_code WHEN $1 THEN 0 WHEN 'fr' THEN 1 WHEN 'en' THEN 2 ELSE 3 END",
        '  LIMIT 1',
        ') translation ON true',
        'WHERE c.is_active ' + typeFilter,
        'ORDER BY c.display_order, name, c.slug',
      ].join('\n'),
      values,
    );

    return result.rows;
  }

  async sellers(): Promise<CatalogSellerRow[]> {
    const result = await this.database.query<CatalogSellerRow>(
      [
        'SELECT s.slug, s.display_name AS "displayName", count(l.id)::integer AS "listingCount"',
        'FROM seller_profiles s',
        'JOIN listings l ON l.seller_profile_id = s.id AND l.status = \'published\'',
        'JOIN categories c ON c.id = l.category_id AND c.is_active = true',
        "WHERE s.profile_status = 'active' AND s.verification_status = 'verified'",
        'GROUP BY s.id, s.slug, s.display_name',
        'ORDER BY s.display_name, s.slug',
      ].join('\n'),
      [],
    );

    return result.rows;
  }

  async sellerDetails(slug: string, query: CatalogListingsQueryDto) {
    if (slug.length < 3 || slug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new NotFoundException('Vendeur introuvable.');
    }
    const sellerResult = await this.database.query<CatalogSellerProfileRow>(
      `SELECT s.id, s.slug, s.display_name AS "displayName", s.description,
              location.name AS "locationName", s.created_at AS "createdAt",
              (SELECT count(*)::integer FROM listings public_listing
               JOIN categories public_category ON public_category.id = public_listing.category_id
               WHERE public_listing.seller_profile_id = s.id
                 AND public_listing.status = 'published' AND public_category.is_active) AS "listingCount"
       FROM seller_profiles s
       LEFT JOIN locations location ON location.id = s.location_id
       WHERE s.slug = $1 AND s.profile_status = 'active' AND s.verification_status = 'verified'
         AND EXISTS (
           SELECT 1 FROM listings public_listing
           JOIN categories public_category ON public_category.id = public_listing.category_id
           WHERE public_listing.seller_profile_id = s.id
             AND public_listing.status = 'published' AND public_category.is_active
         )
       LIMIT 1`,
      [slug],
    );
    const seller = sellerResult.rows[0];
    if (!seller) throw new NotFoundException('Vendeur introuvable.');

    const listings = await this.listings({ ...query, seller: slug });
    return {
      seller: { ...seller, createdAt: seller.createdAt.toISOString() },
      ...listings,
    };
  }

  async listingDetails(slug: string, query: CatalogListingDetailQueryDto) {
    if (slug.length < 3 || slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new NotFoundException('Annonce introuvable.');
    }
    const result = await this.database.query<{
      id: string;
      slug: string;
      title: string;
      description: string | null;
      categorySlug: string;
      categoryName: string;
      type: 'product' | 'service';
      price: string;
      currency: 'CDF' | 'USD';
      negotiable: boolean;
      available: boolean;
      conditionCode: 'new' | 'used' | 'refurbished' | null;
      serviceDurationMinutes: number | null;
      locationName: string | null;
      sellerName: string;
      sellerDescription: string | null;
      sellerSlug: string;
      sellerType: 'merchant' | 'platform';
      saleModel: 'marketplace' | 'consignment' | 'jema_owned';
      variants: {
        id: string;
        label: string;
        attributes: Record<string, unknown>;
        priceOverride: string | null;
        currencyCode: 'CDF' | 'USD' | null;
        available: boolean;
      }[];
      publishedAt: Date | null;
      media: { id: string; altText: string | null; sortOrder: number }[];
    }>(
      [
        'SELECT l.id, l.slug, COALESCE(listing_translation.title, l.slug) AS title, listing_translation.description,',
        '       c.slug AS "categorySlug", COALESCE(category_translation.name, c.slug) AS "categoryName",',
        '       l.listing_type AS type, l.base_price::text AS price, l.currency_code AS currency,',
        '       l.price_negotiable AS negotiable, l.condition_code AS "conditionCode",',
        `       COALESCE((SELECT stock.on_hand_quantity > stock.reserved_quantity
                    FROM inventory_balances stock
                    WHERE stock.listing_id = l.id AND stock.variant_id IS NULL
                      AND stock.stock_owner_seller_profile_id = s.id), true) AS available,`,
        '       l.service_duration_minutes AS "serviceDurationMinutes", location.name AS "locationName",',
        '       s.display_name AS "sellerName", s.description AS "sellerDescription", s.slug AS "sellerSlug",',
        '       s.seller_type AS "sellerType",',
        '       l.sale_model AS "saleModel",',
        `       COALESCE((SELECT json_agg(json_build_object('id', variant.id, 'label', variant.label,
                    'attributes', variant.attributes, 'priceOverride', variant.price_override::text,
                    'currencyCode', variant.currency_code,
                    'available', COALESCE((SELECT stock.on_hand_quantity > stock.reserved_quantity
                      FROM inventory_balances stock
                      WHERE stock.listing_id = l.id AND stock.variant_id = variant.id
                        AND stock.stock_owner_seller_profile_id = s.id), true))
                    ORDER BY variant.created_at, variant.id)
                  FROM listing_variants variant WHERE variant.listing_id = l.id AND variant.is_active), '[]'::json) AS variants,`,
        '       l.published_at AS "publishedAt",',
        `       COALESCE((SELECT json_agg(json_build_object('id', fa.id, 'altText', lm.alt_text, 'sortOrder', lm.sort_order) ORDER BY lm.sort_order)
                  FROM listing_media lm JOIN file_assets fa ON fa.id = lm.file_asset_id
                  WHERE lm.listing_id = l.id AND fa.access_scope = 'public'), '[]'::json) AS media`,
        'FROM listings l',
        'JOIN seller_profiles s ON s.id = l.seller_profile_id',
        'JOIN categories c ON c.id = l.category_id',
        'LEFT JOIN locations location ON location.id = l.location_id',
        'LEFT JOIN LATERAL (',
        '  SELECT title, description FROM listing_translations',
        '  WHERE listing_id = l.id',
        "  ORDER BY CASE language_code WHEN $1 THEN 0 WHEN 'fr' THEN 1 WHEN 'en' THEN 2 ELSE 3 END",
        '  LIMIT 1',
        ') listing_translation ON true',
        'LEFT JOIN LATERAL (',
        '  SELECT name FROM category_translations',
        '  WHERE category_id = c.id',
        "  ORDER BY CASE language_code WHEN $1 THEN 0 WHEN 'fr' THEN 1 WHEN 'en' THEN 2 ELSE 3 END",
        '  LIMIT 1',
        ') category_translation ON true',
        "WHERE l.slug = $2 AND l.status = 'published' AND c.is_active",
        "  AND s.profile_status = 'active' AND s.verification_status = 'verified'",
        'LIMIT 1',
      ].join('\n'),
      [query.language ?? 'fr', slug],
    );
    const listing = result.rows[0];
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    return { ...listing, publishedAt: listing.publishedAt?.toISOString() ?? null };
  }

  async listings(query: CatalogListingsQueryDto) {
    if ((query.minPrice !== undefined || query.maxPrice !== undefined) && !query.currency) {
      throw new BadRequestException('Choisissez une devise pour filtrer les prix.');
    }
    if (query.minPrice && query.maxPrice && decimalUnits(query.minPrice) > decimalUnits(query.maxPrice)) {
      throw new BadRequestException('Le prix minimum ne peut pas dépasser le prix maximum.');
    }

    const language = query.language ?? 'fr';
    const page = query.page ?? 1;
    const limit = query.limit ?? 12;
    const values: unknown[] = [language];
    const where = [
      "l.status = 'published'",
      'c.is_active = true',
      "s.profile_status = 'active'",
      "s.verification_status = 'verified'",
    ];
    const addFilter = (expression: (placeholder: string) => string, value: unknown) => {
      values.push(value);
      where.push(expression('$' + values.length));
    };

    if (query.q) {
      addFilter(
        (placeholder) => "listing_translation.search_vector @@ plainto_tsquery('simple', " + placeholder + ')',
        query.q,
      );
    }
    if (query.category) addFilter((placeholder) => 'c.slug = ' + placeholder, query.category);
    if (query.seller) addFilter((placeholder) => 's.slug = ' + placeholder, query.seller);
    if (query.type) addFilter((placeholder) => 'l.listing_type = ' + placeholder, query.type);
    if (query.availableOnly) {
      where.push("l.listing_type = 'product'");
      where.push("l.sale_model IN ('marketplace', 'jema_owned')");
      where.push(`EXISTS (
        SELECT 1 FROM inventory_balances inventory
        WHERE inventory.listing_id = l.id
          AND inventory.stock_owner_seller_profile_id = s.id
          AND inventory.on_hand_quantity > inventory.reserved_quantity
          AND (
            (inventory.variant_id IS NULL AND NOT EXISTS (
              SELECT 1 FROM listing_variants active_variant
              WHERE active_variant.listing_id = l.id AND active_variant.is_active
            )) OR EXISTS (
              SELECT 1 FROM listing_variants active_variant
              WHERE active_variant.id = inventory.variant_id
                AND active_variant.listing_id = l.id
                AND active_variant.is_active
            )
          )
      )`);
    }
    if (query.location) addFilter((placeholder) => 'location.slug = ' + placeholder, query.location);
    if (query.currency) addFilter((placeholder) => 'l.currency_code = ' + placeholder, query.currency);
    if (query.minPrice) addFilter((placeholder) => 'l.base_price >= ' + placeholder + '::numeric', query.minPrice);
    if (query.maxPrice) addFilter((placeholder) => 'l.base_price <= ' + placeholder + '::numeric', query.maxPrice);

    const fromClause = [
      'FROM listings l',
      'JOIN seller_profiles s ON s.id = l.seller_profile_id',
      'JOIN categories c ON c.id = l.category_id',
      'LEFT JOIN locations location ON location.id = l.location_id',
      'LEFT JOIN LATERAL (',
      '  SELECT title, description, search_vector',
      '  FROM listing_translations',
      '  WHERE listing_id = l.id',
      "  ORDER BY CASE language_code WHEN $1 THEN 0 WHEN 'fr' THEN 1 WHEN 'en' THEN 2 ELSE 3 END",
      '  LIMIT 1',
      ') listing_translation ON true',
      'LEFT JOIN LATERAL (',
      '  SELECT name',
      '  FROM category_translations',
      '  WHERE category_id = c.id',
      "  ORDER BY CASE language_code WHEN $1 THEN 0 WHEN 'fr' THEN 1 WHEN 'en' THEN 2 ELSE 3 END",
      '  LIMIT 1',
      ') category_translation ON true',
      'WHERE ' + where.join(' AND '),
    ].join('\n');

    const countResult = await this.database.query<{ total: string }>(
      'SELECT count(*)::text AS total\n' + fromClause,
      values,
    );
    const totalItems = Number.parseInt(countResult.rows[0]?.total ?? '0', 10);
    const listValues = [...values, limit, (page - 1) * limit];
    const listingsResult = await this.database.query<CatalogListingRow>(
      [
        'SELECT',
        '  l.id,',
        '  l.slug,',
        '  COALESCE(listing_translation.title, l.slug) AS title,',
        '  listing_translation.description AS description,',
        '  c.slug AS "categorySlug",',
        '  COALESCE(category_translation.name, c.slug) AS "categoryName",',
        '  l.listing_type AS type,',
        '  l.base_price::text AS price,',
        '  l.currency_code AS currency,',
        '  l.price_negotiable AS negotiable,',
        '  location.name AS "locationName",',
        '  s.display_name AS "sellerName",',
        '  l.published_at AS "publishedAt",',
        `  COALESCE((SELECT json_agg(json_build_object('id', fa.id, 'altText', lm.alt_text, 'sortOrder', lm.sort_order) ORDER BY lm.sort_order)
                   FROM listing_media lm JOIN file_assets fa ON fa.id = lm.file_asset_id
                   WHERE lm.listing_id = l.id AND fa.access_scope = 'public'), '[]'::json) AS media`,
        fromClause,
        'ORDER BY ' + sortOrders[query.sort ?? 'recent'],
        'LIMIT $' + (listValues.length - 1) + ' OFFSET $' + listValues.length,
      ].join('\n'),
      listValues,
    );

    return {
      items: listingsResult.rows,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages: Math.ceil(totalItems / limit),
      },
    };
  }
}
