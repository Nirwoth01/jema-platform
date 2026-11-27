import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { MediaStorageService, type ListingImageMime } from './media-storage.service.js';

export const MAX_LISTING_IMAGES = 5;
export const MAX_LISTING_IMAGE_BYTES = 5 * 1024 * 1024;

export type UploadedListingImage = {
  buffer: Buffer;
  originalname: string;
  size: number;
};

export type ListingImage = { id: string; altText: string | null; sortOrder: number };

function detectMimeType(buffer: Buffer): ListingImageMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function safeOriginalFilename(filename: string): string {
  return filename.replaceAll('\\', '/').split('/').pop()?.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255) || 'image';
}

@Injectable()
export class ListingMediaService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
  ) {}

  async add(userId: string, listingId: string, upload: UploadedListingImage | undefined): Promise<ListingImage> {
    if (!upload) throw new BadRequestException('Sélectionnez une image à envoyer.');
    if (!upload.size || upload.size > MAX_LISTING_IMAGE_BYTES) {
      throw new BadRequestException('Chaque image doit faire 5 Mo maximum.');
    }
    const mimeType = detectMimeType(upload.buffer);
    if (!mimeType) throw new BadRequestException('Formats acceptés : JPEG, PNG et WebP.');

    const id = randomUUID();
    const storageKey = `${id}.${this.storage.extensionFor(mimeType)}`;
    await this.database.transaction(async (client) => {
      const listing = await this.lockEditableListing(client, userId, listingId);
      const count = await client.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM listing_media WHERE listing_id = $1', [listing.id],
      );
      if (Number(count.rows[0]?.count ?? 0) >= MAX_LISTING_IMAGES) {
        throw new BadRequestException(`Une annonce peut contenir ${MAX_LISTING_IMAGES} images au maximum.`);
      }
    });

    await this.storage.save(storageKey, upload.buffer);
    try {
      const result = await this.database.transaction(async (client) => {
        const listing = await this.lockEditableListing(client, userId, listingId);
        const count = await client.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM listing_media WHERE listing_id = $1', [listing.id],
        );
        const sortOrder = Number(count.rows[0]?.count ?? 0);
        if (sortOrder >= MAX_LISTING_IMAGES) {
          throw new BadRequestException(`Une annonce peut contenir ${MAX_LISTING_IMAGES} images au maximum.`);
        }
        await client.query(
          `INSERT INTO file_assets (id, owner_user_id, storage_provider, storage_bucket, storage_key,
             original_filename, mime_type, file_size_bytes, sha256_hex, access_scope)
           VALUES ($1, $2, 'local', 'jema-listings', $3, $4, $5, $6, $7, 'public')`,
          [id, userId, storageKey, safeOriginalFilename(upload.originalname), mimeType, upload.size,
            createHash('sha256').update(upload.buffer).digest('hex')],
        );
        await client.query(
          'INSERT INTO listing_media (listing_id, file_asset_id, sort_order, alt_text) VALUES ($1, $2, $3, $4)',
          [listing.id, id, sortOrder, null],
        );
        return { id, altText: null, sortOrder };
      });
      return result;
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async remove(userId: string, listingId: string, assetId: string): Promise<void> {
    const storageKey = await this.database.transaction(async (client) => {
      const listing = await this.lockEditableListing(client, userId, listingId);
      const assetResult = await client.query<{ storageKey: string }>(
        `SELECT fa.storage_key AS "storageKey" FROM listing_media lm
         JOIN file_assets fa ON fa.id = lm.file_asset_id
         WHERE lm.listing_id = $1 AND lm.file_asset_id = $2 AND fa.owner_user_id = $3 FOR UPDATE OF fa`,
        [listing.id, assetId, userId],
      );
      const asset = assetResult.rows[0];
      if (!asset) throw new NotFoundException('Image introuvable.');
      await client.query('DELETE FROM listing_media WHERE listing_id = $1 AND file_asset_id = $2', [listing.id, assetId]);
      await client.query('DELETE FROM file_assets WHERE id = $1', [assetId]);
      await this.compact(client, listing.id);
      return asset.storageKey;
    });
    await this.storage.remove(storageKey);
  }

  async reorder(userId: string, listingId: string, assetIds: string[]): Promise<ListingImage[]> {
    return this.database.transaction(async (client) => {
      const listing = await this.lockEditableListing(client, userId, listingId);
      const current = await client.query<{ id: string }>(
        'SELECT file_asset_id AS id FROM listing_media WHERE listing_id = $1 ORDER BY sort_order FOR UPDATE',
        [listing.id],
      );
      const currentIds = current.rows.map((row) => row.id).sort();
      if (assetIds.length !== currentIds.length || [...assetIds].sort().some((id, index) => id !== currentIds[index])) {
        throw new BadRequestException('La liste d’images a changé. Rechargez la page puis réessayez.');
      }
      await client.query('UPDATE listing_media SET sort_order = sort_order + 10 WHERE listing_id = $1', [listing.id]);
      for (const [sortOrder, assetId] of assetIds.entries()) {
        await client.query(
          'UPDATE listing_media SET sort_order = $3 WHERE listing_id = $1 AND file_asset_id = $2',
          [listing.id, assetId, sortOrder],
        );
      }
      return this.list(client, listing.id);
    });
  }

  async readOwnedImage(userId: string, listingId: string, assetId: string) {
    const result = await this.database.query<{ storageKey: string; mimeType: ListingImageMime; fileSizeBytes: string }>(
      `SELECT fa.storage_key AS "storageKey", fa.mime_type AS "mimeType",
              fa.file_size_bytes::text AS "fileSizeBytes"
       FROM file_assets fa JOIN listing_media lm ON lm.file_asset_id = fa.id
       JOIN listings l ON l.id = lm.listing_id JOIN seller_profiles s ON s.id = l.seller_profile_id
       WHERE l.id = $1 AND fa.id = $2 AND s.owner_user_id = $3 AND s.seller_type = 'merchant'
       LIMIT 1`,
      [listingId, assetId, userId],
    );
    const asset = result.rows[0];
    if (!asset) throw new NotFoundException('Image introuvable.');
    try {
      return { ...asset, content: await this.storage.read(asset.storageKey) };
    } catch {
      throw new NotFoundException('Image introuvable.');
    }
  }

  async readReviewImage(listingId: string, assetId: string) {
    const result = await this.database.query<{ storageKey: string; mimeType: ListingImageMime; fileSizeBytes: string }>(
      `SELECT fa.storage_key AS "storageKey", fa.mime_type AS "mimeType",
              fa.file_size_bytes::text AS "fileSizeBytes"
       FROM file_assets fa JOIN listing_media lm ON lm.file_asset_id = fa.id
       JOIN listings l ON l.id = lm.listing_id
       WHERE l.id = $1 AND fa.id = $2 AND l.status = 'pending_review'
       LIMIT 1`,
      [listingId, assetId],
    );
    const asset = result.rows[0];
    if (!asset) throw new NotFoundException('Image introuvable.');
    try {
      return { ...asset, content: await this.storage.read(asset.storageKey) };
    } catch {
      throw new NotFoundException('Image introuvable.');
    }
  }

  private async lockEditableListing(client: PoolClient, userId: string, listingId: string) {
    const result = await client.query<{ id: string; status: string }>(
      `SELECT l.id, l.status FROM listings l JOIN seller_profiles s ON s.id = l.seller_profile_id
       WHERE l.id = $1 AND s.owner_user_id = $2 AND s.seller_type = 'merchant' FOR UPDATE OF l`,
      [listingId, userId],
    );
    const listing = result.rows[0];
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    if (!['draft', 'rejected', 'paused'].includes(listing.status)) {
      throw new BadRequestException('Les images ne peuvent être modifiées que sur un brouillon, une annonce refusée ou en pause.');
    }
    return listing;
  }

  private async compact(client: PoolClient, listingId: string) {
    const result = await client.query<{ id: string }>(
      'SELECT file_asset_id AS id FROM listing_media WHERE listing_id = $1 ORDER BY sort_order', [listingId],
    );
    await client.query('UPDATE listing_media SET sort_order = sort_order + 10 WHERE listing_id = $1', [listingId]);
    for (const [sortOrder, row] of result.rows.entries()) {
      await client.query('UPDATE listing_media SET sort_order = $2 WHERE listing_id = $1 AND file_asset_id = $3', [listingId, sortOrder, row.id]);
    }
  }

  private async list(client: PoolClient, listingId: string): Promise<ListingImage[]> {
    const result = await client.query<ListingImage>(
      `SELECT fa.id, lm.alt_text AS "altText", lm.sort_order AS "sortOrder"
       FROM listing_media lm JOIN file_assets fa ON fa.id = lm.file_asset_id
       WHERE lm.listing_id = $1 ORDER BY lm.sort_order`, [listingId],
    );
    return result.rows;
  }
}
