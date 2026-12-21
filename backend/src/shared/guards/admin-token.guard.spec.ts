import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminTokenGuard } from './admin-token.guard';

function contextWithHeader(value?: string): ExecutionContext {
  const request = {
    header: (name: string) =>
      name.toLowerCase() === 'x-admin-token' ? value : undefined,
  };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AdminTokenGuard', () => {
  const guard = new AdminTokenGuard();
  const original = process.env.ADMIN_TOKEN;

  afterEach(() => {
    if (original === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = original;
  });

  it('switches admin endpoints off when ADMIN_TOKEN is not set', () => {
    delete process.env.ADMIN_TOKEN;
    expect(() => guard.canActivate(contextWithHeader('anything'))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a missing or wrong token', () => {
    process.env.ADMIN_TOKEN = 'correct-token';
    expect(() => guard.canActivate(contextWithHeader())).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(contextWithHeader('wrong-token'))).toThrow(
      ForbiddenException,
    );
  });

  it('allows the matching token', () => {
    process.env.ADMIN_TOKEN = 'correct-token';
    expect(guard.canActivate(contextWithHeader('correct-token'))).toBe(true);
  });
});
