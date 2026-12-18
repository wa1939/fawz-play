import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ResetPasswordPage from './ResetPasswordPage';

const pageMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  invoke: vi.fn(),
  refreshProfile: vi.fn(),
  beginAuthEntry: vi.fn(),
  completeAuthEntry: vi.fn(),
  cancelAuthEntry: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  applyCallback: vi.fn(),
  clearUrl: vi.fn(),
  waitForSession: vi.fn(),
  callbackParams: {} as Record<string, unknown>,
  hasCallback: false,
  trace: [] as string[],
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (_ar: string, en: string) => en, dir: 'ltr' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    beginAuthEntry: pageMocks.beginAuthEntry,
    refreshProfile: pageMocks.refreshProfile,
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: pageMocks.getSession },
    functions: { invoke: pageMocks.invoke },
  },
}));
vi.mock('@/lib/auth-flow', () => ({
  applyAuthCallbackSession: pageMocks.applyCallback,
  clearAuthCallbackUrl: pageMocks.clearUrl,
  getAuthCallbackParams: () => pageMocks.callbackParams,
  hasAuthCallbackParams: () => pageMocks.hasCallback,
  waitForAuthSession: pageMocks.waitForSession,
}));
vi.mock('@/components/FawzLogo', () => ({ default: () => <div>Fawz</div> }));
vi.mock('sonner', () => ({
  toast: { error: pageMocks.toastError, success: pageMocks.toastSuccess },
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/reset-password']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/home" element={<div>Athlete home</div>} />
        <Route path="/forgot-password" element={<div>Request a new reset email</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function submitPassword() {
  fireEvent.change(await screen.findByLabelText('New password'), { target: { value: 'Local-test-456' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Local-test-456' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
  });
}

function functionFailure(status: number, code: string) {
  const response = new Response(JSON.stringify({ code }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  return {
    data: null,
    error: { name: 'FunctionsHttpError', context: response },
    response,
  };
}

describe('ResetPasswordPage activation completion', () => {
  beforeEach(() => {
    pageMocks.trace.length = 0;
    pageMocks.getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: 'local-user' } } } });
    pageMocks.invoke.mockReset().mockImplementation(async () => {
      pageMocks.trace.push('complete');
      return { data: { success: true }, error: null };
    });
    pageMocks.refreshProfile.mockReset().mockImplementation(async () => {
      pageMocks.trace.push('profile');
    });
    pageMocks.completeAuthEntry.mockReset().mockReturnValue(true);
    pageMocks.cancelAuthEntry.mockReset();
    pageMocks.beginAuthEntry.mockReset().mockReturnValue({
      complete: pageMocks.completeAuthEntry,
      cancel: pageMocks.cancelAuthEntry,
    });
    pageMocks.toastError.mockReset();
    pageMocks.toastSuccess.mockReset();
    pageMocks.applyCallback.mockReset().mockResolvedValue({
      data: { session: { user: { id: 'local-user' } } },
      error: null,
    });
    pageMocks.clearUrl.mockReset();
    pageMocks.waitForSession.mockReset().mockResolvedValue({ user: { id: 'local-user' } });
    pageMocks.callbackParams = {};
    pageMocks.hasCallback = false;
  });

  it('does not exchange a legacy callback on mount and exchanges it once only after Continue', async () => {
    pageMocks.hasCallback = true;
    pageMocks.callbackParams = { type: 'recovery' };

    renderPage();

    const continueButton = await screen.findByRole('button', { name: 'Continue' });
    expect(pageMocks.applyCallback).not.toHaveBeenCalled();
    expect(pageMocks.clearUrl).not.toHaveBeenCalled();
    expect(pageMocks.getSession).not.toHaveBeenCalled();

    fireEvent.click(continueButton);

    expect(await screen.findByLabelText('New password')).toBeInTheDocument();
    expect(pageMocks.applyCallback).toHaveBeenCalledTimes(1);
    expect(pageMocks.clearUrl).toHaveBeenCalledTimes(1);
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.completeAuthEntry).toHaveBeenCalledWith({ user: { id: 'local-user' } });
    expect(pageMocks.cancelAuthEntry).not.toHaveBeenCalled();
  });

  it('fails closed with a generic recovery route when session lookup rejects', async () => {
    pageMocks.getSession.mockRejectedValue(new Error('LOCAL_PROVIDER_DETAIL'));

    renderPage();

    const heading = await screen.findByRole('heading', { name: 'Reset link unavailable' });
    expect(heading).toHaveFocus();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a new reset email' })).toBeInTheDocument();
    expect(pageMocks.toastError).not.toHaveBeenCalled();
  });

  it('cancels auth entry when the callback client rejects and stays generic', async () => {
    pageMocks.hasCallback = true;
    pageMocks.callbackParams = { type: 'recovery' };
    pageMocks.getSession.mockResolvedValue({ data: { session: null } });
    pageMocks.applyCallback.mockRejectedValue(new Error('NETWORK_INTERNAL_DETAIL'));

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(pageMocks.toastError).toHaveBeenCalled());
    expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.clearUrl).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(pageMocks.toastError.mock.calls)).not.toContain('NETWORK_INTERNAL_DETAIL');
    expect(screen.getByText('Request a new reset email')).toBeInTheDocument();
  });

  it('cancels auth entry when callback exchange returns no session', async () => {
    pageMocks.hasCallback = true;
    pageMocks.callbackParams = { type: 'recovery' };
    pageMocks.getSession.mockResolvedValue({ data: { session: null } });
    pageMocks.applyCallback.mockResolvedValue({ data: { session: null }, error: null });

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(pageMocks.toastError).toHaveBeenCalled());
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.clearUrl).toHaveBeenCalledWith('/reset-password');
  });

  it('cancels and scrubs an in-flight auth entry on unmount', async () => {
    let resolveCallback!: (value: unknown) => void;
    pageMocks.hasCallback = true;
    pageMocks.callbackParams = { type: 'recovery' };
    pageMocks.getSession.mockResolvedValue({ data: { session: null } });
    pageMocks.applyCallback.mockReturnValue(new Promise((resolve) => {
      resolveCallback = resolve;
    }));

    const view = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1));
    expect(pageMocks.clearUrl).toHaveBeenCalledWith('/reset-password');
    view.unmount();

    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveCallback({ data: { session: { user: { id: 'local-user' } } }, error: null });
    });
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
    expect(pageMocks.completeAuthEntry).not.toHaveBeenCalled();
    expect(pageMocks.toastError).not.toHaveBeenCalled();
    expect(pageMocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('runs the idempotent activation finalizer for an ordinary active-account reset', async () => {
    renderPage();
    await submitPassword();

    expect(await screen.findByText('Athlete home')).toBeVisible();
    expect(pageMocks.trace).toEqual(['complete', 'profile']);
    expect(pageMocks.invoke).toHaveBeenCalledWith('complete-password-change', {
      body: {
        password: 'Local-test-456',
        completionId: expect.any(String),
      },
    });
  });

  it('retains the password while retrying after profile refresh fails', async () => {
    pageMocks.refreshProfile
      .mockImplementationOnce(async () => {
        pageMocks.trace.push('profile');
        throw new Error('local profile refresh failure');
      })
      .mockImplementationOnce(async () => {
        pageMocks.trace.push('profile');
      });

    renderPage();
    await submitPassword();

    const retry = await screen.findByRole('button', { name: 'Retry completion' });
    await act(async () => {
      fireEvent.click(retry);
    });

    expect(await screen.findByText('Athlete home')).toBeVisible();
    expect(pageMocks.invoke).toHaveBeenCalledTimes(2);
    expect(pageMocks.invoke).toHaveBeenNthCalledWith(1, 'complete-password-change', {
      body: {
        password: 'Local-test-456',
        completionId: expect.any(String),
      },
    });
    expect(pageMocks.invoke).toHaveBeenNthCalledWith(2, 'complete-password-change', {
      body: {
        password: 'Local-test-456',
        completionId: expect.any(String),
      },
    });
    expect(pageMocks.invoke.mock.calls[1][1].body.completionId).toBe(
      pageMocks.invoke.mock.calls[0][1].body.completionId,
    );
    expect(pageMocks.trace).toEqual(['complete', 'profile', 'complete', 'profile']);
    expect(JSON.stringify(pageMocks.toastError.mock.calls)).not.toContain('local profile refresh failure');
  });

  it('returns a weak password to the editable form', async () => {
    pageMocks.invoke.mockResolvedValue(functionFailure(422, 'invalid_password'));

    renderPage();
    await submitPassword();

    expect(await screen.findByLabelText('New password')).toHaveValue('Local-test-456');
    expect(screen.queryByRole('button', { name: 'Retry completion' })).not.toBeInTheDocument();
    expect(pageMocks.toastError).toHaveBeenCalledWith(
      'Choose a stronger password and try again.',
    );
  });

  it('explains reissue-required failures and starts a fresh operation after editing', async () => {
    pageMocks.invoke
      .mockResolvedValueOnce(functionFailure(409, 'reissue_required'))
      .mockResolvedValueOnce({ data: { success: true }, error: null });

    renderPage();
    await submitPassword();

    const passwordInput = await screen.findByLabelText('New password');
    expect(screen.queryByRole('button', { name: 'Retry completion' })).not.toBeInTheDocument();
    expect(pageMocks.toastError).toHaveBeenCalledWith(
      'This temporary password can no longer be completed. Ask the tournament administrator to issue a new one.',
    );
    const firstCompletionId = pageMocks.invoke.mock.calls[0][1].body.completionId;

    fireEvent.change(passwordInput, { target: { value: 'Different-test-654' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Different-test-654' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    });

    expect(await screen.findByText('Athlete home')).toBeVisible();
    expect(pageMocks.invoke.mock.calls[1][1].body.password).toBe('Different-test-654');
    expect(pageMocks.invoke.mock.calls[1][1].body.completionId).not.toBe(firstCompletionId);
  });

  it('keeps trusted completion details out of an uncertain password-update error', async () => {
    pageMocks.invoke.mockResolvedValue({ data: null, error: { message: 'PROVIDER_INTERNAL_DETAIL' } });

    renderPage();
    await submitPassword();

    await waitFor(() => expect(pageMocks.toastError).toHaveBeenCalled());
    expect(JSON.stringify(pageMocks.toastError.mock.calls)).not.toContain('PROVIDER_INTERNAL_DETAIL');
    expect(pageMocks.refreshProfile).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Retry completion' })).toBeInTheDocument();
    expect(screen.queryByText('Athlete home')).not.toBeInTheDocument();
  });
});
