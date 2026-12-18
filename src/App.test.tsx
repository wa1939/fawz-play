import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from './App';

const routeState = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  refreshProfile: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ ...routeState.auth, refreshProfile: routeState.refreshProfile }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  LanguageProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useLanguage: () => ({ t: (_ar: string, en: string) => en, dir: 'ltr' }),
}));

function renderProtected() {
  return render(
    <MemoryRouter initialEntries={['/home']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/home" element={<ProtectedRoute><div>Protected home</div></ProtectedRoute>} />
        <Route path="/onboarding" element={<div>Onboarding</div>} />
        <Route path="/set-password" element={<div>Set password</div>} />
        <Route path="/login" element={<div>Login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute profile readiness', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
    });
    routeState.refreshProfile.mockReset().mockResolvedValue(undefined);
    routeState.auth = {
      session: { user: { id: 'local-user' } },
      user: { id: 'local-user' },
      profile: null,
      loading: false,
      profileLoading: true,
      profileError: null,
    };
  });

  it('waits for the profile, then shows one-time onboarding to an imported athlete', () => {
    const view = renderProtected();
    expect(screen.getByRole('status')).toHaveTextContent('Loading page…');
    expect(screen.queryByText('Onboarding')).not.toBeInTheDocument();

    routeState.auth = {
      ...routeState.auth,
      profile: { full_name_en: 'Returning Athlete', must_change_password: false },
      profileLoading: false,
    };
    view.rerender(
      <MemoryRouter initialEntries={['/home']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/home" element={<ProtectedRoute><div>Protected home</div></ProtectedRoute>} />
          <Route path="/onboarding" element={<div>Onboarding</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Onboarding')).toBeVisible();
  });

  it('lets an athlete with a completed onboarding marker reach the app', () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => key === 'fawz_onboarded_local-user' ? '1' : null,
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
    });
    routeState.auth = {
      ...routeState.auth,
      profile: { full_name_en: 'Returning Athlete', must_change_password: false },
      profileLoading: false,
    };

    renderProtected();

    expect(screen.getByText('Protected home')).toBeVisible();
  });

  it('shows a retryable profile error instead of onboarding', () => {
    routeState.auth = {
      ...routeState.auth,
      profileLoading: false,
      profileError: new Error('sanitized'),
    };
    renderProtected();

    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t load your profile.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(routeState.refreshProfile).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Onboarding')).not.toBeInTheDocument();
  });
});
