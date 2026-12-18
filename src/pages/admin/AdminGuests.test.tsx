import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdminGuests from './AdminGuests';

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
let intersect: ((entries: Array<{ isIntersecting: boolean }>) => void) | undefined;

const row = (index: number, overrides: Record<string, unknown> = {}) => ({
  id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  email: `synthetic-${index}@example.test`,
  full_name_en: `Person ${String(index).padStart(3, '0')}`,
  full_name_ar: null,
  gender: index % 2 === 0 ? 'male' : 'female',
  athlete_number: null,
  phone: null,
  activated_at: index % 3 === 0 ? '2026-01-01T00:00:00Z' : null,
  updated_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  cursor_activation_rank: index % 3 === 0 ? 0 : 1,
  cursor_sort_key: `person ${String(index).padStart(3, '0')}`,
  ...overrides,
});

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (_ar: string, en: string) => en }),
}));
vi.mock('@/components/AdminLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('react-router-dom', () => ({
  useSearchParams: () => {
    const [params, setParams] = React.useState(new URLSearchParams());
    return [params, (next: Record<string, string>) => setParams(new URLSearchParams(next))];
  },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (name: string, args: unknown) => name === 'admin_roster_counts' ? Promise.resolve({ data: { male: 1500, female: 1500, missing: 5 }, error: null }) : rpcMock(name, args),
    functions: { invoke: vi.fn() },
  },
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminGuests />
    </QueryClientProvider>,
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('AdminGuests incremental directory', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    intersect = undefined;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: typeof intersect) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    });
  });

  it('shows an explicit loading state while page one is pending', async () => {
    rpcMock.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(await screen.findByText('Loading players...')).toBeInTheDocument();
  });

  it('shows a retryable error state and recovers page one', async () => {
    rpcMock
      .mockResolvedValueOnce({ data: null, error: { message: 'synthetic failure' } })
      .mockResolvedValueOnce({ data: [row(0)], error: null });
    renderPage();

    const retry = await screen.findByRole('button', { name: 'Could not load players. Tap to retry.' });
    fireEvent.click(retry);
    expect(await screen.findByText('Person 000')).toBeInTheDocument();
    expect(rpcMock).toHaveBeenCalledTimes(2);
  });

  it('renders an exactly full first page before delayed page two resolves', async () => {
    const pageTwo = deferred<{ data: ReturnType<typeof row>[]; error: null }>();
    rpcMock
      .mockResolvedValueOnce({
        data: Array.from({ length: 61 }, (_, index) => row(index)),
        error: null,
      })
      .mockReturnValueOnce(pageTwo.promise);
    renderPage();

    expect(await screen.findByText('Person 000')).toBeInTheDocument();
    expect(screen.getByText('Person 059')).toBeInTheDocument();
    expect(screen.queryByText('Person 060')).not.toBeInTheDocument();
    await waitFor(() => expect(intersect).toBeDefined());

    await act(async () => {
      intersect?.([{ isIntersecting: true }]);
    });
    expect(screen.getByText('Person 000')).toBeInTheDocument();
    expect(screen.queryByText('Person 060')).not.toBeInTheDocument();

    await act(async () => {
      pageTwo.resolve({ data: [row(60)], error: null });
    });
    expect(await screen.findByText('Person 060')).toBeInTheDocument();
    expect(rpcMock).toHaveBeenCalledTimes(2);
  });

  it('resets the server cursor when a division filter changes', async () => {
    rpcMock.mockImplementation((_name, args: { p_gender: string; p_after_id: string | null }) => ({
      data: args.p_gender === 'female'
        ? [row(1)]
        : [row(0), row(1), row(2, { gender: null })],
      error: null,
    }));
    renderPage();
    expect(await screen.findByText('Person 000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Women · 1500' }));
    await waitFor(() => expect(rpcMock).toHaveBeenLastCalledWith(
      'admin_list_roster_page',
      expect.objectContaining({ p_gender: 'female', p_after_id: null }),
    ));
    expect(await screen.findByText('Person 001')).toBeInTheDocument();
    expect(screen.queryByText('Person 000')).not.toBeInTheDocument();
  });

  it('requires a division before an invitation can be sent', async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });
    renderPage();
    await screen.findByText('No players found');
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }));
    const send = screen.getByRole('button', { name: 'Send Invitation' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'new@example.test' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Tournament division' }), { target: { value: 'female' } });
    expect(send).toBeEnabled();
  });
});
