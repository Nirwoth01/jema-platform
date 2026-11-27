import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Patch,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import {
  CreateSellerListingDto,
  CreateSellerProfileDto,
  UpdateSellerProfileDto,
  UpdateSellerListingDto,
} from './seller.dto.js';
import { SellerService } from './seller.service.js';
import { ListingMediaService, MAX_LISTING_IMAGE_BYTES, type UploadedListingImage } from '../media/listing-media.service.js';
import { ReorderListingMediaDto } from '../media/reorder-listing-media.dto.js';

@Controller('seller')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class SellerController {
  constructor(
    @Inject(SellerService) private readonly seller: SellerService,
    @Inject(ListingMediaService) private readonly media: ListingMediaService,
  ) {}

  @Get('listings/:listingId/media/:assetId')
  @Header('Cache-Control', 'private, no-store')
  async getListingImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const image = await this.media.readOwnedImage(user.id, listingId, assetId);
    response.setHeader('Content-Type', image.mimeType);
    response.setHeader('Content-Length', image.fileSizeBytes);
    response.setHeader('Content-Disposition', 'inline');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(image.content, { type: image.mimeType, length: Number(image.fileSizeBytes) });
  }

  @Post('listings/:listingId/media')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_LISTING_IMAGE_BYTES, files: 1 } }))
  addListingImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @UploadedFile() image?: UploadedListingImage,
  ) {
    return this.media.add(user.id, listingId, image);
  }

  @Delete('listings/:listingId/media/:assetId')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async removeListingImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    await this.media.remove(user.id, listingId, assetId);
  }

  @Patch('listings/:listingId/media/order')
  @Header('Cache-Control', 'no-store')
  reorderListingImages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: ReorderListingMediaDto,
  ) {
    return this.media.reorder(user.id, listingId, dto.assetIds);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  getWorkspace(@CurrentUser() user: AuthenticatedUser) {
    return this.seller.getWorkspace(user.id);
  }

  @Post('me')
  @Header('Cache-Control', 'no-store')
  createProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSellerProfileDto,
  ) {
    return this.seller.createProfile(user.id, dto);
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSellerProfileDto,
  ) {
    return this.seller.updateProfile(user.id, dto);
  }

  @Post('me/verification')
  @Header('Cache-Control', 'no-store')
  resubmitVerification(@CurrentUser() user: AuthenticatedUser) {
    return this.seller.resubmitVerification(user.id);
  }

  @Post('listings')
  @Header('Cache-Control', 'no-store')
  createListing(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSellerListingDto,
  ) {
    return this.seller.createListing(user.id, dto);
  }

  @Patch('listings/:listingId')
  @Header('Cache-Control', 'no-store')
  updateListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: UpdateSellerListingDto,
  ) {
    return this.seller.updateListing(user.id, listingId, dto);
  }

  @Post('listings/:listingId/submit')
  @Header('Cache-Control', 'no-store')
  submitListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
  ) {
    return this.seller.transitionListing(user.id, listingId, 'submit');
  }

  @Post('listings/:listingId/withdraw')
  @Header('Cache-Control', 'no-store')
  withdrawListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
  ) {
    return this.seller.transitionListing(user.id, listingId, 'withdraw');
  }

  @Post('listings/:listingId/pause')
  @Header('Cache-Control', 'no-store')
  pauseListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
  ) {
    return this.seller.transitionListing(user.id, listingId, 'pause');
  }

  @Post('listings/:listingId/resume')
  @Header('Cache-Control', 'no-store')
  resumeListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
  ) {
    return this.seller.transitionListing(user.id, listingId, 'resume');
  }

  @Post('listings/:listingId/archive')
  @Header('Cache-Control', 'no-store')
  archiveListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
  ) {
    return this.seller.transitionListing(user.id, listingId, 'archive');
  }
}
