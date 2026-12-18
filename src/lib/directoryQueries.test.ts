import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/integrations/supabase/types';
import {
  collectActivatedUserIds,
  fetchAdminDirectoryPage,
  fetchVisibleParticipations,
  fetchPeerDirectoryPage,
  flattenDirectoryPages,
  nextDirectoryCursor,
} from './directoryQueries';

type RpcClient = Pick<SupabaseClient<Database>, 'rpc'>;
type ParticipationClient = Pick<SupabaseClient<Database>, 'from'>;

const syntheticRows = Array.from({ length: 3_075 }, (_, index) => ({
  directory_id: `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  cursor_sort_key: `person-${String(index).padStart(4, '0')}`,
}));

describe('directory query contracts', () => {
  it('flattens 3,055+ cursor pages without losing or duplicating stable IDs', () => {
    const pages = [];
    for (let offset = 0; offset < syntheticRows.length; offset += 60) {
      pages.push({ rows: syntheticRows.slice(offset, offset + 60), hasMore: offset + 60 < syntheticRows.length });
    }

    const flattened = flattenDirectoryPages<{ directory_id: string; cursor_sort_key: string }>(pages);
    expect(flattened).toHaveLength(3_075);
    expect(new Set(flattened.map((row) => row.directory_id)).size).toBe(3_075);
  });

  it('uses the final deterministic cursor only when another page exists', () => {
    const page = {
      rows: [{
        directory_id: '30000000-0000-4000-8000-000000000002',
        cursor_sort_key: 'same name',
        cursor_activation_rank: 1,
      }],
      hasMore: true,
    };

    expect(nextDirectoryCursor(page)).toEqual({
      sortKey: 'same name',
      id: '30000000-0000-4000-8000-000000000002',
      activationRank: 1,
    });
    expect(nextDirectoryCursor({ ...page, hasMore: false })).toBeUndefined();
  });

  it('passes admin search and filters to the bounded page RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    await fetchAdminDirectoryPage(
      { rpc } as unknown as RpcClient,
      {
        search: 'synthetic',
        activation: 'pending',
        gender: 'female',
        cursor: { sortKey: 'person', id: '30000000-0000-4000-8000-000000000002', activationRank: 1 },
      },
    );

    expect(rpc).toHaveBeenCalledWith('admin_list_roster_page', expect.objectContaining({
      p_search: 'synthetic',
      p_activation: 'pending',
      p_gender: 'female',
      p_limit: 60,
      p_after_sort_key: 'person',
      p_after_id: '30000000-0000-4000-8000-000000000002',
      p_after_activation_rank: 1,
    }));
  });

  it('maps peer pages to the public-safe contract only', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{
        directory_id: '30000000-0000-4000-8000-000000000003',
        activated_user_id: null,
        full_name_en: 'Synthetic Person',
        full_name_ar: null,
        avatar_url: null,
        pending: true,
        cursor_sort_key: 'synthetic person',
        email: 'must-not-escape@example.test',
        athlete_number: 'must-not-escape',
        phone: 'must-not-escape',
      }],
      error: null,
    });

    const page = await fetchPeerDirectoryPage({ rpc } as unknown as RpcClient, { search: '' });
    expect(page.rows[0]).toEqual({
      directory_id: '30000000-0000-4000-8000-000000000003',
      activated_user_id: null,
      full_name_en: 'Synthetic Person',
      full_name_ar: null,
      avatar_url: null,
      pending: true,
      cursor_sort_key: 'synthetic person',
    });
    expect(JSON.stringify(page.rows[0])).not.toMatch(/email|athlete_number|phone/);
  });

  it('collects only unique activated IDs from the fixed final page-sized window', () => {
    const rows = Array.from({ length: 65 }, (_, index) => ({
      activated_user_id: `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    }));
    const ids = collectActivatedUserIds(rows);
    expect(ids).toHaveLength(60);
    expect(ids[0]).toBe(rows[5].activated_user_id);
    expect(ids.at(-1)).toBe(rows[64].activated_user_id);
    expect(ids).not.toContain(rows[0].activated_user_id);
  });

  it('scopes participation lookup to the supplied visible activated IDs', async () => {
    const inFilter = vi.fn().mockResolvedValue({ data: [], error: null });
    const select = vi.fn().mockReturnValue({ in: inFilter });
    const from = vi.fn().mockReturnValue({ select });
    const ids = [
      '30000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000012',
    ];

    await fetchVisibleParticipations({ from } as unknown as ParticipationClient, ids);
    expect(from).toHaveBeenCalledWith('tournament_participants');
    expect(inFilter).toHaveBeenCalledWith('user_id', ids);

    from.mockClear();
    expect(await fetchVisibleParticipations({ from } as unknown as ParticipationClient, [])).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });

  it('rejects participation requests larger than one URL-safe directory page', async () => {
    const from = vi.fn();
    const ids = Array.from({ length: 61 }, (_, index) =>
      `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`);

    await expect(fetchVisibleParticipations({ from } as unknown as ParticipationClient, ids))
      .rejects.toThrow('at most 60');
    expect(from).not.toHaveBeenCalled();
  });
});
