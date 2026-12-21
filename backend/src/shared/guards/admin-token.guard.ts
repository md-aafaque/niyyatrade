import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';

/**
 * Protects maintenance endpoints that call paid or rate-limited upstream
 * APIs. Callers send `X-Admin-Token: <ADMIN_TOKEN>`; with no ADMIN_TOKEN
 * configured the endpoints are switched off entirely.
 */
@Injectable()
export class AdminTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.ADMIN_TOKEN;
    if (!expected) {
      throw new ForbiddenException('Admin endpoints are disabled');
    }
    const given = context
      .switchToHttp()
      .getRequest<Request>()
      .header('x-admin-token');
    if (!given || !sameSecret(given, expected)) {
      throw new ForbiddenException('Invalid admin token');
    }
    return true;
  }
}

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
