import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CartModule } from './cart/cart.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { MediaModule } from './media/media.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { SellerModule } from './seller/seller.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [DatabaseModule, HealthModule, AuthModule, UsersModule, CatalogModule, CartModule, MediaModule, NotificationsModule, SellerModule, MessagingModule],
})
export class AppModule {}
