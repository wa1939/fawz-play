import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// Source-level contract only: the hook entrypoint pulls `npm:` specifiers and
// Deno globals, so its pure logic lives in ./urls.ts and is tested there.
describe('auth email hook scanner-safe contract', () => {
  it('verifies Standard Webhooks signatures and never imports a vendor SDK', () => {
    const source = read('supabase/functions/auth-email-hook/index.ts');
    expect(source).toContain("from './urls.ts'");
    expect(source).toContain("from '../_shared/email/webhooks.ts'");
    expect(source).toContain("verifyStandardWebhook(payload, req.headers, Deno.env.get('SEND_EMAIL_HOOK_SECRET')");
    expect(source).toContain('hook.email ?? hook.email_data');
    expect(source).not.toMatch(/npm:@lovable\.dev\//);
    expect(source).not.toContain("from './prepare.ts'");
    expect(source).not.toContain('recipient_email:');
    expect(source).not.toMatch(/console\.(?:log|warn|error)\([^)]*(?:token_hash|confirmationUrl|send\.to\b)/s);
  });

  it.each(['signup', 'invite', 'recovery', 'magic-link'])('uses the one-time link only (no OTP code) in %s', (name) => {
    const source = read(`supabase/functions/_shared/email-templates/${name}.tsx`);
    expect(source).toContain('confirmationUrl: string');
    expect(source).toContain('href={confirmationUrl}');
    expect(source).not.toContain('codeEntryUrl');
    expect(source).not.toContain('{token}');
  });
});
