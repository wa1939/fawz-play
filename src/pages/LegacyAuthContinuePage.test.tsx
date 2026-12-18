import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LegacyAuthContinuePage from './LegacyAuthContinuePage';

const pageMocks = vi.hoisted(() => ({
  applyCallback: vi.fn(),
  clearUrl: vi.fn(),
  beginAuthEntry: vi.fn(),
  completeAuthEntry: vi.fn(),
  cancelAuthEntry: vi.fn(),
  trace: [] as string[],
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (_ar: string, en: string) => en, dir: 'ltr' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ beginAuthEntry: pageMocks.beginAuthEntry }),
}));
vi.mock('@/lib/auth-flow', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/auth-flow')>();
  return {
    ...original,
    applyAuthCallbackSession: pageMocks.applyCallback,
    clearAuthCallbackUrl: pageMocks.clearUrl,
  };
});

const runtimeCredential = () => crypto.randomUUID();
const returnedSession = { user: { id: 'local-user' } };

function renderPage(type: string, credential = runtimeCredential()) {
  return render(
    <MemoryRouter
      initialEntries={[`/auth/continue?type=${type}&token_hash=${credential}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/auth/continue" element={<LegacyAuthContinuePage />} />
        <Route path="/set-password" element={<div>Set password destination</div>} />
        <Route path="/reset-password" element={<div>Reset password destination</div>} />
        <Route path="/home" element={<div>Authenticated destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LegacyAuthContinuePage', () => {
  beforeEach(() => {
    pageMocks.trace.length = 0;
    pageMocks.completeAuthEntry.mockReset().mockImplementation(() => {
      pageMocks.trace.push('complete');
      return true;
    });
    pageMocks.cancelAuthEntry.mockReset();
    pageMocks.beginAuthEntry.mockReset().mockReturnValue({
      complete: pageMocks.completeAuthEntry,
      cancel: pageMocks.cancelAuthEntry,
    });
    pageMocks.clearUrl.mockReset().mockImplementation(() => {
      pageMocks.trace.push('scrub');
    });
    pageMocks.applyCallback.mockReset().mockImplementation(async () => {
      pageMocks.trace.push('exchange');
      return { data: { session: returnedSession }, error: null };
    });
  });

  it.each([
    ['signup', 'Set password destination'],
    ['invite', 'Set password destination'],
    ['recovery', 'Reset password destination'],
    ['magiclink', 'Authenticated destination'],
  ] as const)('waits for explicit %s Continue and routes the returned session', async (type, destination) => {
    renderPage(type);

    const continueButton = screen.getByRole('button', { name: 'Continue' });
    expect(pageMocks.applyCallback).not.toHaveBeenCalled();
    expect(pageMocks.clearUrl).not.toHaveBeenCalled();

    fireEvent.click(continueButton);

    expect(await screen.findByText(destination)).toBeInTheDocument();
    expect(pageMocks.applyCallback).toHaveBeenCalledTimes(1);
    expect(pageMocks.trace.slice(0, 3)).toEqual(['scrub', 'exchange', 'complete']);
    expect(pageMocks.completeAuthEntry).toHaveBeenCalledWith(returnedSession);
    expect(pageMocks.cancelAuthEntry).not.toHaveBeenCalled();
  });

  it('prevents duplicate Continue and scrubs before the request settles', async () => {
    let resolveRequest!: (value: unknown) => void;
    pageMocks.applyCallback.mockImplementation(() => {
      pageMocks.trace.push('exchange');
      return new Promise((resolve) => {
        resolveRequest = resolve;
      });
    });
    renderPage('invite');

    const button = screen.getByRole('button', { name: 'Continue' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(pageMocks.clearUrl).toHaveBeenCalledTimes(1);
    expect(pageMocks.applyCallback).toHaveBeenCalledTimes(1);
    expect(pageMocks.trace.slice(0, 2)).toEqual(['scrub', 'exchange']);
    resolveRequest({ data: { session: returnedSession }, error: null });
    expect(await screen.findByText('Set password destination')).toBeInTheDocument();
  });

  it.each([
    { data: { session: null }, error: null },
    { data: { session: null }, error: { message: 'PROVIDER_INTERNAL_DETAIL' } },
  ])('cancels and renders a generic alert when no session can be accepted', async (result) => {
    pageMocks.applyCallback.mockResolvedValue(result);
    renderPage('recovery');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t continue');
    expect(alert).not.toHaveTextContent('PROVIDER_INTERNAL_DETAIL');
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);
  });

  it('cancels on rejection and ignores a late result after unmount', async () => {
    let resolveRequest!: (value: unknown) => void;
    pageMocks.applyCallback.mockReturnValue(new Promise((resolve) => {
      resolveRequest = resolve;
    }));
    const view = renderPage('magiclink');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(pageMocks.beginAuthEntry).toHaveBeenCalledTimes(1));

    view.unmount();
    expect(pageMocks.cancelAuthEntry).toHaveBeenCalledTimes(1);

    resolveRequest({ data: { session: returnedSession }, error: null });
    await Promise.resolve();
    expect(pageMocks.completeAuthEntry).not.toHaveBeenCalled();
  });

  it('rejects missing or unsupported callback state without starting an entry', () => {
    renderPage('other');

    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t continue');
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    expect(pageMocks.beginAuthEntry).not.toHaveBeenCalled();
  });
});
