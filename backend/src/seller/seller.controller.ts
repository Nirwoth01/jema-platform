import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Patch,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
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

@Controller('seller')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class SellerController {
  constructor(@Inject(SellerService) private readonly seller: SellerService) {}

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
