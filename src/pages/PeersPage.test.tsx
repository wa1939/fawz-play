import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PeersPage from './PeersPage';

const fetchNextPage = vi.fn().mockResolvedValue(undefined);
const refetch = vi.fn().mockResolvedValue(undefined);
const useInfiniteQueryMock = vi.fn();
const useQueryMock = vi.fn();
let intersect: ((entries: Array<{ isIntersecting: boolean }>) => void) | undefined;
let infiniteResult: Record<string, unknown>;

const peerRows = [
  {
    directory_id: '32000000-0000-4000-8000-000000000001',
    activated_user_id: '32000000-0000-4000-8000-000000000011',
    full_name_en: 'Duplicate Display',
    full_name_ar: null,
    avatar_url: null,
    pending: false,
    cursor_sort_key: 'duplicate display',
  },
  {
    directory_id: '32000000-0000-4000-8000-000000000002',
    activated_user_id: null,
    full_name_en: 'Duplicate Display',
    full_name_ar: null,
    avatar_url: null,
    pending: true,
    cursor_sort_key: 'duplicate display',
  },
];

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (_ar: string, en: string) => en, dir: 'ltr' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: '32000000-0000-4000-8000-000000000099' } }),
}));
vi.mock('@/components/BottomNav', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn() },
}));
vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: (options: unknown) => {
    useInfiniteQueryMock(options);
    return infiniteResult;
  },
  useQuery: (options: unknown) => {
    useQueryMock(options);
    return { data: [] };
  },
}));

describe('PeersPage incremental directory', () => {
  beforeEach(() => {
    fetchNextPage.mockClear();
    refetch.mockClear();
    useInfiniteQueryMock.mockClear();
    useQueryMock.mockClear();
    infiniteResult = {
      data: { pages: [{ rows: peerRows, hasMore: true }], pageParams: [undefined] },
      fetchNextPage,
      hasNextPage: true,
      isFetchingNextPage: false,
      isLoading: false,
      isError: false,
      refetch,
    };
    intersect = undefined;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: typeof intersect) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    });
  });

  it('renders duplicate display names as distinct stable directory rows', () => {
    render(<PeersPage />);
    expect(useInfiniteQueryMock).toHaveBeenCalled();
    expect(screen.getAllByText('Duplicate Display')).toHaveLength(2);
    expect(screen.queryByText(/athlete_number|@example\.test|phone/i)).not.toBeInTheDocument();
  });

  it('prefetches the next server page near the sentinel', async () => {
    render(<PeersPage />);
    expect(intersect).toBeDefined();
    await act(async () => {
      intersect?.([{ isIntersecting: true }]);
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('renders and enriches only the fixed final page-sized window', () => {
    const rows = Array.from({ length: 65 }, (_, index) => ({
      directory_id: `32000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      activated_user_id: `32000000-0000-4000-8001-${String(index).padStart(12, '0')}`,
      full_name_en: `Person ${String(index).padStart(3, '0')}`,
      full_name_ar: null,
      avatar_url: null,
      pending: false,
      cursor_sort_key: `person ${String(index).padStart(3, '0')}`,
    }));
    infiniteResult = {
      ...infiniteResult,
      data: {
        pages: [
          { rows: rows.slice(0, 60), hasMore: true },
          { rows: rows.slice(60), hasMore: false },
        ],
        pageParams: [undefined, { sortKey: rows[59].cursor_sort_key, id: rows[59].directory_id }],
      },
      hasNextPage: false,
    };

    render(<PeersPage />);

    expect(screen.queryByText('Person 000')).not.toBeInTheDocument();
    expect(screen.queryByText('Person 004')).not.toBeInTheDocument();
    expect(screen.getByText('Person 005')).toBeInTheDocument();
    expect(screen.getByText('Person 064')).toBeInTheDocument();
    const participationOptions = useQueryMock.mock.calls.at(-1)?.[0] as {
      queryKey: [string, string[]];
    };
    expect(participationOptions.queryKey[1]).toHaveLength(60);
    expect(participationOptions.queryKey[1][0]).toBe(rows[5].activated_user_id);
    expect(participationOptions.queryKey[1].at(-1)).toBe(rows[64].activated_user_id);
  });

  it('resets the server cursor contract when search changes', async () => {
    render(<PeersPage />);
    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'new search' } });

    await waitFor(() => {
      const options = useInfiniteQueryMock.mock.calls.at(-1)?.[0] as {
        queryKey: unknown[];
        initialPageParam: unknown;
      };
      expect(options.queryKey).toEqual(['peer_directory_page', 'new search']);
      expect(options.initialPageParam).toBeUndefined();
    });
  });

  it('shows an error with an explicit retry action', () => {
    infiniteResult = {
      ...infiniteResult,
      data: undefined,
      hasNextPage: false,
      isError: true,
    };

    render(<PeersPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Could not load peers. Tap to retry.' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
