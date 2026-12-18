import { describe, expect, it } from 'vitest';
import {
  buildCodeEntryUrl,
  buildLegacyConfirmationUrl,
  parseAuthEmailFlow,
} from './links';

const appOrigin = 'https://scanner-safe.example.test';
const runtimeCredential = () => crypto.randomUUID();
const runtimeRecipient = () => `scanner-safe-${crypto.randomUUID()}@example.test`;

describe('auth email URL builders', () => {
  it.each(['signup', 'invite', 'recovery', 'magiclink'] as const)(
    'builds a token-free %s code-entry URL',
    (type) => {
      const credential = runtimeCredential();
      const recipient = runtimeRecipient();
      const url = new URL(buildCodeEntryUrl(appOrigin, type));

      expect(url.origin).toBe(appOrigin);
      expect(url.pathname).toBe('/verify-email');
      expect([...url.searchParams.keys()]).toEqual(['type']);
      expect(url.searchParams.get('type')).toBe(type);
      expect(url.toString().includes(credential)).toBe(false);
      expect(url.toString().includes(recipient)).toBe(false);
    },
  );

  it.each(['signup', 'invite', 'recovery', 'magiclink'] as const)(
    'routes the legacy %s callback through explicit user intent',
    (type) => {
    const credential = runtimeCredential();
    const url = new URL(buildLegacyConfirmationUrl({
      action_type: type,
      token_hash: credential,
    }, appOrigin));

    expect(url.pathname).toBe('/auth/continue');
    expect(url.searchParams.get('type')).toBe(type);
    expect(url.searchParams.get('token_hash') === credential).toBe(true);
    expect(url.searchParams.has('email')).toBe(false);
    expect(url.searchParams.has('token')).toBe(false);
    },
  );

  it('rejects missing and unknown flow values', () => {
    expect(parseAuthEmailFlow(undefined)).toBeNull();
    expect(parseAuthEmailFlow('other')).toBeNull();
    expect(() => buildCodeEntryUrl(appOrigin, 'other')).toThrow('Unsupported auth email flow');
    expect(() => buildLegacyConfirmationUrl({ action_type: 'other' }, appOrigin))
      .toThrow('Unsupported auth email flow');
  });

  it('never treats the displayed email code as a legacy callback credential', () => {
    const displayedCode = String(
      100_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900_000,
    );

    expect(() => buildLegacyConfirmationUrl({
      action_type: 'invite',
      redirect_to: `${appOrigin}/set-password`,
      token: displayedCode,
    }, appOrigin)).toThrow('Missing legacy confirmation credential');
  });
});
