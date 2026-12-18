import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyAuthCallbackSession,
  getAuthCallbackParams,
  getAuthRedirectTarget,
  isAuthFlowType,
} from './auth-flow';

const authMocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  setSession: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: authMocks,
  },
}));

const locationFor = (path: string, query = '') =>
  new URL(`${window.location.origin}${path}${query}`) as unknown as Location;

describe('scanner-safe auth flow parsing', () => {
  beforeEach(() => {
    authMocks.exchangeCodeForSession.mockReset();
    authMocks.setSession.mockReset();
    authMocks.verifyOtp.mockReset();
  });

  it.each(['signup', 'invite', 'recovery', 'magiclink'] as const)(
    'allow-lists the %s flow at runtime',
    (type) => {
      expect(isAuthFlowType(type)).toBe(true);
      expect(getAuthCallbackParams(locationFor('/verify-email', `?type=${type}`)).type).toBe(type);
    },
  );

  it('rejects missing and unknown types instead of inferring from the password route', () => {
    const generatedCredential = crypto.randomUUID();
    const missingType = locationFor('/reset-password', `?code=${generatedCredential}`);
    const unknownType = locationFor('/set-password', `?type=other&code=${generatedCredential}`);

    expect(getAuthCallbackParams(missingType).type).toBeNull();
    expect(getAuthCallbackParams(unknownType).type).toBeNull();
    expect(getAuthRedirectTarget(missingType)).toBeNull();
    expect(getAuthRedirectTarget(unknownType)).toBeNull();
  });

  it('does not exchange callback credentials without an allow-listed explicit type', async () => {
    const generatedCredential = crypto.randomUUID();
    const result = await applyAuthCallbackSession(
      locationFor('/reset-password', `?code=${generatedCredential}`),
    );

    expect(result.error).not.toBeNull();
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
    expect(authMocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(authMocks.setSession).not.toHaveBeenCalled();
  });

  it.each([
    ['recovery', '/reset-password'],
    ['invite', '/set-password'],
    ['signup', '/set-password'],
    ['magiclink', '/home'],
  ] as const)('routes an explicit %s callback to %s', (type, expected) => {
    const generatedCredential = crypto.randomUUID();
    const location = locationFor('/', `?type=${type}&code=${generatedCredential}`);

    expect(getAuthRedirectTarget(location)).toBe(expected);
  });
});
