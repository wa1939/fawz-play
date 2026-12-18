import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  signInWithProvider: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  AuthContext: React.createContext(undefined),
  useAuth: () => ({ session: null, loading: false, signIn: mocks.signIn, signInWithProvider: mocks.signInWithProvider }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ lang: 'en', dir: 'ltr', setLang: vi.fn(), t: (_ar: string, en: string) => en }),
}));

async function renderLogin(providers: string, passwordDisabled = '') {
  vi.resetModules();
  vi.stubEnv('VITE_AUTH_PROVIDERS', providers);
  vi.stubEnv('VITE_AUTH_PASSWORD_DISABLED', passwordDisabled);
  const { default: LoginPage } = await import('./LoginPage');
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/home" element={<div>HOME</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LoginPage single sign-on configuration', () => {
  beforeEach(() => {
    mocks.signIn.mockReset().mockResolvedValue({ error: null });
    mocks.signInWithProvider.mockReset().mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('shows one button per configured provider and starts the chosen flow with the parsed entry', async () => {
    await renderLogin('google,custom:acme:Acme SSO,saml:Staff SSO,saml-id:11111111-2222-3333-4444-555555555555:Staff IdP');
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acme SSO' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Staff SSO' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Staff IdP' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => expect(mocks.signInWithProvider).toHaveBeenCalledTimes(1));
    expect(mocks.signInWithProvider).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'google', kind: 'oauth', label: 'Sign in with Google' }),
      undefined,
    );

    // A SAML provider UUID needs no email lookup.
    fireEvent.click(screen.getByRole('button', { name: 'Staff IdP' }));
    await waitFor(() => expect(mocks.signInWithProvider).toHaveBeenCalledTimes(2));
    expect(mocks.signInWithProvider).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'saml-id' }), undefined);
  });

  it('asks for the club email only for SAML-by-domain, then forwards its domain', async () => {
    await renderLogin('saml:Staff SSO');
    fireEvent.click(screen.getByRole('button', { name: 'Staff SSO' }));
    const email = await screen.findByLabelText(/club email/i);
    expect(mocks.signInWithProvider).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: 'someone@example.com' } });
    fireEvent.click(within(email.closest('form') as HTMLElement).getByRole('button', { name: /Continue|متابعة/ }));
    await waitFor(() => expect(mocks.signInWithProvider).toHaveBeenCalledWith(expect.objectContaining({ kind: 'saml' }), 'someone@example.com'));
  });

  it('renders the plain password form when no provider is configured', async () => {
    await renderLogin('');
    expect(screen.queryByRole('button', { name: /Sign in with|SSO/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
  });

  it('renders SSO-only mode when password login is disabled', async () => {
    await renderLogin('google,azure', 'true');
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in with Microsoft' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it('ignores provider ids that are not Supabase providers instead of rendering a button that cannot work', async () => {
    await renderLogin('okta,oidc:corp,github');
    expect(screen.getByRole('button', { name: 'Sign in with GitHub' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Okta/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /corp/ })).not.toBeInTheDocument();
  });
});
