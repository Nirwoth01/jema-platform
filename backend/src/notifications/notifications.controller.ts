import { Body, Controller, Get, Header, Inject, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { UpdateNotificationPreferenceDto } from './notification-preference.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notifications')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.notifications.list(user.id);
  }

  @Get('preferences')
  @Header('Cache-Control', 'no-store')
  listPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.notifications.listPreferences(user.id);
  }

  @Patch('preferences')
  @Header('Cache-Control', 'no-store')
  updatePreference(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateNotificationPreferenceDto,
  ) {
    return this.notifications.updatePreference(user.id, body.notificationType, body.isEnabled);
  }

  @Patch(':notificationId/read')
  @Header('Cache-Control', 'no-store')
  markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId', new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.notifications.markRead(user.id, notificationId);
  }

  @Post('read-all')
  @Header('Cache-Control', 'no-store')
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notifications.markAllRead(user.id);
  }
}
