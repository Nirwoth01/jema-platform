import { Body, Controller, Delete, Get, Header, Inject, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import { CsrfGuard } from '../common/security/csrf.guard.js';
import { SessionAuthGuard } from '../common/security/session-auth.guard.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { AddressDto } from './dto/address.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<AuthenticatedUser> {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('me/addresses')
  @Header('Cache-Control', 'no-store')
  addresses(@CurrentUser() user: AuthenticatedUser) {
    return this.users.listAddresses(user.id);
  }

  @Post('me/addresses')
  @Header('Cache-Control', 'no-store')
  createAddress(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddressDto) {
    return this.users.createAddress(user.id, dto);
  }

  @Patch('me/addresses/:addressId')
  @Header('Cache-Control', 'no-store')
  updateAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
    @Body() dto: AddressDto,
  ) {
    return this.users.updateAddress(user.id, addressId, dto);
  }

  @Delete('me/addresses/:addressId')
  @Header('Cache-Control', 'no-store')
  deleteAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
  ) {
    return this.users.deleteAddress(user.id, addressId);
  }
}
