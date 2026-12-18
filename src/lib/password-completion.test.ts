import { describe, expect, it } from 'vitest';
import { classifyPasswordCompletionFailure } from './password-completion';

function httpFailure(status: number, code?: string, retryable?: boolean) {
  const response = new Response(JSON.stringify({
    ...(code ? { code } : { error: 'generic' }),
    ...(retryable === undefined ? {} : { retryable }),
  }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  return {
    error: { name: 'FunctionsHttpError', context: response },
    response,
  };
}

describe('classifyPasswordCompletionFailure', () => {
  it.each([
    [400, 'TEMP_PASSWORD_REUSED', 'temporary-password-reused'],
    [422, 'invalid_password', 'weak-password'],
    [409, 'REISSUE_REQUIRED', 'reissue-required'],
    [409, 'PASSWORD_COMPLETION_IN_PROGRESS', 'completion-in-progress'],
    [400, undefined, 'editable'],
    [503, undefined, 'retryable'],
    [503, 'password_update_uncertain', 'retryable'],
  ] as const)('classifies HTTP %s / %s as %s', async (status, code, expected) => {
    const failure = httpFailure(status, code);

    await expect(
      classifyPasswordCompletionFailure(failure.error, failure.response),
    ).resolves.toBe(expected);
  });

  it('treats fetch and relay failures as uncertain and retryable', async () => {
    await expect(
      classifyPasswordCompletionFailure({ name: 'FunctionsFetchError' }),
    ).resolves.toBe('retryable');
  });

  it('honors an explicit retryable response even when its HTTP status is a conflict', async () => {
    const failure = httpFailure(409, 'future_retryable_conflict', true);

    await expect(
      classifyPasswordCompletionFailure(failure.error, failure.response),
    ).resolves.toBe('retryable');
  });
});
