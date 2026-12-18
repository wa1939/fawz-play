import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EmailOtpPage from './EmailOtpPage';

const pageMocks = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  beginAuthEntry: vi.fn(),
  completeAuthEntry: vi.fn(),
  cancelAuthEntry: vi.fn(),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (_ar: string, en: string) => en, dir: 'ltr' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ beginAuthEntry: pageMocks.beginAuthEntry }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { verifyOtp: pageMocks.verifyOtp } },
}));
vi.mock('@/components/FawzLogo', () => ({ default: () => <div>Fawz</div> }));
vi.mock('@/components/LanguageSwitcher', () => ({ default: () => null }));

const runtimeRecipient = () =>
  `scanner-safe-${crypto.randomUUID()}@${['example', 'test'].join('.')}`;
const runtimeCode = () =>
  String(100_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900_000);

function renderPage(type: string) {
  return render(
    <MemoryRouter initialEntries={[`/verify-email?type=${type}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/verify-email" element={<EmailOtpPage />} />
        <Route path="/set-password" element={<div>Set password destination</div>} />
        <Route path="/reset-password" element={<div>Reset password destination</div>} />
        <Route path="/home" element={<div>Authenticated destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function submitValues(email: string, code: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Six-digit code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));
}

describe('EmailOtpPage', () => {
  beforeEach(() => {
    pageMocks.completeAuthEntry.mockReset().mockReturnValue(true);
    pageMocks.cancelAuthEntry.mockReset();
    pageMocks.beginAuthEntry.mockReset().mockReturnValue({
      complete: pageMocks.completeAuthEntry,
      cancel: pageMocks.cancelAuthEntry,
    });
    pageMocks.verifyOtp.mockReset().mockResolvedValue({
      data: { session: { user: { id: 'local-user' } }, user: { id: 'local-user' } },
      error: null,
    });
  });

  it.each([
    ['signup', 'Set password destination'],
    ['invite', 'Set password destination'],
    ['recovery', 'Reset password destination'],
    ['magiclink', 'Authenticated destination'],
  ] as const)('verifies an explicit %s code and routes to the correct destination', async (type, destination) => {
    const email = runtimeRecipient();
    const code = runtimeCode();
    renderPage(type);

    submitValues(email, code);

    expect(await screen.findByText(destination)).toBeInTheDocument();
    expect(pageMocks.verifyOtp).toHaveBeenCalledTimes(1);
    const [request] = pageMocks.verifyOtp.mock.calls[0];
    expect(request.type).toBe(type);
    expect(request.email === email).toBe(true);
    expect(request.token === code).toBe(true);
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.completeAuthEntry).toHaveBeenCalledWith({
      user: { id: 'local-user' },
    });
    expect(pageMocks.cancelAuthEntry).not.toHaveBeenCalled();
  });

  it.each(['', '12345', '1234567', '12a456'])(
    'rejects a malformed code without calling Supabase',
    async (code) => {
      renderPage('invite');
      submitValues(runtimeRecipient(), code);

      expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t verify the code.');
      expect(pageMocks.verifyOtp).not.toHaveBeenCalled();
      expect(pageMocks.beginAuthEntry).not.toHaveBeenCalled();
    },
  );

  it('rejects an unknown flow without attempting verification', async () => {
    renderPage('other');
    submitValues(runtimeRecipient(), runtimeCode());

    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t verify the code.');
    expect(pageMocks.verifyOtp).not.toHaveBeenCalled();
    expect(pageMocks.beginAuthEntry).not.toHaveBeenCalled();
  });

  it('shows a generic failure and never exposes provider details', async () => {
    pageMocks.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'PROVIDER_INTERNAL_DETAIL' },
    });
    renderPage('recovery');

    submitValues(runtimeRecipient(), runtimeCode());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t verify the code.');
    expect(alert).not.toHaveTextContent('PROVIDER_INTERNAL_DETAIL');
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
  });

  it('recovers generically when the Auth client rejects the request', async () => {
    pageMocks.verifyOtp.mockRejectedValue(new Error('NETWORK_INTERNAL_DETAIL'));
    renderPage('invite');

    submitValues(runtimeRecipient(), runtimeCode());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t verify the code.');
    expect(alert).not.toHaveTextContent('NETWORK_INTERNAL_DETAIL');
    expect(screen.getByRole('button', { name: 'Verify code' })).toBeEnabled();
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
  });

  it('cancels auth entry when verification returns no session', async () => {
    pageMocks.verifyOtp.mockResolvedValue({
      data: { session: null, user: { id: 'local-user' } },
      error: null,
    });
    renderPage('signup');

    submitValues(runtimeRecipient(), runtimeCode());

    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t verify the code.');
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Set password destination')).not.toBeInTheDocument();
  });

  it('prevents duplicate verification while a submission is pending', async () => {
    let resolveRequest!: (value: unknown) => void;
    pageMocks.verifyOtp.mockImplementation(() => new Promise((resolve) => {
      resolveRequest = resolve;
    }));
    renderPage('signup');
    const email = runtimeRecipient();
    const code = runtimeCode();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Six-digit code'), { target: { value: code } });
    const button = screen.getByRole('button', { name: 'Verify code' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(pageMocks.verifyOtp).toHaveBeenCalledTimes(1);
    resolveRequest({
      data: { session: { user: { id: 'local-user' } }, user: { id: 'local-user' } },
      error: null,
    });
    expect(await screen.findByText('Set password destination')).toBeInTheDocument();
  });

  it('cancels an in-flight auth entry on unmount', async () => {
    let resolveRequest!: (value: unknown) => void;
    pageMocks.verifyOtp.mockImplementation(() => new Promise((resolve) => {
      resolveRequest = resolve;
    }));
    const view = renderPage('signup');

    submitValues(runtimeRecipient(), runtimeCode());
    await waitFor(() => expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1));
    view.unmount();

    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    resolveRequest({
      data: { session: { user: { id: 'local-user' } }, user: { id: 'local-user' } },
      error: null,
    });
  });

  it('does not persist or log the submitted code', async () => {
    const localStorageSpy = vi.spyOn(Storage.prototype, 'setItem');
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const code = runtimeCode();
    renderPage('magiclink');

    submitValues(runtimeRecipient(), code);
    await waitFor(() => expect(pageMocks.verifyOtp).toHaveBeenCalledTimes(1));

    expect(localStorageSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    localStorageSpy.mockRestore();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });
});
