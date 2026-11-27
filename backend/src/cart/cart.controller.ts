import { Body, Controller, Delete, Get, Header, Inject, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { AddCartItemDto, UpdateCartItemDto } from './cart.dto.js';
import { CartService } from './cart.service.js';

@Controller('cart')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class CartController {
  constructor(@Inject(CartService) private readonly cart: CartService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getCart(@CurrentUser() user: AuthenticatedUser) {
    return this.cart.getCart(user.id);
  }

  @Post('items')
  @Header('Cache-Control', 'no-store')
  addItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddCartItemDto) {
    return this.cart.addItem(user.id, dto.listingId, dto.variantId, dto.quantity ?? 1);
  }

  @Patch('items/:itemId')
  @Header('Cache-Control', 'no-store')
  updateQuantity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cart.updateQuantity(user.id, itemId, dto.quantity);
  }

  @Delete('items/:itemId')
  @Header('Cache-Control', 'no-store')
  removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ) {
    return this.cart.removeItem(user.id, itemId);
  }
}
