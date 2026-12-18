import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const authMocks = vi.hoisted(() => ({
  callback: undefined as ((event: AuthChangeEvent, session: Session | null) => void) | undefined,
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  rpc: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithSSO: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: authMocks.getSession,
      onAuthStateChange: authMocks.onAuthStateChange,
      signInWithPassword: authMocks.signInWithPassword,
      signInWithOAuth: authMocks.signInWithOAuth,
      signInWithSSO: authMocks.signInWithSSO,
      signOut: authMocks.signOut,
    },
    rpc: authMocks.rpc,
  },
}));

vi.mock('@/lib/auth-flow', () => ({ getAuthRedirectTarget: () => null }));

const sessionA = {
  access_token: 'local-session-token-a',
  user: { id: '10000000-0000-4000-8000-000000000001' },
} as Session;
const sessionB = {
  access_token: 'local-session-token-b',
  user: { id: '10000000-0000-4000-8000-000000000002' },
} as Session;

type AuthEntryHandle = {
  complete: (session: Session) => boolean;
  cancel: () => void;
};

const authEntryHandles: AuthEntryHandle[] = [];
const samlEmails: Array<string | undefined> = [];

function AuthProbe() {
  const auth = useAuth();
  return (
    <>
      <output aria-label="auth-state">
        {JSON.stringify({
          session: !!auth.session,
          user: auth.user?.id ?? null,
          profile: auth.profile?.full_name_en ?? null,
          loading: auth.loading,
          profileLoading: auth.profileLoading,
          profileError: !!auth.profileError,
        })}
      </output>
      <button type="button" onClick={() => void auth.signIn('staff@example.test', 'local-password')}>Sign in</button>
      <button
        type="button"
        onClick={() => {
          authEntryHandles.push(auth.beginAuthEntry());
        }}
      >
        Begin callback entry
      </button>
      <button type="button" onClick={() => void auth.signOut()}>Sign out</button>
      <button type="button" onClick={() => void auth.signInWithProvider({ id: 'google', label: 'Google', kind: 'oauth', scopes: 'openid', queryParams: { hd: 'example.com' } })}>Start google</button>
      <button type="button" onClick={() => void auth.signInWithProvider({ id: 'saml', label: 'Staff SSO', kind: 'saml' }, samlEmails.shift())}>Start saml</button>
      <button type="button" onClick={() => void auth.signInWithProvider({ id: '11111111-2222-3333-4444-555555555555', label: 'Staff IdP', kind: 'saml-id' })}>Start saml-id</button>
      <button type="button" onClick={() => void auth.refreshProfile()}>Retry profile</button>
    </>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>,
  );
}

describe('AuthProvider account lifecycle state', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    authMocks.callback = undefined;
    authEntryHandles.length = 0;
    authMocks.getSession.mockReset().mockResolvedValue({ data: { session: sessionA } });
    authMocks.signInWithOAuth.mockReset().mockResolvedValue({ data: {}, error: null });
    authMocks.signInWithSSO.mockReset().mockResolvedValue({ data: {}, error: null });
    samlEmails.length = 0;
    authMocks.signInWithPassword.mockReset().mockResolvedValue({
      data: { session: sessionB, user: sessionB.user },
      error: null,
    });
    authMocks.signOut.mockReset().mockResolvedValue({ error: null });
    authMocks.rpc.mockReset().mockImplementation((name: string) => {
      if (name === 'get_my_profile') {
        return Promise.resolve({ data: [{ id: sessionA.user.id, full_name_en: 'Returning Athlete' }], error: null });
      }
      if (name === 'has_role') return Promise.resolve({ data: false, error: null });
      throw new Error(`Unexpected RPC: ${name}`);
    });
    authMocks.onAuthStateChange.mockReset().mockImplementation(
      (callback: (event: AuthChangeEvent, nextSession: Session | null) => void) => {
        authMocks.callback = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    );
  });

  it('restores a startup session while keeping profile readiness separate', async () => {
    let resolveProfile!: (value: unknown) => void;
    const profileResult = new Promise((resolve) => { resolveProfile = resolve; });
    authMocks.rpc.mockImplementation((name: string) => {
      if (name === 'get_my_profile') return profileResult;
      return Promise.resolve({ data: false, error: null });
    });

    renderProvider();

    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}","profile":null,"loading":false,"profileLoading":true,"profileError":false`,
    ));

    resolveProfile({ data: [{ id: sessionA.user.id, full_name_en: 'Returning Athlete' }], error: null });

    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}","profile":"Returning Athlete","loading":false,"profileLoading":false,"profileError":false`,
    ));
  });

  it('exposes a retryable profile error instead of treating failure as a missing profile', async () => {
    authMocks.rpc.mockImplementation((name: string) => {
      if (name === 'get_my_profile') {
        return Promise.resolve({ data: null, error: { message: 'local test profile lookup failure' } });
      }
      return Promise.resolve({ data: false, error: null });
    });

    renderProvider();

    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}","profile":null,"loading":false,"profileLoading":false,"profileError":true`,
    ));

    authMocks.rpc.mockImplementation((name: string) => {
      if (name === 'get_my_profile') {
        return Promise.resolve({ data: [{ id: sessionA.user.id, full_name_en: 'Recovered Athlete' }], error: null });
      }
      return Promise.resolve({ data: false, error: null });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry profile' }));

    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}","profile":"Recovered Athlete","loading":false,"profileLoading":false,"profileError":false`,
    ));
  });

  it('ignores stale session A while sign-in B is pending and remains signed out when B fails', async () => {
    let resolveSignIn!: (value: unknown) => void;
    authMocks.signInWithPassword.mockReturnValue(new Promise((resolve) => { resolveSignIn = resolve; }));
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":true'));

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(authMocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'staff@example.test',
      password: 'local-password',
    }));

    await act(async () => {
      authMocks.callback?.('SIGNED_IN', sessionA);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');

    await act(async () => {
      resolveSignIn({
        data: { session: null, user: null },
        error: new Error('local invalid credentials'),
      });
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');
  });

  it('applies only the exact session returned by the current sign-in operation', async () => {
    let resolveSignIn!: (value: unknown) => void;
    authMocks.signInWithPassword.mockReturnValue(new Promise((resolve) => { resolveSignIn = resolve; }));
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":true'));

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(authMocks.signInWithPassword).toHaveBeenCalledOnce());

    await act(async () => {
      authMocks.callback?.('SIGNED_IN', sessionA);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');

    await act(async () => {
      resolveSignIn({
        data: { session: sessionB, user: sessionB.user },
        error: null,
      });
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionB.user.id}"`,
    ));
  });

  it('keeps a provider SIGNED_OUT event terminal through every listener session event', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":true'));

    await act(async () => {
      authMocks.callback?.('SIGNED_OUT', null);
      authMocks.callback?.('SIGNED_IN', sessionA);
      authMocks.callback?.('PASSWORD_RECOVERY', sessionB);
      authMocks.callback?.('TOKEN_REFRESHED', sessionA);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');
  });

  it('allows only the current auth-entry generation to complete with its exact session', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":true'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    fireEvent.click(screen.getByRole('button', { name: 'Begin callback entry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Begin callback entry' }));

    expect(authEntryHandles).toHaveLength(2);
    await act(async () => {
      expect(authEntryHandles[0].complete(sessionA)).toBe(false);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');

    await act(async () => {
      expect(authEntryHandles[1].complete(sessionB)).toBe(true);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionB.user.id}"`,
    );

    await act(async () => {
      authMocks.callback?.('SIGNED_IN', sessionA);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionB.user.id}"`,
    );
    expect(authEntryHandles[0].complete(sessionA)).toBe(false);
  });

  it('expires an unused auth-entry generation before it can complete', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":true'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Begin callback entry' }));
      await act(async () => {
        vi.advanceTimersByTime(60_000);
        await Promise.resolve();
      });
      await act(async () => {
        expect(authEntryHandles[0].complete(sessionB)).toBe(false);
        await Promise.resolve();
      });
      expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores a late entry event after a non-terminal startup intent expires', async () => {
    authMocks.getSession.mockResolvedValue({ data: { session: null } });
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false'));

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Begin callback entry' }));
      await act(async () => {
        vi.advanceTimersByTime(60_000);
        await Promise.resolve();
      });
      await act(async () => {
        authMocks.callback?.('SIGNED_IN', sessionB);
        await Promise.resolve();
      });
      expect(screen.getByLabelText('auth-state')).toHaveTextContent('"session":false');
      expect(authEntryHandles[0].complete(sessionB)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('allows an auth event to re-emit only the already accepted session', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}"`,
    ));

    await act(async () => {
      authMocks.callback?.('SIGNED_IN', sessionA);
      await Promise.resolve();
    });
    expect(screen.getByLabelText('auth-state')).toHaveTextContent(
      `"session":true,"user":"${sessionA.user.id}"`,
    );
  });
});

describe('signInWithProvider contract with @supabase/auth-js', () => {
  const callback = `${window.location.origin}/auth/callback`;

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    authMocks.getSession.mockReset().mockResolvedValue({ data: { session: null } });
    authMocks.onAuthStateChange.mockReset().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    authMocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
    authMocks.signInWithOAuth.mockReset().mockResolvedValue({ data: {}, error: null });
    authMocks.signInWithSSO.mockReset().mockResolvedValue({ data: {}, error: null });
  });

  it('maps an OAuth/OIDC entry to signInWithOAuth with the PKCE callback target, scopes and query params', async () => {
    renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'Start google' }));
    await waitFor(() => expect(authMocks.signInWithOAuth).toHaveBeenCalledTimes(1));
    expect(authMocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: callback, scopes: 'openid', queryParams: { hd: 'example.com' } },
    });
    expect(authMocks.signInWithSSO).not.toHaveBeenCalled();
  });

  it('maps SAML-by-domain to signInWithSSO({ domain }) and requires a club email first', async () => {
    samlEmails.push(undefined);
    renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'Start saml' }));
    await waitFor(() => expect(screen.getByLabelText('auth-state')).toBeInTheDocument());
    expect(authMocks.signInWithSSO).not.toHaveBeenCalled();

    samlEmails.push('someone@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Start saml' }));
    await waitFor(() => expect(authMocks.signInWithSSO).toHaveBeenCalledTimes(1));
    expect(authMocks.signInWithSSO).toHaveBeenCalledWith({ domain: 'example.com', options: { redirectTo: callback } });
  });

  it('maps a SAML provider UUID to signInWithSSO({ providerId }) — Supabase has no OIDC-by-UUID flow', async () => {
    renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'Start saml-id' }));
    await waitFor(() => expect(authMocks.signInWithSSO).toHaveBeenCalledTimes(1));
    expect(authMocks.signInWithSSO).toHaveBeenCalledWith({
      providerId: '11111111-2222-3333-4444-555555555555',
      options: { redirectTo: callback },
    });
    expect(authMocks.signInWithOAuth).not.toHaveBeenCalled();
  });

  it('returns the library error instead of throwing when the redirect cannot start', async () => {
    authMocks.signInWithOAuth.mockResolvedValue({ data: {}, error: { message: 'unsupported provider' } });
    let reported: unknown = 'not-called';
    function Probe() {
      const auth = useAuth();
      return <button type="button" onClick={() => void auth.signInWithProvider({ id: 'google', label: 'Google', kind: 'oauth' }).then((result) => { reported = result.error; })}>Start failing</button>;
    }
    render(<AuthProvider><Probe /></AuthProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Start failing' }));
    await waitFor(() => expect(reported).not.toBe('not-called'));
    expect((reported as Error).message).toBe('unsupported provider');
  });
});
