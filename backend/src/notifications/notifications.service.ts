import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';

export type InAppNotificationInput = {
  type: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
};

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  status: 'sent' | 'read';
  createdAt: Date;
  readAt: Date | null;
};

@Injectable()
export class NotificationsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async createInTransaction(
    client: PoolClient,
    userId: string,
    notification: InAppNotificationInput,
  ): Promise<void> {
    const preference = await client.query<{ isEnabled: boolean }>(
      `SELECT is_enabled AS "isEnabled" FROM notification_preferences
       WHERE user_id = $1 AND channel = 'in_app' AND notification_type = $2
       LIMIT 1`,
      [userId, notification.type],
    );
    if (preference.rows[0]?.isEnabled === false) return;

    await client.query(
      `INSERT INTO notifications (
         user_id, notification_type, channel, language_code, title, body, payload, status, sent_at
       ) VALUES ($1, $2, 'in_app', 'fr', $3, $4, $5::jsonb, 'sent', now())`,
      [userId, notification.type, notification.title, notification.body, JSON.stringify(notification.payload ?? {})],
    );
  }

  async list(userId: string) {
    const [notifications, unread] = await Promise.all([
      this.database.query<NotificationRow>(
        `SELECT id, notification_type AS type, title, body, payload, status,
                created_at AS "createdAt", read_at AS "readAt"
         FROM notifications
         WHERE user_id = $1 AND channel = 'in_app' AND status IN ('sent', 'read')
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [userId],
      ),
      this.database.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM notifications
         WHERE user_id = $1 AND channel = 'in_app' AND status = 'sent' AND read_at IS NULL`,
        [userId],
      ),
    ]);

    return {
      items: notifications.rows.map((notification) => ({
        ...notification,
        createdAt: notification.createdAt.toISOString(),
        readAt: notification.readAt?.toISOString() ?? null,
      })),
      unreadCount: unread.rows[0]?.count ?? 0,
    };
  }

  async markRead(userId: string, notificationId: string) {
    const result = await this.database.query<{ id: string }>(
      `UPDATE notifications
       SET status = 'read', read_at = COALESCE(read_at, now())
       WHERE id = $1 AND user_id = $2 AND channel = 'in_app' AND status IN ('sent', 'read')
       RETURNING id`,
      [notificationId, userId],
    );
    if (!result.rows[0]) throw new NotFoundException('Notification introuvable.');
    return { id: notificationId, read: true };
  }

  async markAllRead(userId: string) {
    const result = await this.database.query(
      `UPDATE notifications SET status = 'read', read_at = now()
       WHERE user_id = $1 AND channel = 'in_app' AND status = 'sent' AND read_at IS NULL`,
      [userId],
    );
    return { updatedCount: result.rowCount ?? 0 };
  }

  async listPreferences(userId: string) {
    const result = await this.database.query<{
      type: string;
      title: string;
      description: string;
      isEnabled: boolean;
    }>(
      `SELECT supported.type, supported.title, supported.description,
              COALESCE(preference.is_enabled, true) AS "isEnabled"
       FROM (VALUES
         ('new_message', 'Messages', 'Quand un acheteur ou un vendeur vous écrit.'),
         ('seller_review', 'Espace vendeur', 'Quand Jema traite votre demande vendeur.'),
         ('listing_review', 'Annonces', 'Quand Jema publie ou refuse une annonce.'),
         ('report_update', 'Signalements', 'Quand Jema traite un signalement que vous avez envoyé.')
       ) AS supported(type, title, description)
       LEFT JOIN notification_preferences preference
         ON preference.user_id = $1 AND preference.channel = 'in_app'
        AND preference.notification_type = supported.type
       ORDER BY CASE supported.type
         WHEN 'new_message' THEN 1 WHEN 'seller_review' THEN 2 WHEN 'listing_review' THEN 3 ELSE 4 END`,
      [userId],
    );
    return result.rows;
  }

  async updatePreference(userId: string, notificationType: string, isEnabled: boolean) {
    await this.database.query(
      `INSERT INTO notification_preferences (user_id, channel, notification_type, is_enabled, updated_at)
       VALUES ($1, 'in_app', $2, $3, now())
       ON CONFLICT (user_id, channel, notification_type)
       DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_at = now()`,
      [userId, notificationType, isEnabled],
    );
    return { notificationType, isEnabled };
  }
}
