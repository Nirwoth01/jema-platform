import { Module } from '@nestjs/common';
import { MediaController } from './media.controller.js';
import { ListingMediaService } from './listing-media.service.js';
import { MediaStorageService } from './media-storage.service.js';

@Module({
  controllers: [MediaController],
  providers: [MediaStorageService, ListingMediaService],
  exports: [MediaStorageService, ListingMediaService],
})
export class MediaModule {}
