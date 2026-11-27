import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { CreateListingReportDto } from './reports.dto.js';

type ListingReportRow = {
  id: string;
  reasonCode: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'actioned' | 'dismissed';
  createdAt: Date;
  targetTitle: string | null;
  targetSlug: string | null;
  targetStatus: string | null;
  reporterName?: string;
  assignedToName?: string | null;
  assignedToMe?: boolean;
};

const reasonLabels: Record<string, string> = {
  misleading: 'Information trompeuse',
  prohibited_goods: 'Article interdit',
  counterfeit: 'Contrefaçon ou fraude',
  incorrect_category: 'Mauvaise catégorie',
  duplicate: 'Annonce en double',
  inappropriate: 'Contenu inapproprié',
  other: 'Autre motif',
};

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  async submitListingReport(userId: string, listingId: string, dto: CreateListingReportDto) {
    const details = dto.details?.trim() || null;
    if (dto.reasonCode === 'other' && !details) {
      throw new BadRequestException('Ajoutez un détail pour expliquer ce signalement.');
    }

    return this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`listing-report:${userId}`]);
      const listingResult = await client.query<{
        id: string;
        slug: string;
        title: string;
        status: string;
        ownerUserId: string | null;
      }>(
        `SELECT l.id, l.slug, COALESCE(translation.title, l.slug) AS title,
                l.status, seller.owner_user_id AS "ownerUserId"
         FROM listings l
         JOIN seller_profiles seller ON seller.id = l.seller_profile_id
         LEFT JOIN listing_translations translation
           ON translation.listing_id = l.id AND translation.language_code = 'fr'
         WHERE l.id = $1
         LIMIT 1 FOR SHARE OF l, seller`,
        [listingId],
      );
      const listing = listingResult.rows[0];
      if (!listing || listing.status !== 'published') throw new NotFoundException('Cette annonce n’est plus disponible.');
      if (listing.ownerUserId === userId) throw new BadRequestException('Vous ne pouvez pas signaler votre propre annonce.');

      const duplicate = await client.query<{ id: string }>(
        `SELECT id FROM user_reports
         WHERE reporter_user_id = $1 AND target_type = 'listing' AND target_id = $2
           AND created_at > now() - interval '30 days'
         LIMIT 1`,
        [userId, listingId],
      );
      if (duplicate.rows[0]) throw new ConflictException('Vous avez déjà signalé cette annonce récemment.');

      const recent = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM user_reports
         WHERE reporter_user_id = $1 AND created_at > now() - interval '24 hours'`,
        [userId],
      );
      if ((recent.rows[0]?.count ?? 0) >= 5) {
        throw new ConflictException('La limite de signalements est atteinte. Réessayez demain.');
      }

      const inserted = await client.query<{ id: string; status: string }>(
        `INSERT INTO user_reports (reporter_user_id, target_type, target_id, reason_code, details)
         VALUES ($1, 'listing', $2, $3, $4)
         RETURNING id, status`,
        [userId, listingId, dto.reasonCode, details],
      );
      const report = inserted.rows[0];
      if (!report) throw new Error('Le signalement n’a pas pu être enregistré.');
      return { id: report.id, status: report.status, listingTitle: listing.title };
    });
  }

  async listMyReports(userId: string) {
    const result = await this.database.query<ListingReportRow>(
      `SELECT report.id, report.reason_code AS "reasonCode", report.details, report.status,
              report.created_at AS "createdAt", COALESCE(translation.title, listing.slug) AS "targetTitle",
              listing.slug AS "targetSlug", listing.status AS "targetStatus"
       FROM user_reports report
       LEFT JOIN listings listing ON report.target_type = 'listing' AND listing.id = report.target_id
       LEFT JOIN listing_translations translation
         ON translation.listing_id = listing.id AND translation.language_code = 'fr'
       WHERE report.reporter_user_id = $1
       ORDER BY report.created_at DESC, report.id DESC
       LIMIT 100`,
      [userId],
    );
    return result.rows.map((report) => this.mapReport(report));
  }

  async reviewQueue(moderatorId: string) {
    const result = await this.database.query<ListingReportRow>(
      `SELECT report.id, report.reason_code AS "reasonCode", report.details, report.status,
              report.created_at AS "createdAt", COALESCE(translation.title, listing.slug) AS "targetTitle",
              listing.slug AS "targetSlug", listing.status AS "targetStatus",
              trim(concat_ws(' ', reporter.first_name, reporter.last_name)) AS "reporterName",
              trim(concat_ws(' ', assigned.first_name, assigned.last_name)) AS "assignedToName",
              report.assigned_to_user_id = $1 AS "assignedToMe"
       FROM user_reports report
       JOIN users reporter ON reporter.id = report.reporter_user_id
       LEFT JOIN users assigned ON assigned.id = report.assigned_to_user_id
       LEFT JOIN listings listing ON report.target_type = 'listing' AND listing.id = report.target_id
       LEFT JOIN listing_translations translation
         ON translation.listing_id = listing.id AND translation.language_code = 'fr'
       WHERE report.target_type = 'listing' AND report.status IN ('open', 'reviewing')
       ORDER BY CASE report.status WHEN 'reviewing' THEN 0 ELSE 1 END, report.created_at ASC, report.id
       LIMIT 100`,
      [moderatorId],
    );
    return result.rows.map((report) => ({ ...this.mapReport(report),
      reporterName: report.reporterName || 'Utilisateur Jema',
      assignedToName: report.assignedToName || null,
      assignedToMe: Boolean(report.assignedToMe),
    }));
  }

  async claimReport(reportId: string, moderatorId: string) {
    return this.database.transaction(async (client) => {
      const report = await this.lockReport(client, reportId);
      if (report.status === 'reviewing' && report.assignedToUserId === moderatorId) {
        return { id: reportId, status: 'reviewing' as const };
      }
      if (report.status !== 'open') throw new ConflictException('Ce signalement n’est plus disponible.');
      await client.query(
        `UPDATE user_reports SET status = 'reviewing', assigned_to_user_id = $2 WHERE id = $1`,
        [reportId, moderatorId],
      );
      return { id: reportId, status: 'reviewing' as const };
    });
  }

  async releaseReport(reportId: string, moderatorId: string) {
    return this.database.transaction(async (client) => {
      const report = await this.lockReport(client, reportId);
      if (report.status !== 'reviewing' || report.assignedToUserId !== moderatorId) {
        throw new ConflictException('Seul le modérateur qui a pris ce signalement en charge peut le libérer.');
      }
      await client.query(
        `UPDATE user_reports SET status = 'open', assigned_to_user_id = NULL WHERE id = $1`, [reportId],
      );
      return { id: reportId, status: 'open' as const };
    });
  }

  async dismissReport(reportId: string, moderatorId: string, reviewerNote: string) {
    return this.resolveReport(reportId, moderatorId, 'dismiss', reviewerNote);
  }

  async hideListingForReport(reportId: string, moderatorId: string, reviewerNote: string) {
    return this.resolveReport(reportId, moderatorId, 'hide_listing', reviewerNote);
  }

  private async resolveReport(
    reportId: string,
    moderatorId: string,
    action: 'dismiss' | 'hide_listing',
    reviewerNote: string,
  ) {
    const note = reviewerNote.trim();
    if (note.length < 5) throw new BadRequestException('Ajoutez une note de décision d’au moins 5 caractères.');
    return this.database.transaction(async (client) => {
      const report = await this.lockReport(client, reportId);
      if (report.status !== 'reviewing' || report.assignedToUserId !== moderatorId) {
        throw new ConflictException('Prenez en charge ce signalement avant de le traiter.');
      }
      if (report.targetType !== 'listing') throw new BadRequestException('Ce type de signalement n’est pas encore pris en charge.');

      const listingResult = await client.query<{
        id: string;
        slug: string;
        title: string;
        status: string;
        ownerUserId: string | null;
      }>(
        `SELECT l.id, l.slug, COALESCE(translation.title, l.slug) AS title,
                l.status, seller.owner_user_id AS "ownerUserId"
         FROM listings l JOIN seller_profiles seller ON seller.id = l.seller_profile_id
         LEFT JOIN listing_translations translation
           ON translation.listing_id = l.id AND translation.language_code = 'fr'
         WHERE l.id = $1 LIMIT 1 FOR UPDATE OF l, seller`,
        [report.targetId],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new NotFoundException('L’annonce liée à ce signalement n’existe plus.');
      if (action === 'hide_listing' && listing.status !== 'published') {
        throw new ConflictException('Cette annonce n’est plus publiée et ne peut pas être masquée à nouveau.');
      }

      if (action === 'hide_listing') {
        await client.query("UPDATE listings SET status = 'paused' WHERE id = $1", [listing.id]);
      }
      await client.query(
        `UPDATE user_reports SET status = $2, assigned_to_user_id = $3, resolved_at = now() WHERE id = $1`,
        [reportId, action === 'dismiss' ? 'dismissed' : 'actioned', moderatorId],
      );
      await client.query(
        `INSERT INTO moderation_actions (moderator_user_id, report_id, target_type, target_id, action_code, reason)
         VALUES ($1, $2, 'listing', $3, $4, $5)`,
        [moderatorId, reportId, listing.id, action === 'dismiss' ? 'report_dismissed' : 'listing_paused_report', note],
      );

      await this.notifications.createInTransaction(client, report.reporterUserId, {
        type: 'report_update',
        title: action === 'dismiss' ? 'Votre signalement a été examiné' : 'Jema a pris en charge votre signalement',
        body: action === 'dismiss'
          ? `Jema a examiné le signalement concernant « ${listing.title} ».`
          : `Jema a masqué « ${listing.title} » pendant son examen.`,
        payload: { reportId },
      });
      if (action === 'hide_listing' && listing.ownerUserId) {
        await this.notifications.createInTransaction(client, listing.ownerUserId, {
          type: 'listing_review',
          title: 'Votre annonce est temporairement masquée',
          body: `Jema a mis en pause « ${listing.title} » après examen d’un signalement. Consultez votre espace pour les prochaines étapes. Motif : ${note}`,
          payload: { listingId: listing.id, listingSlug: listing.slug, status: 'paused' },
        });
      }
      return { id: reportId, status: action === 'dismiss' ? 'dismissed' : 'actioned', listingStatus: action === 'dismiss' ? listing.status : 'paused' };
    });
  }

  private async lockReport(client: PoolClient, reportId: string) {
    const result = await client.query<{
      id: string;
      status: 'open' | 'reviewing' | 'actioned' | 'dismissed';
      targetType: string;
      targetId: string;
      reporterUserId: string;
      assignedToUserId: string | null;
    }>(
      `SELECT id, status, target_type AS "targetType", target_id AS "targetId",
              reporter_user_id AS "reporterUserId", assigned_to_user_id AS "assignedToUserId"
       FROM user_reports WHERE id = $1 LIMIT 1 FOR UPDATE`,
      [reportId],
    );
    const report = result.rows[0];
    if (!report) throw new NotFoundException('Signalement introuvable.');
    return report;
  }

  private mapReport(report: ListingReportRow) {
    return {
      ...report,
      reasonLabel: reasonLabels[report.reasonCode] ?? 'Autre motif',
      createdAt: report.createdAt.toISOString(),
    };
  }
}
