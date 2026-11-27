import { Controller, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { DatabaseService } from '../database/database.service.js';
import { MediaStorageService } from './media-storage.service.js';

@Controller('media')
export class MediaController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
  ) {}

  @Get(':assetId')
  @Header('X-Content-Type-Options', 'nosniff')
  async publicListingImage(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.database.query<{
      storageKey: string;
      mimeType: string;
      fileSizeBytes: string;
    }>(
      `SELECT fa.storage_key AS "storageKey", fa.mime_type AS "mimeType",
              fa.file_size_bytes::text AS "fileSizeBytes"
       FROM file_assets fa
       JOIN listing_media lm ON lm.file_asset_id = fa.id
       JOIN listings l ON l.id = lm.listing_id
       JOIN categories c ON c.id = l.category_id
       JOIN seller_profiles s ON s.id = l.seller_profile_id
       WHERE fa.id = $1 AND fa.access_scope = 'public'
         AND l.status = 'published' AND c.is_active
         AND s.profile_status = 'active' AND s.verification_status = 'verified'
       LIMIT 1`,
      [assetId],
    );
    const asset = result.rows[0];
    if (!asset) throw new NotFoundException('Image introuvable.');

    let content: Buffer;
    try {
      content = await this.storage.read(asset.storageKey);
    } catch {
      throw new NotFoundException('Image introuvable.');
    }

    response.setHeader('Content-Type', asset.mimeType);
    response.setHeader('Content-Length', asset.fileSizeBytes);
    response.setHeader('Content-Disposition', 'inline');
    response.setHeader('Cache-Control', 'public, max-age=300');
    return new StreamableFile(content, { type: asset.mimeType, length: Number(asset.fileSizeBytes) });
  }
}
