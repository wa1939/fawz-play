import { describe, expect, it } from 'vitest';
import { AUTH_EMAIL_FLOWS } from './links';
import { prepareAuthFlowEmail } from './prepare';

const runtimeCode = () => String(100_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900_000);

describe('prepareAuthFlowEmail', () => {
  it.each(AUTH_EMAIL_FLOWS)('prepares the deployed %s template payload with code and both safe entry paths', (flow) => {
    const token = runtimeCode();
    const credential = crypto.randomUUID();
    const prepared = prepareAuthFlowEmail({
      action_type: flow,
      token,
      token_hash: credential,
    }, 'https://app.example.test', 'Example');

    const codeEntryUrl = new URL(prepared.templateProps.codeEntryUrl);
    const confirmationUrl = new URL(prepared.templateProps.confirmationUrl);

    expect(prepared.flow).toBe(flow);
    expect(prepared.templateProps.token === token).toBe(true);
    expect(codeEntryUrl.pathname).toBe('/verify-email');
    expect(codeEntryUrl.searchParams.get('type')).toBe(flow);
    expect(codeEntryUrl.searchParams.has('token')).toBe(false);
    expect(codeEntryUrl.searchParams.has('token_hash')).toBe(false);
    expect(confirmationUrl.pathname).toBe('/auth/continue');
    expect(confirmationUrl.searchParams.get('type')).toBe(flow);
    expect(confirmationUrl.searchParams.get('token_hash') === credential).toBe(true);
  });

  it.each([
    undefined,
    '',
    '12345',
    '1234567',
    'abcdef',
  ])('still prepares link-only email content when no valid code is present', (token) => {
    const prepared = prepareAuthFlowEmail({
      action_type: 'signup',
      token,
      token_hash: crypto.randomUUID(),
    }, 'https://app.example.test', 'Example');

    expect(prepared.templateProps.token).toBe('');
    expect(new URL(prepared.templateProps.confirmationUrl).pathname).toBe('/auth/continue');
  });


  it('rejects a legacy payload that cannot provide a callback credential', () => {
    expect(() => prepareAuthFlowEmail({
      action_type: 'recovery',
      token: runtimeCode(),
    }, 'https://app.example.test', 'Example')).toThrow('Missing legacy confirmation credential');
  });
});
