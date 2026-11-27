import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { ModeratorGuard } from './moderator.guard.js';
import { ModerationDecisionDto } from './seller.dto.js';
import { SellerService } from './seller.service.js';
import { ListingMediaService } from '../media/listing-media.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { ReportReviewNoteDto } from '../reports/reports.dto.js';

@Controller('seller/review')
@UseGuards(SessionAuthGuard, CsrfGuard, ModeratorGuard)
export class SellerReviewController {
  constructor(
    @Inject(SellerService) private readonly seller: SellerService,
    @Inject(ListingMediaService) private readonly media: ListingMediaService,
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  getQueue() {
    return this.seller.getReviewQueue();
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  reportQueue(@CurrentUser() moderator: AuthenticatedUser) {
    return this.reports.reviewQueue(moderator.id);
  }

  @Post('reports/:reportId/claim')
  @Header('Cache-Control', 'no-store')
  claimReport(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
  ) {
    return this.reports.claimReport(reportId, moderator.id);
  }

  @Post('reports/:reportId/release')
  @Header('Cache-Control', 'no-store')
  releaseReport(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
  ) {
    return this.reports.releaseReport(reportId, moderator.id);
  }

  @Post('reports/:reportId/dismiss')
  @Header('Cache-Control', 'no-store')
  dismissReport(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
    @Body() dto: ReportReviewNoteDto,
  ) {
    return this.reports.dismissReport(reportId, moderator.id, dto.reviewerNote);
  }

  @Post('reports/:reportId/hide-listing')
  @Header('Cache-Control', 'no-store')
  hideListingForReport(
    @CurrentUser() moderator: AuthenticatedUser,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
    @Body() dto: ReportReviewNoteDto,
  ) {
    return this.reports.hideListingForReport(reportId, moderator.id, dto.reviewerNote);
  }

  @Get('listings/:listingId/media/:assetId')
  @Header('Cache-Control', 'private, no-store')
  async getReviewImage(
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const image = await this.media.readReviewImage(listingId, assetId);
    response.setHeader('Content-Type', image.mimeType);
    response.setHeader('Content-Length', image.fileSizeBytes);
    response.setHeader('Content-Disposition', 'inline');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(image.content, { type: image.mimeType, length: Number(image.fileSizeBytes) });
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
