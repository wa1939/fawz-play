/**
 * SYNTHETIC fixture data for docs screenshots and visual QA only.
 *
 * Every person, team, venue and result here is invented. Nothing in this file is
 * loaded by the production bundle (see vite.fixtures.config.ts); it is served by
 * `npm run fixtures:dev`, which mounts the real app routes over a fake Supabase
 * client so the UI can be rendered without a backend.
 *
 * Keep names neutral: no real clubs, companies, venues or people.
 */

export type Persona = 'player' | 'captain' | 'admin';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const IDS = {
  admin: id(102),
  captain: id(101),
  player: id(100),
  football: id(10),
  padel: id(11),
  volleyball: id(12),
  tableTennis: id(13),
  group: id(900),
  finalMatch: id(2000),
};

export const PERSONAS: Record<Persona, { id: string; nameAr: string; nameEn: string; isAdmin: boolean }> = {
  player: { id: IDS.player, nameAr: 'عمر أ.', nameEn: 'Omar A.', isAdmin: false },
  captain: { id: IDS.captain, nameAr: 'فهد أ.', nameEn: 'Fahad A.', isAdmin: false },
  admin: { id: IDS.admin, nameAr: 'تركي أ.', nameEn: 'Turki A.', isAdmin: true },
};

const SPORTS = {
  football: { id: id(1), key: 'football', name_ar: 'كرة القدم', name_en: 'Football' },
  padel: { id: id(2), key: 'padel', name_ar: 'بادل', name_en: 'Padel' },
  volleyball: { id: id(3), key: 'volleyball', name_ar: 'طائرة', name_en: 'Volleyball' },
  table_tennis: { id: id(4), key: 'table_tennis', name_ar: 'تنس الطاولة', name_en: 'Table Tennis' },
};

type SportKey = keyof typeof SPORTS;

interface Team { id: string; name: string; captainUserId: string }

const TEAM_NAMES = ['Falcons', 'Wolves', 'Hurricanes', 'Comets', 'Titans', 'Raptors', 'Phoenix', 'Dragons'];
export const TEAMS: Team[] = TEAM_NAMES.map((name, index) => ({
  id: id(index + 1),
  name,
  captainUserId: id(201 + index),
}));

const teamById = (teamId: string) => TEAMS.find((team) => team.id === teamId);

const TOURNAMENTS = [
  {
    id: IDS.football,
    name_ar: 'كأس الخريف لكرة القدم',
    name_en: 'Autumn Football Cup',
    status: 'in_progress',
    rules_code: 'football_balanced_league_playoffs',
    rules_version: 1,
    version: 3,
    sport: SPORTS.football,
    registration_open: false,
    registration_deadline: '2026-11-30T20:00:00Z',
    roster_locked: true,
    default_venue: 'Greenfield Arena — Court 1',
    default_venue_address: null,
    default_venue_lat: null,
    default_venue_lng: null,
    starts_on: '2026-11-10',
    ends_on: '2026-12-20',
    description_ar: 'ثمانية فرق: ثلاث مباريات لكل فريق في المجموعة، ثم ربع نهائي ونصف نهائي ونهائي.',
    description_en: 'An eight-team cup: three group matches per team, then quarterfinals, semifinals and a final.',
    rules_ar: 'ثلاث مباريات لكل فريق في المجموعة، ثم إقصائيات.',
    rules_en: 'Three group matches per team, then knockout.',
    max_teams: 8,
    team_size: 7,
    allow_free_agent: false,
    format: 'team',
    gender_division: 'male',
    registration_policy: 'team_only',
    season_year: 2026,
  },
  {
    id: IDS.padel,
    name_ar: 'بطولة البادل للرجال',
    name_en: "Men's Padel Open",
    status: 'upcoming',
    rules_code: 'padel_groups_knockout',
    rules_version: 1,
    version: 1,
    sport: SPORTS.padel,
    registration_open: true,
    registration_deadline: '2026-12-28T20:00:00Z',
    roster_locked: false,
    default_venue: 'Blue Court Padel',
    default_venue_address: null,
    default_venue_lat: null,
    default_venue_lng: null,
    starts_on: '2027-01-12',
    ends_on: '2027-01-16',
    description_ar: 'التسجيل مفتوح لفرق ثنائية.',
    description_en: 'Registration is open for pairs.',
    rules_ar: null,
    rules_en: null,
    max_teams: 16,
    team_size: 2,
    allow_free_agent: true,
    format: 'team',
    gender_division: 'male',
    registration_policy: 'team_or_free_agent',
    season_year: 2026,
  },
  {
    id: IDS.volleyball,
    name_ar: 'بطولة الطائرة للسيدات',
    name_en: "Women's Volleyball League",
    status: 'upcoming',
    rules_code: 'volleyball_groups_knockout',
    rules_version: 1,
    version: 1,
    sport: SPORTS.volleyball,
    registration_open: true,
    registration_deadline: '2026-12-30T20:00:00Z',
    roster_locked: false,
    default_venue: 'North Hall',
    default_venue_address: null,
    default_venue_lat: null,
    default_venue_lng: null,
    starts_on: '2027-01-20',
    ends_on: '2027-01-24',
    description_ar: 'دوري مجموعات ثم إقصائيات.',
    description_en: 'Group league followed by knockout.',
    rules_ar: null,
    rules_en: null,
    max_teams: 10,
    team_size: 6,
    allow_free_agent: true,
    format: 'team',
    gender_division: 'female',
    registration_policy: 'team_or_free_agent',
    season_year: 2026,
  },
  {
    id: IDS.tableTennis,
    name_ar: 'بطولة تنس الطاولة — فردي',
    name_en: 'Table Tennis Singles',
    status: 'completed',
    rules_code: 'generic_knockout',
    rules_version: 1,
    version: 2,
    sport: SPORTS.table_tennis,
    registration_open: false,
    registration_deadline: '2026-10-15T20:00:00Z',
    roster_locked: true,
    default_venue: 'Activity Room',
    default_venue_address: null,
    default_venue_lat: null,
    default_venue_lng: null,
    starts_on: '2026-10-20',
    ends_on: '2026-10-22',
    description_ar: 'بطولة فردية بإقصائيات مباشرة.',
    description_en: 'Individual single-elimination draw.',
    rules_ar: null,
    rules_en: null,
    max_teams: 32,
    team_size: null,
    allow_free_agent: false,
    format: 'solo',
    gender_division: 'male',
    registration_policy: 'individual',
    season_year: 2026,
  },
];

export const TOURNAMENT_ROWS: Record<string, unknown>[] = TOURNAMENTS;

const football = TOURNAMENTS[0];

interface MatchInput {
  idNum: number;
  stage: string;
  round: number;
  order: number;
  a: string;
  b: string;
  scoreA: number | null;
  scoreB: number | null;
  status: string;
  live?: { minute: number; period: string };
  kickoff: string;
}

const TOURNAMENT_TEAM_ROWS = TEAMS.map((team, index) => ({
  id: team.id,
  tournament_id: IDS.football,
  name: team.name,
  crest_url: null,
  club_code: null,
  captain_user_id: team.captainUserId,
  owner_user_id: team.captainUserId,
  entry_kind: 'team',
  is_locked: true,
  pot: (index % 4) + 1,
  seed: index + 1,
  version: 1,
  created_at: '2026-11-01T10:00:00Z',
}));

export const buildMatchRow = (input: MatchInput) => {
  const teamA = teamById(input.a);
  const teamB = teamById(input.b);
  const winner = input.status === 'completed'
    ? (input.scoreA ?? 0) > (input.scoreB ?? 0) ? input.a : input.b
    : null;
  const completed = input.status === 'completed';
  return {
    id: id(input.idNum),
    tournament_id: IDS.football,
    status: input.status,
    stage: input.stage,
    version: 1,
    result_revision: completed ? 1 : 0,
    result_payload: completed ? { schema_version: 1, kind: 'aggregate', home: input.scoreA, away: input.scoreB } : null,
    scheduled_at: input.kickoff,
    scheduled_end_at: input.live ? null : new Date(Date.parse(input.kickoff) + 50 * 60_000).toISOString(),
    venue: 'Greenfield Arena — Court 1',
    venue_address: null,
    venue_lat: null,
    venue_lng: null,
    notes: null,
    participant_a_id: null,
    participant_b_id: null,
    winner_id: winner,
    is_live: Boolean(input.live),
    minute: input.live?.minute ?? null,
    current_period: input.live?.period ?? null,
    round: input.round,
    match_order: input.order,
    group_id: input.stage === 'group' ? IDS.group : null,
    score_a: input.scoreA === null ? null : String(input.scoreA),
    score_b: input.scoreB === null ? null : String(input.scoreB),
    match_stats: input.live
      ? { mvp_name: 'Fahad A.', mvp_rating: 8.4, top_scorer_now: 'Saud M.', possession_a: 58, shots_a: 14, shots_b: 9 }
      : completed
        ? { mvp_name: input.scoreA && input.scoreB ? 'Khalid O.' : null }
        : {},
    team_a: { id: teamA?.id, name: teamA?.name, crest_url: null },
    team_b: { id: teamB?.id, name: teamB?.name, crest_url: null },
    sport: SPORTS.football,
    tournament: football,
  };
};

const MATCH_INPUTS: MatchInput[] = [
  // Group league (completed) — keeps the standings tab meaningful.
  { idNum: 1101, stage: 'group', round: 1, order: 1, a: id(1), b: id(2), scoreA: 2, scoreB: 1, status: 'completed', kickoff: '2026-11-12T14:00:00Z' },
  { idNum: 1102, stage: 'group', round: 1, order: 2, a: id(3), b: id(4), scoreA: 0, scoreB: 2, status: 'completed', kickoff: '2026-11-12T15:30:00Z' },
  { idNum: 1103, stage: 'group', round: 1, order: 3, a: id(5), b: id(6), scoreA: 1, scoreB: 1, status: 'completed', kickoff: '2026-11-12T17:00:00Z' },
  { idNum: 1104, stage: 'group', round: 1, order: 4, a: id(7), b: id(8), scoreA: 3, scoreB: 0, status: 'completed', kickoff: '2026-11-12T18:30:00Z' },
  { idNum: 1201, stage: 'group', round: 2, order: 1, a: id(1), b: id(3), scoreA: 4, scoreB: 1, status: 'completed', kickoff: '2026-11-16T14:00:00Z' },
  { idNum: 1202, stage: 'group', round: 2, order: 2, a: id(2), b: id(5), scoreA: 2, scoreB: 0, status: 'completed', kickoff: '2026-11-16T15:30:00Z' },
  { idNum: 1203, stage: 'group', round: 2, order: 3, a: id(4), b: id(7), scoreA: 1, scoreB: 2, status: 'completed', kickoff: '2026-11-16T17:00:00Z' },
  { idNum: 1204, stage: 'group', round: 2, order: 4, a: id(6), b: id(8), scoreA: 2, scoreB: 2, status: 'completed', kickoff: '2026-11-16T18:30:00Z' },
  { idNum: 1301, stage: 'group', round: 3, order: 1, a: id(1), b: id(5), scoreA: 3, scoreB: 2, status: 'completed', kickoff: '2026-11-20T14:00:00Z' },
  { idNum: 1302, stage: 'group', round: 3, order: 2, a: id(2), b: id(6), scoreA: 1, scoreB: 0, status: 'completed', kickoff: '2026-11-20T15:30:00Z' },
  { idNum: 1303, stage: 'group', round: 3, order: 3, a: id(3), b: id(7), scoreA: 2, scoreB: 1, status: 'completed', kickoff: '2026-11-20T17:00:00Z' },
  { idNum: 1304, stage: 'group', round: 3, order: 4, a: id(4), b: id(8), scoreA: 0, scoreB: 1, status: 'completed', kickoff: '2026-11-20T18:30:00Z' },
  // Knockout bracket.
  { idNum: 2101, stage: 'quarterfinal', round: 1, order: 1, a: id(1), b: id(8), scoreA: 3, scoreB: 1, status: 'completed', kickoff: '2026-12-08T14:00:00Z' },
  { idNum: 2102, stage: 'quarterfinal', round: 1, order: 2, a: id(2), b: id(7), scoreA: 2, scoreB: 0, status: 'completed', kickoff: '2026-12-08T16:00:00Z' },
  { idNum: 2103, stage: 'quarterfinal', round: 1, order: 3, a: id(3), b: id(6), scoreA: 1, scoreB: 2, status: 'completed', kickoff: '2026-12-09T14:00:00Z' },
  { idNum: 2104, stage: 'quarterfinal', round: 1, order: 4, a: id(4), b: id(5), scoreA: 2, scoreB: 1, status: 'completed', kickoff: '2026-12-09T16:00:00Z' },
  { idNum: 2201, stage: 'semifinal', round: 2, order: 1, a: id(1), b: id(6), scoreA: 2, scoreB: 0, status: 'completed', kickoff: '2026-12-11T14:00:00Z' },
  { idNum: 2202, stage: 'semifinal', round: 2, order: 2, a: id(2), b: id(4), scoreA: 3, scoreB: 2, status: 'completed', kickoff: '2026-12-11T16:00:00Z' },
  // The final is live when the fixture renders.
  { idNum: 2000, stage: 'final', round: 3, order: 1, a: id(1), b: id(2), scoreA: 2, scoreB: 1, status: 'live', live: { minute: 63, period: '2H' }, kickoff: '2026-12-14T14:00:00Z' },
];

export const MATCH_ROWS = MATCH_INPUTS.map(buildMatchRow);

// Players: five synthetic participants per team.
const PLAYER_NAMES: Array<[string, string]> = [
  ['فهد أ.', 'Fahad A.'], ['سعود م.', 'Saud M.'], ['خالد ع.', 'Khalid O.'], ['عبدالله ر.', 'Abdullah R.'],
  ['ناصر س.', 'Nasser S.'], ['ماجد ق.', 'Majed Q.'], ['سامي د.', 'Sami D.'], ['يوسف ح.', 'Yousef H.'],
  ['محمد ط.', 'Mohammed T.'], ['عمر أ.', 'Omar A.'], ['رايد ب.', 'Rayed B.'], ['زياد خ.', 'Ziyad K.'],
];
const POSITIONS = ['ST', 'CM', 'CB', 'GK', 'RW'];

export const PARTICIPANT_ROWS = TEAMS.flatMap((team, teamIndex) => PLAYER_NAMES.slice(0, 5).map((name, playerIndex) => {
  const userNumber = 300 + teamIndex * 10 + playerIndex;
  const isCaptainUser = playerIndex === 0;
  const userId = isCaptainUser ? team.captainUserId : id(userNumber);
  return {
    id: id(500 + teamIndex * 10 + playerIndex),
    tournament_id: IDS.football,
    user_id: userId,
    team_id: team.id,
    is_free_agent: false,
    team_role: 'starter',
    position: POSITIONS[playerIndex],
    registered_at: '2026-11-02T09:00:00Z',
  };
}));

// The captain persona (user 101) plays for Falcons; the player persona (user 100) too.
export const PARTICIPANT_ROWS_WITH_PERSONAS = [
  ...PARTICIPANT_ROWS,
  { id: id(5991), tournament_id: IDS.football, user_id: IDS.captain, team_id: TEAMS[0].id, is_free_agent: false, team_role: 'starter', position: 'FW', registered_at: '2026-11-02T09:00:00Z' },
  { id: id(5992), tournament_id: IDS.football, user_id: IDS.player, team_id: TEAMS[0].id, is_free_agent: false, team_role: 'substitute', position: 'MF', registered_at: '2026-11-02T09:05:00Z' },
];

export const ROSTER_ROWS = PARTICIPANT_ROWS.map((row, index) => ({
  entry_kind: 'participant',
  entry_id: row.id,
  athlete_id: id(6000 + index),
  user_id: row.user_id,
  tournament_id: row.tournament_id,
  team_id: row.team_id,
  full_name_ar: PLAYER_NAMES[index % 5][0],
  full_name_en: PLAYER_NAMES[index % 5][1],
  avatar_url: null,
  team_role: 'starter',
  position: row.position,
  activation_status: 'active',
  rostered_at: '2026-11-02T09:30:00Z',
}));

export const PROFILE_ROWS = [
  ...Object.values(PERSONAS).map((persona) => ({ id: persona.id, full_name_ar: persona.nameAr, full_name_en: persona.nameEn, avatar_url: null, kunya: null })),
  ...TEAMS.map((team, index) => ({ id: team.captainUserId, full_name_ar: PLAYER_NAMES[index][0], full_name_en: PLAYER_NAMES[index][1], avatar_url: null, kunya: null })),
];

// Published lineups for the live final (two teams × five starters).
const lineupFor = (teamIndex: number) => PARTICIPANT_ROWS
  .filter((row) => row.team_id === TEAMS[teamIndex].id)
  .map((row, playerIndex) => ({
    id: id(7000 + teamIndex * 10 + playerIndex),
    match_id: IDS.finalMatch,
    team_id: row.team_id,
    participant_id: row.id,
    user_id: row.user_id,
    role: 'starter',
    position: row.position,
    shirt_number: playerIndex === 0 ? 7 : playerIndex + 1,
    is_captain: playerIndex === 0,
    display_name_ar: PLAYER_NAMES[playerIndex][0],
    display_name_en: PLAYER_NAMES[playerIndex][1],
    avatar_url: null,
    published_at: '2026-12-14T13:30:00Z',
    version: 1,
  }));

export const LINEUP_ROWS = [...lineupFor(0), ...lineupFor(1)];

export const LINEUP_PUBLICATION_ROWS = [0, 1].map((teamIndex) => ({
  match_id: IDS.finalMatch,
  team_id: TEAMS[teamIndex].id,
  published_at: '2026-12-14T13:30:00Z',
  version: 1,
}));

const eventTeam = (teamIndex: number) => ({ id: TEAMS[teamIndex].id, name: TEAMS[teamIndex].name, crest_url: null });

export const EVENT_ROWS = [
  { id: id(8001), match_id: IDS.finalMatch, event_type: 'goal', minute: 12, note: 'هدف بتسديدة من داخل المنطقة', team_id: TEAMS[0].id, user_id: TEAMS[0].captainUserId, team: eventTeam(0) },
  { id: id(8002), match_id: IDS.finalMatch, event_type: 'goal', minute: 34, note: 'تعادل برأسية بعد ركنية', team_id: TEAMS[1].id, user_id: id(311), team: eventTeam(1) },
  { id: id(8003), match_id: IDS.finalMatch, event_type: 'yellow_card', minute: 51, note: null, team_id: TEAMS[1].id, user_id: id(313), team: eventTeam(1) },
  { id: id(8004), match_id: IDS.finalMatch, event_type: 'goal', minute: 58, note: 'هدف بتسديدة من خارج المنطقة', team_id: TEAMS[0].id, user_id: id(301), team: eventTeam(0) },
];

const STANDING_INPUTS: Array<[number, number, number, number, number, number]> = [
  // played, won, drawn, lost, scored, conceded
  [6, 5, 1, 0, 16, 5], [6, 4, 1, 1, 12, 7], [6, 4, 0, 2, 11, 8], [6, 3, 2, 1, 10, 7],
  [6, 2, 2, 2, 9, 9], [6, 2, 1, 3, 8, 10], [6, 1, 2, 3, 6, 12], [6, 0, 1, 5, 3, 17],
];

export const STANDING_ROWS = STANDING_INPUTS.map((row, index) => ({
  tournament_id: IDS.football,
  group_id: IDS.group,
  team_id: TEAMS[index].id,
  rank: index + 1,
  played: row[0],
  won: row[1],
  drawn: row[2],
  lost: row[3],
  competition_points: row[1] * 3 + row[2],
  scored: row[4],
  conceded: row[5],
  difference: row[4] - row[5],
  metrics: {},
  qualification_band: index < 4 ? 'qualified' : null,
  tie_status: 'resolved',
  tie_reason: null,
  standings_revision: 'rev-1',
}));

export const AWARD_ROWS = [
  { id: id(9001), award_type: 'champion', team: { name: TEAMS[0].name } },
  { id: id(9002), award_type: 'runner_up', team: { name: TEAMS[1].name } },
  { id: id(9003), award_type: 'third_place', team: { name: TEAMS[2].name } },
];

export const NOTIFICATION_ROWS = [
  { id: id(9101), title_ar: 'بدأت المباراة النهائية', title_en: 'The final is live', body_ar: 'فالكونز ضد وولفز — تابع النتيجة مباشرة', body_en: 'Falcons vs Wolves — follow the live score', type: 'match', priority: 'high', created_at: '2026-12-14T14:02:00Z', sent_by: IDS.admin },
  { id: id(9102), title_ar: 'تحديث جدول المباريات', title_en: 'Schedule update', body_ar: 'نقلت مباراة نصف النهائي الثانية إلى الساعة ٦:٠٠', body_en: 'The second semifinal moved to 18:00', type: 'announcement', priority: 'normal', created_at: '2026-12-10T09:00:00Z', sent_by: IDS.admin },
  { id: id(9103), title_ar: 'تذكير: تسجيل الحضور برمز QR', title_en: 'Reminder: check in with your QR code', body_ar: 'افتح مباراتك واعرض الرمز قبل ٣٠ دقيقة من البداية', body_en: 'Open your match and show your code 30 minutes before kickoff', type: 'alert', priority: 'normal', created_at: '2026-12-08T07:30:00Z', sent_by: IDS.admin },
  { id: id(9104), title_ar: 'فتح التسجيل في بطولة البادل', title_en: 'Padel registration is open', body_ar: 'سجّل فريقك قبل ٢٨ ديسمبر', body_en: 'Register your pair before 28 December', type: 'announcement', priority: 'normal', created_at: '2026-12-01T10:00:00Z', sent_by: IDS.admin },
  { id: id(9105), title_ar: 'إعلان الفائزين: تنس الطاولة', title_en: 'Winners announced: table tennis', body_ar: 'تهانينا لأصحاب المراكز الأولى', body_en: 'Congratulations to the podium finishers', type: 'announcement', priority: 'low', created_at: '2026-10-22T18:00:00Z', sent_by: IDS.admin },
];

export const ATTENDANCE_ROWS = PARTICIPANT_ROWS.slice(0, 3).map((row, index) => ({
  id: id(9200 + index),
  match_id: IDS.finalMatch,
  team_id: row.team_id,
  user_id: row.user_id,
  scanned_at: `2026-12-14T13:4${index}:00Z`,
  scanned_by: IDS.admin,
}));

const CAPABILITY_INPUTS: Array<[SportKey, string, string, boolean, string]> = [
  ['football', 'team_only', 'كرة القدم', true, 'football_balanced_league_playoffs'],
  ['padel', 'team_or_free_agent', 'بادل', true, 'padel_groups_knockout'],
  ['volleyball', 'team_or_free_agent', 'طائرة', true, 'volleyball_groups_knockout'],
  ['table_tennis', 'individual', 'تنس الطاولة', true, 'generic_knockout'],
];

export const CAPABILITY_ROWS = CAPABILITY_INPUTS.map(([sport, policy, nameAr, supportsFemale, rules]) => ({
  sport_id: SPORTS[sport].id,
  sport_key: sport,
  name_ar: nameAr,
  name_en: SPORTS[sport].name_en,
  registration_policy: policy,
  supports_female: supportsFemale,
  rules_code: rules,
}));

export const TABLES: Record<string, Record<string, unknown>[]> = {
  tournaments: TOURNAMENT_ROWS,
  tournament_teams: TOURNAMENT_TEAM_ROWS,
  tournament_participants: PARTICIPANT_ROWS_WITH_PERSONAS,
  tournament_matches: MATCH_ROWS,
  tournament_awards: AWARD_ROWS,
  profiles_public: PROFILE_ROWS,
  published_match_lineups: LINEUP_ROWS,
  match_lineup_publications: LINEUP_PUBLICATION_ROWS,
  match_events: EVENT_ROWS,
  notifications: NOTIFICATION_ROWS,
  notification_reads: [],
  sports: Object.values(SPORTS),
};
