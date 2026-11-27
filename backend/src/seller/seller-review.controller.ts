import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { ModeratorGuard } from './moderator.guard.js';
import { ModerationDecisionDto } from './seller.dto.js';
import { SellerService } from './seller.service.js';

@Controller('seller/review')
@UseGuards(SessionAuthGuard, CsrfGuard, ModeratorGuard)
export class SellerReviewController {
  constructor(@Inject(SellerService) private readonly seller: SellerService) {}

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  getQueue() {
    return this.seller.getReviewQueue();
  }

  @Post('sellers/:sellerProfileId/approve')
  @Header('Cache-Control', 'no-store')
  approveSeller(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('sellerProfileId', new ParseUUIDPipe()) sellerProfileId: string,
    @Body() dto: ModerationDecisionDto,
  ) {
    return this.seller.reviewSeller(sellerProfileId, moderator.id, true, dto.reviewerNote);
  }

  @Post('sellers/:sellerProfileId/reject')
  @Header('Cache-Control', 'no-store')
  rejectSeller(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('sellerProfileId', new ParseUUIDPipe()) sellerProfileId: string,
    @Body() dto: ModerationDecisionDto,
  ) {
    return this.seller.reviewSeller(sellerProfileId, moderator.id, false, dto.reviewerNote);
  }

  @Post('listings/:listingId/approve')
  @Header('Cache-Control', 'no-store')
  approveListing(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: ModerationDecisionDto,
  ) {
    return this.seller.reviewListing(listingId, moderator.id, true, dto.reviewerNote);
  }

  @Post('listings/:listingId/reject')
  @Header('Cache-Control', 'no-store')
  rejectListing(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: ModerationDecisionDto,
  ) {
    return this.seller.reviewListing(listingId, moderator.id, false, dto.reviewerNote);
  }
}
