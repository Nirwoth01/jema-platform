import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ModeratorGuard } from './moderator.guard.js';
import { SellerController } from './seller.controller.js';
import { SellerReviewController } from './seller-review.controller.js';
import { SellerService } from './seller.service.js';

@Module({
  imports: [AuthModule],
  controllers: [SellerController, SellerReviewController],
  providers: [SellerService, ModeratorGuard],
})
export class SellerModule {}
