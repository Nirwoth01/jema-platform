import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

type ConversationSummaryRow = {
  id: string;
  otherUserId: string;
  otherName: string;
  lastMessage: string | null;
  lastMessageAt: Date | null;
  unreadCount: number;
};

type MessageRow = {
  id: string;
  senderUserId: string;
  body: string;
  sentAt: Date;
};

@Injectable()
export class MessagingService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  async listConversations(userId: string) {
    const result = await this.database.query<ConversationSummaryRow>(
      `SELECT c.id, other.id AS "otherUserId",
              trim(concat_ws(' ', other.first_name, other.last_name)) AS "otherName",
              last_message.body AS "lastMessage", last_message.sent_at AS "lastMessageAt",
              (SELECT count(*)::int FROM messages unread
               WHERE unread.conversation_id = c.id AND unread.sender_user_id <> $1
                 AND unread.deleted_at IS NULL AND unread.sent_at > COALESCE(mine.last_read_at, '-infinity'::timestamptz)) AS "unreadCount"
       FROM conversations c
       JOIN conversation_participants mine ON mine.conversation_id = c.id
         AND mine.user_id = $1 AND mine.left_at IS NULL
       JOIN conversation_participants other_participant ON other_participant.conversation_id = c.id
         AND other_participant.user_id <> $1 AND other_participant.left_at IS NULL
       JOIN users other ON other.id = other_participant.user_id AND other.deleted_at IS NULL
       LEFT JOIN LATERAL (
         SELECT body, sent_at FROM messages
         WHERE conversation_id = c.id AND deleted_at IS NULL
         ORDER BY sent_at DESC, id DESC LIMIT 1
       ) last_message ON true
       WHERE c.conversation_type = 'direct' AND c.status = 'active'
       ORDER BY COALESCE(last_message.sent_at, c.created_at) DESC, c.id DESC
       LIMIT 100`,
      [userId],
    );
    return result.rows.map((conversation) => ({
      ...conversation,
      lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    }));
  }

  async getConversation(userId: string, conversationId: string) {
    const detail = await this.database.transaction(async (client) => {
      const membership = await client.query<{ conversationId: string }>(
        `UPDATE conversation_participants participant
         SET last_read_at = now()
         FROM conversations conversation
         WHERE participant.conversation_id = $1 AND participant.user_id = $2
           AND participant.left_at IS NULL AND conversation.id = participant.conversation_id
           AND conversation.conversation_type = 'direct' AND conversation.status = 'active'
         RETURNING participant.conversation_id AS "conversationId"`,
        [conversationId, userId],
      );
      if (!membership.rows[0]) throw new NotFoundException('Conversation introuvable.');

      const otherResult = await client.query<{ id: string; name: string }>(
        `SELECT other.id, trim(concat_ws(' ', other.first_name, other.last_name)) AS name
         FROM conversation_participants participant JOIN users other ON other.id = participant.user_id
         WHERE participant.conversation_id = $1 AND participant.user_id <> $2
           AND participant.left_at IS NULL AND other.deleted_at IS NULL
         LIMIT 1`,
        [conversationId, userId],
      );
      const other = otherResult.rows[0];
      if (!other) throw new NotFoundException('Conversation introuvable.');

      const messagesResult = await client.query<MessageRow>(
        `SELECT id, sender_user_id AS "senderUserId",
                CASE WHEN deleted_at IS NULL THEN body ELSE 'Message supprimé.' END AS body,
                sent_at AS "sentAt"
         FROM messages WHERE conversation_id = $1
         ORDER BY sent_at DESC, id DESC LIMIT 100`,
        [conversationId],
      );
      return { other, messages: messagesResult.rows.reverse() };
    });

    return {
      id: conversationId,
      otherUserId: detail.other.id,
      otherName: detail.other.name,
      messages: detail.messages.map((message) => ({ ...message, sentAt: message.sentAt.toISOString() })),
    };
  }

  async startListingInquiry(userId: string, listingId: string, body: string) {
    return this.database.transaction(async (client) => {
      const listingResult = await client.query<{
        sellerUserId: string;
        sellerName: string;
        title: string;
      }>(
        `SELECT s.owner_user_id AS "sellerUserId", s.display_name AS "sellerName", t.title
         FROM listings l JOIN seller_profiles s ON s.id = l.seller_profile_id
         JOIN categories c ON c.id = l.category_id
         JOIN listing_translations t ON t.listing_id = l.id AND t.language_code = 'fr'
         WHERE l.id = $1 AND l.status = 'published' AND c.is_active
           AND s.seller_type = 'merchant' AND s.profile_status = 'active'
           AND s.verification_status = 'verified'
         LIMIT 1 FOR SHARE OF l, s`,
        [listingId],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new NotFoundException('Cette annonce n’est pas disponible.');
      if (listing.sellerUserId === userId) throw new BadRequestException('Vous ne pouvez pas vous écrire depuis votre propre annonce.');
      await this.assertNotBlocked(client, userId, listing.sellerUserId);
      await this.assertRateLimit(client, userId);

      const [firstUser, secondUser] = [userId, listing.sellerUserId].sort();
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`direct:${firstUser}:${secondUser}`]);
      let conversationId: string | undefined;
      const existing = await client.query<{ id: string }>(
        `SELECT conversation.id FROM conversations conversation
         WHERE conversation.conversation_type = 'direct' AND conversation.status = 'active'
           AND EXISTS (SELECT 1 FROM conversation_participants p
                       WHERE p.conversation_id = conversation.id AND p.user_id = $1 AND p.left_at IS NULL)
           AND EXISTS (SELECT 1 FROM conversation_participants p
                       WHERE p.conversation_id = conversation.id AND p.user_id = $2 AND p.left_at IS NULL)
         ORDER BY conversation.created_at DESC LIMIT 1 FOR UPDATE`,
        [userId, listing.sellerUserId],
      );
      conversationId = existing.rows[0]?.id;
      if (!conversationId) {
        const created = await client.query<{ id: string }>(
          `INSERT INTO conversations (conversation_type, created_by_user_id)
           VALUES ('direct', $1) RETURNING id`,
          [userId],
        );
        conversationId = created.rows[0]?.id;
        if (!conversationId) throw new Error('La conversation n’a pas été créée.');
        await client.query(
          `INSERT INTO conversation_participants (conversation_id, user_id, participant_role, last_read_at)
           VALUES ($1, $2, 'buyer', now()), ($1, $3, 'seller', NULL)`,
          [conversationId, userId, listing.sellerUserId],
        );
      }

      const contextualBody = `À propos de « ${listing.title} » :\n\n${body}`;
      const sent = await client.query<MessageRow>(
        `INSERT INTO messages (conversation_id, sender_user_id, message_type, body)
         VALUES ($1, $2, 'text', $3)
         RETURNING id, sender_user_id AS "senderUserId", body, sent_at AS "sentAt"`,
        [conversationId, userId, contextualBody],
      );
      const message = sent.rows[0];
      if (!message) throw new Error('Le message n’a pas été enregistré.');
      await this.notifications.createInTransaction(client, listing.sellerUserId, {
        type: 'new_message',
        title: 'Nouveau message',
        body: `Un acheteur vous a écrit au sujet de « ${listing.title} ».`,
        payload: { conversationId, listingId },
      });
      return {
        conversationId,
        otherName: listing.sellerName,
        message: { ...message, sentAt: message.sentAt.toISOString() },
      };
    });
  }

  async sendMessage(userId: string, conversationId: string, body: string) {
    return this.database.transaction(async (client) => {
      const conversationResult = await client.query<{ otherUserId: string }>(
        `SELECT other.user_id AS "otherUserId"
         FROM conversations conversation
         JOIN conversation_participants mine ON mine.conversation_id = conversation.id
           AND mine.user_id = $2 AND mine.left_at IS NULL
         JOIN conversation_participants other ON other.conversation_id = conversation.id
           AND other.user_id <> $2 AND other.left_at IS NULL
         WHERE conversation.id = $1 AND conversation.conversation_type = 'direct'
           AND conversation.status = 'active'
         LIMIT 1 FOR UPDATE OF conversation`,
        [conversationId, userId],
      );
      const conversation = conversationResult.rows[0];
      if (!conversation) throw new NotFoundException('Conversation introuvable ou fermée.');
      await this.assertNotBlocked(client, userId, conversation.otherUserId);
      await this.assertRateLimit(client, userId);
      const sent = await client.query<MessageRow>(
        `INSERT INTO messages (conversation_id, sender_user_id, message_type, body)
         VALUES ($1, $2, 'text', $3)
         RETURNING id, sender_user_id AS "senderUserId", body, sent_at AS "sentAt"`,
        [conversationId, userId, body],
      );
      await client.query(
        'UPDATE conversation_participants SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2',
        [conversationId, userId],
      );
      const message = sent.rows[0];
      if (!message) throw new Error('Le message n’a pas été enregistré.');
      await this.notifications.createInTransaction(client, conversation.otherUserId, {
        type: 'new_message',
        title: 'Nouveau message',
        body: 'Vous avez reçu un nouveau message dans votre messagerie Jema.',
        payload: { conversationId },
      });
      return { ...message, sentAt: message.sentAt.toISOString() };
    });
  }

  private async assertNotBlocked(client: PoolClient, firstUserId: string, secondUserId: string) {
    const result = await client.query<{ blocked: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM user_blocks
       WHERE (blocker_user_id = $1 AND blocked_user_id = $2)
          OR (blocker_user_id = $2 AND blocked_user_id = $1)) AS blocked`,
      [firstUserId, secondUserId],
    );
    if (result.rows[0]?.blocked) throw new ForbiddenException('La messagerie n’est pas disponible pour cet échange.');
  }

  private async assertRateLimit(client: PoolClient, userId: string) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`message-rate:${userId}`]);
    const result = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM messages
       WHERE sender_user_id = $1 AND sent_at > now() - interval '1 minute'`,
      [userId],
    );
    if ((result.rows[0]?.count ?? 0) >= 20) {
      throw new HttpException('Vous avez envoyé beaucoup de messages. Réessayez dans une minute.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
