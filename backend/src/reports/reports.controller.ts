import { Body, Controller, Get, Header, Inject, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { CreateListingReportDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get('mine')
  @Header('Cache-Control', 'no-store')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.reports.listMyReports(user.id);
  }

  @Post('listings/:listingId')
  @Header('Cache-Control', 'no-store')
  createListingReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: CreateListingReportDto,
  ) {
    return this.reports.submitListingReport(user.id, listingId, dto);
  }
}
