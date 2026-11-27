import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';

@Injectable()
export class ModeratorGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user || !user.roles.some((role) => role === 'moderator' || role === 'administrator')) {
      throw new ForbiddenException('Accès réservé à l’équipe de modération Jema.');
    }
    return true;
  }
}
