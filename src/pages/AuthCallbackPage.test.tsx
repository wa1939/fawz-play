import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  complete: vi.fn(() => true),
  cancel: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: mocks.getSession, exchangeCodeForSession: mocks.exchangeCodeForSession } },
}));
vi.mock('@/contexts/AuthContext', () => ({
  AuthContext: React.createContext(undefined),
  useAuth: () => ({ session: null, beginAuthEntry: () => ({ complete: mocks.complete, cancel: mocks.cancel }) }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ lang: 'en', dir: 'ltr', t: (_ar: string, en: string) => en }),
}));
vi.mock('@/components/FawzLogo', () => ({ default: () => <div data-testid="logo" /> }));

import AuthCallbackPage from './AuthCallbackPage';

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/home" element={<div>HOME</div>} />
        <Route path="/login" element={<div>LOGIN</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe('AuthCallbackPage (OAuth / OIDC / SAML PKCE landing)', () => {
  beforeEach(() => {
    mocks.getSession.mockReset().mockResolvedValue({ data: { session: null } });
    mocks.exchangeCodeForSession.mockReset();
    mocks.complete.mockClear();
    mocks.cancel.mockClear();
  });

  it('exchanges the code exactly once, completes the auth entry and lands on /home', async () => {
    const session = { access_token: 'a', refresh_token: 'r' };
    mocks.exchangeCodeForSession.mockResolvedValue({ data: { session }, error: null });
    renderAt('/auth/callback?code=pkce-code-1');
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument());
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-1');
    expect(mocks.complete).toHaveBeenCalledWith(session);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it('prefers an existing session over spending the code again', async () => {
    const session = { access_token: 'existing', refresh_token: 'r' };
    mocks.getSession.mockResolvedValue({ data: { session } });
    renderAt('/auth/callback?code=already-used');
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument());
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mocks.complete).toHaveBeenCalledWith(session);
  });

  it('shows the provider error description without touching the code', () => {
    renderAt('/auth/callback?error=access_denied&error_description=The+user+denied+access');
    expect(screen.getByRole('status')).toHaveTextContent("We couldn’t finish signing you in");
    expect(screen.getByText('The user denied access')).toBeInTheDocument();
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Back to sign in' }));
    expect(screen.getByText('LOGIN')).toBeInTheDocument();
  });

  it('cancels the auth entry and offers a way back when the exchange fails', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: { message: 'Code expired' } });
    renderAt('/auth/callback?code=expired');
    await waitFor(() => expect(screen.getByText('Code expired')).toBeInTheDocument());
    expect(mocks.cancel).toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});
