export type PasswordCompletionFailureKind =
  | 'completion-in-progress'
  | 'editable'
  | 'reissue-required'
  | 'retryable'
  | 'temporary-password-reused'
  | 'weak-password';

type ResponseLike = {
  status?: unknown;
  clone?: () => ResponseLike;
  json?: () => Promise<unknown>;
};

function responseFrom(error: unknown, response?: Response): ResponseLike | null {
  if (response) return response;
  if (!error || typeof error !== 'object') return null;
  const context = (error as { context?: unknown }).context;
  return context && typeof context === 'object' ? context as ResponseLike : null;
}

function normalizedCode(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

async function readHttpFailure(
  error: unknown,
  response?: Response,
): Promise<{
  code: string | null;
  message: string | null;
  retryable: boolean | null;
  status: number | null;
}> {
  const source = responseFrom(error, response);
  if (!source) return {
    code: null,
    message: null,
    retryable: null,
    status: null,
  };

  const status = typeof source.status === 'number' ? source.status : null;
  try {
    const readable = typeof source.clone === 'function' ? source.clone() : source;
    const payload = typeof readable.json === 'function' ? await readable.json() : null;
    if (!payload || typeof payload !== 'object') {
      return { code: null, message: null, retryable: null, status };
    }
    const body = payload as { code?: unknown; error?: unknown; retryable?: unknown };
    return {
      code: normalizedCode(body.code),
      message: typeof body.error === 'string' ? body.error : null,
      retryable: typeof body.retryable === 'boolean' ? body.retryable : null,
      status,
    };
  } catch {
    return { code: null, message: null, retryable: null, status };
  }
}

export async function classifyPasswordCompletionFailure(
  error: unknown,
  response?: Response,
): Promise<PasswordCompletionFailureKind> {
  const { code, message, retryable, status } = await readHttpFailure(error, response);
  const normalizedMessage = normalizedCode(message);

  if (
    code === 'TEMP_PASSWORD_REUSED'
    || code === 'TEMPORARY_PASSWORD_REUSED'
    || normalizedMessage?.includes('DIFFERENT_FROM_THE_TEMPORARY_PASSWORD')
  ) {
    return 'temporary-password-reused';
  }
  if (
    code === 'WEAK_PASSWORD'
    || code === 'INVALID_PASSWORD'
    || code === 'PASSWORD_TOO_WEAK'
    || normalizedMessage?.includes('PASSWORD_DOES_NOT_MEET_REQUIREMENTS')
  ) {
    return 'weak-password';
  }
  if (
    code === 'REISSUE_REQUIRED'
    || normalizedMessage?.includes('MUST_BE_COMPLETED_BY_AN_ADMINISTRATOR')
  ) {
    return 'reissue-required';
  }
  if (
    code === 'PASSWORD_COMPLETION_IN_PROGRESS'
    || normalizedMessage?.includes('OPERATION_IS_ALREADY_IN_PROGRESS')
  ) {
    return 'completion-in-progress';
  }
  if (
    code === 'PASSWORD_CHANGE_PENDING'
    || code === 'PASSWORD_FINALIZATION_PENDING'
    || code === 'PASSWORD_UPDATE_UNCERTAIN'
    || code === 'PASSWORD_UPDATE_PENDING'
    || normalizedMessage?.includes('STILL_BEING_RECONCILED')
  ) {
    return 'retryable';
  }
  if (retryable === true) return 'retryable';
  if (status !== null && status >= 400 && status < 500) return 'editable';
  return 'retryable';
}
