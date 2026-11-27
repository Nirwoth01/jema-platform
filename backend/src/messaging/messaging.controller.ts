import { Body, Controller, Get, Header, Inject, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { CreateListingInquiryDto, SendMessageDto } from './messaging.dto.js';
import { MessagingService } from './messaging.service.js';

@Controller('messaging')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class MessagingController {
  constructor(@Inject(MessagingService) private readonly messaging: MessagingService) {}

  @Get('conversations')
  @Header('Cache-Control', 'no-store')
  listConversations(@CurrentUser() user: AuthenticatedUser) {
    return this.messaging.listConversations(user.id);
  }

  @Get('conversations/:conversationId')
  @Header('Cache-Control', 'no-store')
  getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return this.messaging.getConversation(user.id, conversationId);
  }

  @Post('listings/:listingId')
  @Header('Cache-Control', 'no-store')
  startListingInquiry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', new ParseUUIDPipe()) listingId: string,
    @Body() dto: CreateListingInquiryDto,
  ) {
    return this.messaging.startListingInquiry(user.id, listingId, dto.body);
  }

  @Post('conversations/:conversationId/messages')
  @Header('Cache-Control', 'no-store')
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messaging.sendMessage(user.id, conversationId, dto.body);
  }
}
