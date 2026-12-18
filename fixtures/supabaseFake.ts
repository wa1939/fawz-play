/**
 * Test-only stand-in for the Supabase client. It is aliased into the app ONLY by
 * vite.fixtures.config.ts (`npm run fixtures:dev`) so the real routes can render
 * against synthetic data. The production build never imports this module.
 *
 * It implements just the PostgREST-builder surface the app uses (eq / neq / in / is /
 * gte / lte / order / limit / range / single / maybeSingle, thenable), plus
 * rpc(), channel(), functions.invoke() and a minimal auth stub.
 */
import { ATTENDANCE_ROWS, CAPABILITY_ROWS, IDS, PERSONAS, ROSTER_ROWS, STANDING_ROWS, TABLES, type Persona } from './data';

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

const personaFromPath = (): Persona => {
  const params = new URLSearchParams(window.location.search);
  const value = params.get('as');
  return value === 'admin' || value === 'captain' ? value : 'player';
};

export const currentPersona: Persona = personaFromPath();

const compare = (left: unknown, right: unknown) => {
  if (left === right) return 0;
  if (left === null || left === undefined) return -1;
  if (right === null || right === undefined) return 1;
  return left < right ? -1 : 1;
};

class Query {
  private filters: Filter[] = [];
  private orders: Array<[string, boolean]> = [];
  private limitTo: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private mode: 'many' | 'single' | 'maybeSingle' = 'many';
  private head = false;
  private countMode: string | undefined;

  constructor(
    private readonly table: string,
    private readonly operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete',
    private readonly payload?: unknown,
  ) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    if (options?.head) this.head = true;
    this.countMode = options?.count;
    return this;
  }
  eq(column: string, value: unknown) { this.filters.push((row) => row[column] === value); return this; }
  neq(column: string, value: unknown) { this.filters.push((row) => row[column] !== value); return this; }
  in(column: string, values: unknown[]) { this.filters.push((row) => values.includes(row[column])); return this; }
  is(column: string, value: unknown) {
    this.filters.push((row) => (value === null ? row[column] === null || row[column] === undefined : row[column] === value));
    return this;
  }
  gte(column: string, value: unknown) { this.filters.push((row) => compare(row[column], value) >= 0); return this; }
  lte(column: string, value: unknown) { this.filters.push((row) => compare(row[column], value) <= 0); return this; }
  gt(column: string, value: unknown) { this.filters.push((row) => compare(row[column], value) > 0); return this; }
  lt(column: string, value: unknown) { this.filters.push((row) => compare(row[column], value) < 0); return this; }
  // `AdminDashboard` includes open registration windows with or without a deadline.
  or(expression: string) {
    const prefix = 'registration_deadline.is.null,registration_deadline.gt.';
    if (!expression.startsWith(prefix)) throw new Error('Unsupported fixture filter');
    const cutoff = expression.slice(prefix.length);
    this.filters.push((row) => row.registration_deadline == null || String(row.registration_deadline) > cutoff);
    return this;
  }
  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push([column, options?.ascending ?? true]);
    return this;
  }
  limit(count: number) { this.limitTo = count; return this; }
  range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybeSingle'; return this; }

  private rows(): Row[] {
    const source = this.operation === 'insert' || this.operation === 'upsert'
      ? (Array.isArray(this.payload) ? (this.payload as Row[]) : this.payload ? [this.payload as Row] : [])
      : (TABLES[this.table] ?? []);
    const rows = source.filter((row) => this.filters.every((filter) => filter(row)));
    const sorted = [...rows];
    for (const [column, ascending] of [...this.orders].reverse()) {
      sorted.sort((left, right) => compare(left[column], right[column]) * (ascending ? 1 : -1));
    }
    let windowed = sorted;
    if (this.rangeFrom !== null && this.rangeTo !== null) windowed = sorted.slice(this.rangeFrom, this.rangeTo + 1);
    else if (this.limitTo !== null) windowed = sorted.slice(0, this.limitTo);
    return windowed;
  }

  private execute() {
    const rows = this.rows();
    const count = this.countMode || this.head ? rows.length : null;
    if (this.head) return { data: null, error: null, count };
    if (this.mode === 'single') {
      if (rows.length !== 1) return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, count };
      return { data: rows[0], error: null, count };
    }
    if (this.mode === 'maybeSingle') return { data: rows[0] ?? null, error: null, count };
    if (this.operation !== 'select') return { data: rows, error: null, count };
    return { data: rows, error: null, count };
  }

  then<TResult1 = unknown, TResult2 = never>(
    resolve?: ((value: ReturnType<Query['execute']>) => TResult1 | PromiseLike<TResult1>) | null,
    reject?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(resolve, reject);
  }
}

const attendanceWorkspace = (args: Record<string, unknown>) => {
  const isAdmin = currentPersona === 'admin';
  const matchId = String(args.p_match_id ?? '');
  const rows = isAdmin && matchId === IDS.finalMatch ? ATTENDANCE_ROWS : [];
  return {
    capabilities: {
      can_issue_token: !isAdmin,
      can_scan: isAdmin,
      scan_scope: isAdmin ? 'admin' : 'own_team',
      can_view_identified_rows: isAdmin,
    },
    total_count: isAdmin && matchId === IDS.finalMatch ? rows.length : 0,
    own_attendance: null,
    rows,
  };
};

const registrationState = () => {
  const persona = PERSONAS[currentPersona];
  const isCaptain = currentPersona === 'captain';
  return {
    registered: currentPersona !== 'admin',
    participant_id: currentPersona === 'admin' ? null : `00000000-0000-4000-8000-00000000099${currentPersona === 'captain' ? '1' : '2'}`,
    mode: currentPersona === 'admin' ? null : 'team',
    team_id: currentPersona === 'admin' ? null : '00000000-0000-4000-8000-000000000001',
    managed_team_id: isCaptain ? '00000000-0000-4000-8000-000000000001' : null,
    gender_division: 'male',
    registration_policy: 'team_only',
    eligible: true,
    allowed_actions: isCaptain ? ['manage_roster'] : [],
    blocking_codes: [],
    primary_blocking_code: null,
  };
};

// The same fictional players supply the roster, directory and dashboard counts.
function directoryRows(args: Record<string, unknown>) {
  const seen = new Set<unknown>();
  const search = String(args.p_search ?? '').toLowerCase();
  return TABLES.profiles_public.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  }).map((p, i) => ({ ...p, id: p.id, full_name_ar: p.full_name_ar, full_name_en: p.full_name_en,
    gender: 'male', email: `player${i + 1}@example.test`, phone: null,
    athlete_number: String(1000 + i), activated_at: i === 2 ? null : '2026-11-01T10:00:00Z',
    created_at: '2026-10-20T12:00:00Z', updated_at: null, cursor_sort_key: String(p.full_name_en),
    cursor_activation_rank: i === 2 ? 1 : 0,
  })).filter((p) => [p.full_name_ar, p.full_name_en, p.email, p.athlete_number].join(' ').toLowerCase().includes(search)
      && (!args.p_gender || args.p_gender === 'all' || p.gender === args.p_gender)
      && (!args.p_activation || args.p_activation === 'all' || (p.activated_at ? 'activated' : 'pending') === args.p_activation));
}

const rpcResults: Record<string, (args: Record<string, unknown>) => unknown> = {
  get_tournament_standings: (args) => (String(args.p_tournament_id) === IDS.football ? STANDING_ROWS : []),
  get_registration_state: registrationState,
  get_match_attendance_workspace: attendanceWorkspace,
  has_role: () => PERSONAS[currentPersona].isAdmin,
  get_admin_sport_tournament_capabilities: () => CAPABILITY_ROWS,
  get_tournament_roster: () => ROSTER_ROWS,
  get_free_agent_marketplace: () => [],
  get_my_profile: () => null,
  peer_list_directory_page: (args) => directoryRows(args).map((row) => ({
    directory_id: row.id, activated_user_id: row.activated_at ? row.id : null,
    full_name_ar: row.full_name_ar, full_name_en: row.full_name_en, avatar_url: null,
    pending: !row.activated_at, cursor_sort_key: row.cursor_sort_key,
  })),
  admin_list_roster_page: (args) => PERSONAS[currentPersona].isAdmin ? directoryRows(args) : [],
  admin_roster_counts: (args) => {
    if (!PERSONAS[currentPersona].isAdmin) return null;
    const rows = directoryRows(args);
    return { total: rows.length, activated: rows.filter((r) => r.activated_at).length,
      male: rows.filter((r) => r.gender === 'male').length,
      female: rows.filter((r) => r.gender === 'female').length, missing: 0 };
  },
};

const nowIso = () => new Date().toISOString();

export const supabase = {
  from(table: string) {
    return {
      select(columns?: string, options?: { count?: string; head?: boolean }) {
        return new Query(table, 'select').select(columns, options);
      },
      insert(payload: unknown) { return new Query(table, 'insert', payload); },
      update(payload: unknown) { return new Query(table, 'update', payload); },
      upsert(payload: unknown) { return new Query(table, 'upsert', payload); },
      delete() { return new Query(table, 'delete'); },
    };
  },
  async rpc(name: string, args: Record<string, unknown> = {}) {
    const handler = rpcResults[name];
    return { data: handler ? handler(args) : null, error: null };
  },
  channel() {
    const channel = {
      on() { return channel; },
      subscribe() { return channel; },
      unsubscribe() { return channel; },
    };
    return channel;
  },
  removeChannel() { return Promise.resolve({ data: null, error: null }); },
  getChannels() { return []; },
  functions: {
    async invoke(name: string) {
      if (name === 'issue-qr-token') {
        return {
          data: { schema_version: 1, token: `fixture-token-${currentPersona}-`.padEnd(40, 'x'), expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  },
  auth: {
    async getSession() { return { data: { session: null }, error: null }; },
    async getUser() { return { data: { user: null }, error: null }; },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } }, error: null }; },
    async signOut() { return { error: null }; },
    async refreshSession() { return { data: { session: null, user: null }, error: null }; },
    async exchangeCodeForSession() { return { data: { session: null, user: null }, error: null }; },
    async signInWithOAuth() { return { data: {}, error: null }; },
    async signInWithSSO() { return { data: {}, error: null }; },
  },
};

export const fixtureNowIso = nowIso;
