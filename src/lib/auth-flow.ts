import type { Session } from '@supabase/supabase-js';

export type AuthFlowType = 'invite' | 'recovery' | 'signup' | 'magiclink';
export type AuthCallbackLocation = Pick<Location, 'search' | 'hash'>;

export const AUTH_FLOW_TYPES = ['invite', 'recovery', 'signup', 'magiclink'] as const;
const AUTH_FLOW_TYPE_SET = new Set<string>(AUTH_FLOW_TYPES);

export const isAuthFlowType = (value: unknown): value is AuthFlowType =>
  typeof value === 'string' && AUTH_FLOW_TYPE_SET.has(value);

const parseParams = (value: string) => {
  const normalized = value.startsWith('#') || value.startsWith('?') ? value.slice(1) : value;
  return new URLSearchParams(normalized);
};

export const getAuthCallbackParams = (location: AuthCallbackLocation = window.location) => {
  const searchParams = parseParams(location.search);
  const hashParams = parseParams(location.hash);
  const rawType = searchParams.get('type') ?? hashParams.get('type');
  const type = isAuthFlowType(rawType) ? rawType : null;

  return {
    type,
    tokenHash: searchParams.get('token_hash') ?? hashParams.get('token_hash'),
    token: searchParams.get('token') ?? hashParams.get('token'),
    code: searchParams.get('code') ?? hashParams.get('code'),
    accessToken: hashParams.get('access_token') ?? searchParams.get('access_token'),
    refreshToken: hashParams.get('refresh_token') ?? searchParams.get('refresh_token'),
    email: searchParams.get('email') ?? hashParams.get('email'),
  };
};

export const hasAuthCallbackParams = (location: AuthCallbackLocation = window.location) => {
  const { tokenHash, token, code, accessToken, refreshToken } = getAuthCallbackParams(location);

  return Boolean(tokenHash || token || code || (accessToken && refreshToken));
};

export const getAuthRedirectTarget = (location: AuthCallbackLocation = window.location) => {
  const { type, tokenHash, token, code, accessToken, refreshToken } = getAuthCallbackParams(location);
  const hasAuthParams = Boolean(tokenHash || token || code || (accessToken && refreshToken));

  if (!hasAuthParams) {
    return null;
  }

  if (!type) {
    return null;
  }

  if (type === 'recovery') return '/reset-password';
  if (type === 'magiclink') return '/home';
  return '/set-password';
};

export const applyAuthCallbackSession = async (location: AuthCallbackLocation = window.location) => {
  const { supabase } = await import('@/integrations/supabase/client');
  const { type, tokenHash, token, code, accessToken, refreshToken, email } = getAuthCallbackParams(location);
  const hasAuthParams = Boolean(tokenHash || token || code || (accessToken && refreshToken));

  if (hasAuthParams && !type) {
    return {
      data: { session: null, user: null },
      error: new Error('AUTH_CALLBACK_INVALID'),
    };
  }

  if (tokenHash && type) {
    return supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
  }

  if (token && type && email) {
    return supabase.auth.verifyOtp({
      type,
      token,
      email,
    });
  }

  if (code) {
    return supabase.auth.exchangeCodeForSession(code);
  }

  if (accessToken && refreshToken) {
    return supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
  }

  return { data: { session: null, user: null }, error: null };
};

export const waitForAuthSession = async (timeoutMs = 4000): Promise<Session | null> => {
  const { supabase } = await import('@/integrations/supabase/client');
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session) {
    return session;
  }

  return await new Promise((resolve) => {
    let settled = false;

    const finish = (value: Session | null, subscription?: { unsubscribe: () => void }) => {
      if (settled) return;
      settled = true;
      subscription?.unsubscribe();
      resolve(value);
    };

    const timer = window.setTimeout(async () => {
      const {
        data: { session: latestSession },
      } = await supabase.auth.getSession();
      finish(latestSession ?? null, subscription);
    }, timeoutMs);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!nextSession) return;
      window.clearTimeout(timer);
      finish(nextSession, subscription);
    });
  });
};

export const clearAuthCallbackUrl = (pathname: string = window.location.pathname) => {
  window.history.replaceState(null, '', pathname);
};
