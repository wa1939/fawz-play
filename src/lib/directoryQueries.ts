import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/integrations/supabase/types';

export const DIRECTORY_PAGE_SIZE = 60;

export type DirectoryCursor = {
  sortKey: string;
  id: string;
  activationRank?: number;
};

export type AdminDirectoryRow = {
  id: string;
  email: string;
  full_name_ar: string | null;
  full_name_en: string | null;
  gender: 'male' | 'female' | null;
  athlete_number: string | null;
  phone: string | null;
  activated_at: string | null;
  updated_at: string | null;
  created_at: string | null;
  cursor_sort_key: string;
  cursor_activation_rank: number;
};

export type PeerDirectoryRow = {
  directory_id: string;
  activated_user_id: string | null;
  full_name_ar: string | null;
  full_name_en: string | null;
  avatar_url: string | null;
  pending: boolean;
  cursor_sort_key: string;
};

export type DirectoryPage<Row> = {
  rows: Row[];
  hasMore: boolean;
};

type DirectoryRpcClient = Pick<SupabaseClient<Database>, 'rpc'>;

function errorMessage(error: { message?: string }): Error {
  return new Error(error.message || 'Directory request failed');
}

export function flattenDirectoryPages<Row>(
  pages: Array<DirectoryPage<Row>> | undefined,
): Row[] {
  return pages?.flatMap((page) => page.rows) ?? [];
}

export function nextDirectoryCursor(
  page: DirectoryPage<{ cursor_sort_key: string; directory_id?: string; id?: string; cursor_activation_rank?: number }>,
): DirectoryCursor | undefined {
  if (!page.hasMore || page.rows.length === 0) return undefined;
  const last = page.rows[page.rows.length - 1];
  return {
    sortKey: last.cursor_sort_key,
    id: last.directory_id ?? last.id ?? '',
    ...(last.cursor_activation_rank === undefined ? {} : { activationRank: last.cursor_activation_rank }),
  };
}

export async function fetchAdminDirectoryPage(
  client: DirectoryRpcClient,
  input: {
    search: string;
    activation: 'all' | 'activated' | 'pending';
    gender: 'all' | 'male' | 'female' | 'missing';
    cursor?: DirectoryCursor;
  },
): Promise<DirectoryPage<AdminDirectoryRow>> {
  const { data, error } = await client.rpc('admin_list_roster_page', {
    p_search: input.search.trim(),
    p_activation: input.activation,
    p_gender: input.gender,
    p_limit: DIRECTORY_PAGE_SIZE,
    p_after_activation_rank: input.cursor?.activationRank ?? null,
    p_after_sort_key: input.cursor?.sortKey ?? null,
    p_after_id: input.cursor?.id ?? null,
  });
  if (error) throw errorMessage(error);
  const raw = (data ?? []).map((row): AdminDirectoryRow => ({
    ...row,
    gender: row.gender === 'male' || row.gender === 'female' ? row.gender : null,
  }));
  return {
    rows: raw.slice(0, DIRECTORY_PAGE_SIZE),
    hasMore: raw.length > DIRECTORY_PAGE_SIZE,
  };
}

export async function fetchPeerDirectoryPage(
  client: DirectoryRpcClient,
  input: { search: string; cursor?: DirectoryCursor },
): Promise<DirectoryPage<PeerDirectoryRow>> {
  const { data, error } = await client.rpc('peer_list_directory_page', {
    p_search: input.search.trim(),
    p_limit: DIRECTORY_PAGE_SIZE,
    p_after_sort_key: input.cursor?.sortKey ?? null,
    p_after_id: input.cursor?.id ?? null,
  });
  if (error) throw errorMessage(error);
  const raw = data ?? [];
  const rows = raw.slice(0, DIRECTORY_PAGE_SIZE).map((value) => {
    const row = value as Record<string, unknown>;
    return {
      directory_id: String(row.directory_id),
      activated_user_id: row.activated_user_id ? String(row.activated_user_id) : null,
      full_name_en: typeof row.full_name_en === 'string' ? row.full_name_en : null,
      full_name_ar: typeof row.full_name_ar === 'string' ? row.full_name_ar : null,
      avatar_url: typeof row.avatar_url === 'string' ? row.avatar_url : null,
      pending: row.pending === true,
      cursor_sort_key: String(row.cursor_sort_key),
    };
  });
  return { rows, hasMore: raw.length > DIRECTORY_PAGE_SIZE };
}

export function collectActivatedUserIds(
  rows: Array<{ activated_user_id: string | null }>,
  pageSize: number = DIRECTORY_PAGE_SIZE,
): string[] {
  return [...new Set(
    rows.slice(-pageSize)
      .map((row) => row.activated_user_id)
      .filter((id): id is string => Boolean(id)),
  )];
}

type ParticipationClient = Pick<SupabaseClient<Database>, 'from'>;

export async function fetchVisibleParticipations(
  client: ParticipationClient,
  activatedUserIds: string[],
): Promise<unknown[]> {
  const uniqueIds = [...new Set(activatedUserIds)];
  if (uniqueIds.length === 0) return [];
  if (uniqueIds.length > DIRECTORY_PAGE_SIZE) {
    throw new Error(`Participation lookup accepts at most ${DIRECTORY_PAGE_SIZE} user IDs`);
  }
  const { data, error } = await client
    .from('tournament_participants')
    .select('user_id, tournament:tournaments(id, name_ar, name_en, sport:sports(key, name_ar, name_en))')
    .in('user_id', uniqueIds);
  if (error) throw errorMessage(error);
  return data ?? [];
}
