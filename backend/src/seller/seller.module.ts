import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { ModeratorGuard } from './moderator.guard.js';
import { SellerController } from './seller.controller.js';
import { SellerReviewController } from './seller-review.controller.js';
import { SellerService } from './seller.service.js';

@Module({
  imports: [AuthModule, MediaModule, NotificationsModule, ReportsModule],
  controllers: [SellerController, SellerReviewController],
  providers: [SellerService, ModeratorGuard],
})
export class SellerModule {}
