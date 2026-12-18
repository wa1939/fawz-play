import { expect, test, type Page } from "@playwright/test";
import {
  assertMutationBrowserBackendBinding,
  parseMutationEnvironment,
  type MutationAthlete,
  type MutationEnvironment,
  type TournamentIdKey,
} from "./support/mutationEnvironment";
import {
  requireOnlyCreatedMatchIds,
  requireSingleCreatedMatchId,
} from "./support/mutationLifecycleSafety";

const mutationEnabled = process.env.RUN_TOURNAMENT_MUTATION_E2E === "1";
let environment: MutationEnvironment;
let tournamentSnapshots: Array<Record<string, unknown>> = [];
const tournamentNames = new Map<string, { ar: string; en: string }>();
const createdTeamNames = new Map<TournamentIdKey, string>();
const createdIndividualTeamKeys = new Set<string>();
const createdMatchIds = new Set<string>();
const baselineTeamIds = new Set<string>();

test.describe("disposable final tournament catalogue lifecycle", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });
  test.skip(!mutationEnabled, "RUN_TOURNAMENT_MUTATION_E2E=1 is required for destructive coverage");

  test.beforeAll(async () => {
    // This parser checks the host before reading any credentials. A production
    // URL therefore fails before Playwright can perform a state-changing step.
    environment = parseMutationEnvironment(process.env);
    const ids = Object.values(environment.tournamentIds);
    tournamentSnapshots = await serviceSelect<Record<string, unknown>>(
      "tournaments",
      `id=in.(${ids.join(",")})&select=id,sport_id,name_ar,name_en,status,registration_open,roster_locked,fixtures_published_at,fixture_revision,version`,
    );
    expect(tournamentSnapshots, "all configured disposable tournaments must exist").toHaveLength(ids.length);
    for (const row of tournamentSnapshots) {
      expect(row.status, "mutation tournaments must start upcoming").toBe("upcoming");
      expect(row.registration_open, "mutation tournaments must start open").toBe(true);
      expect(row.roster_locked, "mutation tournaments must start unlocked").toBe(false);
      tournamentNames.set(String(row.id), { ar: String(row.name_ar ?? ""), en: String(row.name_en ?? "") });
    }
    const existingMatchCount = await serviceCount(
      "tournament_matches",
      `tournament_id=in.(${ids.join(",")})`,
    );
    expect(existingMatchCount, "configured disposable tournaments must start with zero matches").toBe(0);

    const profiles = await serviceSelect<{
      id: string;
      full_name_en: string | null;
      gender: string | null;
      activated_at: string | null;
      project_start_date: string | null;
    }>(
      "profiles",
      `full_name_en=like.${encodeURIComponent(environment.runPrefix)}*&select=id,full_name_en,gender,activated_at,project_start_date`,
    );
    expect(profiles, "the unique prefix must match exactly the configured disposable athletes").toHaveLength(environment.athletes.length);
    for (const athlete of environment.athletes) {
      const profile = profiles.find((candidate) => candidate.full_name_en === athlete.displayName);
      expect(profile, `${athlete.displayName} must be a dedicated prefixed profile`).toBeDefined();
      expect(profile?.gender, `${athlete.displayName} must have the configured gender`).toBe(athlete.gender);
      expect(profile?.activated_at, `${athlete.displayName} must be an activated athlete`).toBeTruthy();
    }
    const configuredUserIds = profiles.map(({ id }) => id);
    expect(await serviceSelect(
      "tournament_participants",
      `tournament_id=in.(${ids.join(",")})&user_id=in.(${configuredUserIds.join(",")})&select=id`,
    ), "configured users must start without participant registrations").toHaveLength(0);
    expect(await serviceSelect(
      "team_invites",
      `tournament_id=in.(${ids.join(",")})&player_id=in.(${configuredUserIds.join(",")})&select=id`,
    ), "configured users must start without team invitations").toHaveLength(0);

    athletes("male").forEach((athlete) => {
      const profile = profiles.find((candidate) => candidate.full_name_en === athlete.displayName)!;
      const start = profile.project_start_date ? new Date(`${profile.project_start_date}T00:00:00Z`) : null;
      const cutoff = new Date();
      cutoff.setUTCMonth(cutoff.getUTCMonth() - 6);
      expect(start === null || start <= cutoff, `${athlete.displayName} must satisfy Football's six-month employment rule`).toBe(true);
    });

    const existingTeams = await serviceSelect<{ id: string; name: string; tournament_id: string }>(
      "tournament_teams",
      `tournament_id=in.(${ids.join(",")})&select=id,name,tournament_id`,
    );
    expect(existingTeams.every((team) => team.name.startsWith(environment.runPrefix)), "target tournaments contain a non-prefixed team").toBe(true);
    expect(existingTeams.some((team) => team.tournament_id === environment.tournamentIds.footballMale
      && team.name === environment.footballOpponentTeamName), "prefixed Football opponent is required").toBe(true);
    existingTeams.forEach(({ id }) => baselineTeamIds.add(id));
  });

  test.beforeEach(async ({ page }) => {
    await assertMutationBrowserBackendBinding(page, environment);
  });

  test.afterAll(async () => {
    if (!environment) return;
    await cleanupPrefixedLifecycle();
  });

  test("male Football free-player registration is visible in the market", async ({ page }) => {
    const male = athletes("male");
    await signIn(page, male[1]);
    await page.goto(`/tournaments/${environment.tournamentIds.footballMale}`);
    await page.getByRole("button", { name: /انضم كلاعب حر|Join as free player/i }).click();
    await expect(page.getByRole("button", { name: /إلغاء التسجيل|Cancel registration/i })).toBeVisible();
    await page.getByRole("tab", { name: /لاعبون أحرار|Free agents/i }).click();
    await expect(page.getByText(male[1].displayName, { exact: true })).toBeVisible();
  });

  test("team-only male sports create teams without a free-player path", async ({ page }) => {
    const captain = athletes("male")[0];
    for (const key of ["padelMale", "tennisMale", "volleyballMale", "cricketMale"] as const) {
      const teamName = `${environment.runPrefix}${key}`;
      await createTeam(page, captain, key, teamName);
      createdTeamNames.set(key, teamName);
      await expect(page.getByRole("button", { name: /انضم كلاعب حر|Join as free player/i })).toHaveCount(0);
      await expect(page.getByRole("tab", { name: /لاعبون أحرار|Free agents/i })).toHaveCount(0);
    }
  });

  test("women receive actions only for Padel, Tennis, Table Tennis, FIFA, and Tekken", async ({ page }) => {
    const woman = athletes("female")[0];
    await signIn(page, woman);
    await page.goto("/tournaments");
    const cards = page.locator("button.relative.w-full");
    await expect(cards, "the final catalogue must finish loading all 13 tournament cards").toHaveCount(13);
    for (const unsupported of [/كرة القدم|Football/i, /كرة الطائرة|Volleyball/i, /الكريكت|Cricket/i]) {
      await expect(cards.filter({ hasText: unsupported }).filter({ hasText: /سيدات|Women/i })).toHaveCount(0);
    }
    for (const supported of [/البادل|Padel/i, /التنس الأرضي|Tennis/i, /تنس الطاولة|Table Tennis/i, /FIFA|فيفا/i, /Tekken|تيكن/i]) {
      await expect(cards.filter({ hasText: supported }).filter({ hasText: /سيدات|Women/i })).toHaveCount(1);
    }

    for (const key of ["padelFemale", "tennisFemale"] as const) {
      const teamName = `${environment.runPrefix}${key}`;
      await createTeam(page, woman, key, teamName);
      createdTeamNames.set(key, teamName);
    }
    await signIn(page, woman);
    await page.goto(`/tournaments/${environment.tournamentIds.tableTennisFemale}`);
    await page.getByRole("button", { name: /سجّل كلاعب|Register as player/i }).click();
    await expect(page.getByRole("button", { name: /إلغاء التسجيل|Cancel registration/i })).toBeVisible();
    createdIndividualTeamKeys.add(`${environment.tournamentIds.tableTennisFemale}:${woman.displayName}`);
    for (const key of ["fifaFemale", "tekkenFemale"] as const) {
      await page.goto(`/tournaments/${environment.tournamentIds[key]}`);
      await expect(page.getByRole("button", { name: /سجّل كلاعب|Register as player/i })).toBeVisible();
    }
  });

  test("FIFA and Tekken independently register, schedule, score, and crown champions", async ({ page }) => {
    const male = athletes("male");
    const female = athletes("female");
    const paths: Array<{ key: "fifaMale" | "fifaFemale" | "tekkenMale" | "tekkenFemale"; entrants: MutationAthlete[] }> = [
      { key: "fifaMale", entrants: male.slice(0, 2) },
      { key: "fifaFemale", entrants: female.slice(0, 2) },
      { key: "tekkenMale", entrants: male.slice(0, 2) },
      { key: "tekkenFemale", entrants: female.slice(0, 2) },
    ];

    for (const path of paths) {
      for (const entrant of path.entrants) await registerIndividual(page, entrant, path.key);
      await signInAdmin(page);
      const article = await openAdminTournament(page, environment.tournamentIds[path.key]);
      await createManualMatch(article, environment.tournamentIds[path.key], path.entrants[0].displayName, path.entrants[1].displayName, "final");
      await scheduleOnlyMatch(article);
      await article.getByRole("tab", { name: /نظرة عامة|Overview/i }).click();
      await article.getByRole("button", { name: /إغلاق التسجيل|Close registration/i }).click();
      await article.getByRole("button", { name: /قفل القوائم|Lock rosters/i }).click();
      await expect(article.getByRole("button", { name: /بدء البطولة|Start tournament/i })).toBeEnabled();
      await article.getByRole("button", { name: /بدء البطولة|Start tournament/i }).click();
      await page.getByRole("button", { name: /^بدء$|^Start$/i }).click();

      await article.getByRole("tab", { name: /المباريات|Matches/i }).click();
      const matchStatus = article.locator('section[aria-label="Match status"]');
      await matchStatus.getByRole("button", { name: /مجدولة|Scheduled/i }).click();
      await matchStatus.getByRole("button", { name: /تأكيد الحالة|Confirm status/i }).click();
      const result = article.locator('section[aria-label="Match result"]');
      await result.locator('input[type="number"]').nth(0).fill("2");
      await result.locator('input[type="number"]').nth(1).fill("1");
      await result.getByRole("button", { name: /اعتماد النتيجة|Submit result/i }).click();

      await article.getByRole("tab", { name: /نظرة عامة|Overview/i }).click();
      const finalize = article.getByText(/إنهاء البطولة|Finalize tournament/i).locator("..");
      await finalize.getByPlaceholder(/ملاحظة الاعتماد|Finalization note/i).fill(`${environment.runPrefix}${path.key}-champion`);
      await finalize.getByRole("button", { name: /اعتماد النتائج|Finalize results/i }).click();
      await expect(article.getByText(/completed|مكتملة|منتهية/i).first()).toBeVisible();
    }
  });
});

function athletes(gender: "male" | "female") {
  return environment.athletes.filter((athlete) => athlete.gender === gender);
}

async function clearSession(page: Page) {
  await page.goto("/login");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("fawz-lang", "en");
  });
  await page.context().clearCookies();
  await page.reload();
}

async function signIn(page: Page, athlete: MutationAthlete) {
  await clearSession(page);
  await page.getByLabel(/البريد الإلكتروني|Email/i).fill(athlete.email);
  await page.getByLabel(/كلمة المرور|Password/i).fill(athlete.password);
  await page.getByRole("button", { name: /تسجيل الدخول|Sign in/i }).click();
  await expect(page).toHaveURL(/\/(home|onboarding)/);
  if (page.url().endsWith("/onboarding")) throw new Error("Disposable athletes must complete onboarding before mutation E2E");
}

async function signInAdmin(page: Page) {
  await signIn(page, { ...environment.admin, gender: "male", displayName: "admin" });
}

async function createTeam(page: Page, athlete: MutationAthlete, key: TournamentIdKey, teamName: string) {
  await signIn(page, athlete);
  await page.goto(`/tournaments/${environment.tournamentIds[key]}`);
  await page.getByRole("button", { name: /أنشئ فريقاً|Create a team/i }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(/اسم الفريق|Team name/i).fill(teamName);
  await sheet.getByRole("button", { name: /إنشاء الفريق|Create team/i }).click();
  await expect(page.getByText(teamName, { exact: true }).first()).toBeVisible();
}

async function registerIndividual(page: Page, athlete: MutationAthlete, key: TournamentIdKey) {
  await signIn(page, athlete);
  await page.goto(`/tournaments/${environment.tournamentIds[key]}`);
  await page.getByRole("button", { name: /سجّل كلاعب|Register as player/i }).click();
  await expect(page.getByRole("button", { name: /إلغاء التسجيل|Cancel registration/i })).toBeVisible();
  createdIndividualTeamKeys.add(`${environment.tournamentIds[key]}:${athlete.displayName}`);
}

async function openAdminTournament(page: Page, tournamentId: string) {
  await page.goto("/admin/tournaments");
  const name = tournamentNames.get(tournamentId);
  if (!name) throw new Error("Configured tournament name was not loaded");
  const pattern = new RegExp(`${escapeRegex(name.ar)}|${escapeRegex(name.en)}`, "i");
  const article = page.locator("article").filter({ hasText: pattern }).first();
  await expect(article).toBeVisible();
  await article.locator("button[aria-expanded]").click();
  await expect(article.getByRole("tab", { name: /نظرة عامة|Overview/i })).toBeVisible();
  return article;
}

async function createManualMatch(article: ReturnType<Page["locator"]>, tournamentId: string, home: string, away: string, stage: string) {
  const before = await serviceSelect<{ id: string }>(
    "tournament_matches",
    `tournament_id=eq.${tournamentId}&select=id`,
  );
  await article.getByRole("tab", { name: /الجدول|Fixtures/i }).click();
  const manual = article.getByText(/إضافة مباراة يدوياً|Add manual match/i).locator("..");
  await manual.locator("select").nth(0).selectOption({ label: home });
  await manual.locator("select").nth(1).selectOption({ label: away });
  await manual.getByPlaceholder("Stage").fill(stage);
  await manual.getByRole("button", { name: /إضافة المباراة|Add match/i }).click();
  let afterIds: string[] = [];
  await expect.poll(async () => {
    const after = await serviceSelect<{ id: string }>(
      "tournament_matches",
      `tournament_id=eq.${tournamentId}&select=id`,
    );
    afterIds = after.map((row) => row.id);
    const beforeIds = new Set(before.map((row) => row.id));
    return afterIds.filter((id) => !beforeIds.has(id)).length;
  }, { message: "manual match creation must persist exactly one new database row" }).toBe(1);
  createdMatchIds.add(requireSingleCreatedMatchId(before.map((row) => row.id), afterIds));
  await expect(article.getByText(new RegExp(`${escapeRegex(home)}.*${escapeRegex(away)}`))).toBeVisible();
}

async function scheduleOnlyMatch(article: ReturnType<Page["locator"]>) {
  const schedule = article.getByText(/جدولة جماعية|Batch scheduling/i).locator("..");
  const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
  await schedule.locator('input[type="datetime-local"]').fill(date);
  await schedule.locator("input").nth(2).fill(`${environment.runPrefix}venue`);
  await schedule.getByRole("button", { name: /جدولة 1 مباراة|Schedule 1 match/i }).click();
}

async function serviceSelect<T>(table: string, query: string): Promise<T[]> {
  const response = await serviceRequest(`${table}?${query}`, { method: "GET" });
  return await response.json() as T[];
}

async function serviceCount(table: string, query: string): Promise<number> {
  const response = await serviceRequest(`${table}?${query}&select=id`, {
    method: "HEAD",
    headers: { Prefer: "count=exact" },
  });
  const contentRange = response.headers.get("content-range");
  const count = contentRange ? Number(contentRange.split("/").at(-1)) : Number.NaN;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Disposable preflight count unavailable for ${table}`);
  return count;
}

async function serviceRequest(path: string, init: RequestInit) {
  const response = await fetch(new URL(`/rest/v1/${path}`, environment.supabaseUrl), {
    ...init,
    headers: {
      apikey: environment.serviceRoleKey,
      Authorization: `Bearer ${environment.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`Disposable cleanup API failed (${init.method ?? "GET"} ${path.split("?")[0]} ${response.status})`);
  return response;
}

async function cleanupPrefixedLifecycle() {
  const ids = Object.values(environment.tournamentIds);
  const teams = await serviceSelect<{ id: string; name: string; tournament_id: string }>(
    "tournament_teams",
    `tournament_id=in.(${ids.join(",")})&select=id,name,tournament_id`,
  );
  const expectedCreatedNames = new Set(createdTeamNames.values());
  if (!teams.every((team) => baselineTeamIds.has(team.id)
      || (team.name.startsWith(environment.runPrefix) && (
        expectedCreatedNames.has(team.name)
        || createdIndividualTeamKeys.has(`${team.tournament_id}:${team.name}`)
      )))) {
    throw new Error("Cleanup refused: a configured tournament contains a non-prefixed team");
  }
  const baselineIdsPresent = new Set(teams.filter(({ id }) => baselineTeamIds.has(id)).map(({ id }) => id));
  if (baselineIdsPresent.size !== baselineTeamIds.size) {
    throw new Error("Cleanup refused: a captured baseline team is missing");
  }
  const teamIds = teams.filter(({ id }) => !baselineTeamIds.has(id)).map(({ id }) => id);
  const matches = await serviceSelect<{ id: string; participant_a_id: string | null; participant_b_id: string | null }>(
    "tournament_matches",
    `tournament_id=in.(${ids.join(",")})&select=id,participant_a_id,participant_b_id`,
  );
  requireOnlyCreatedMatchIds(matches.map((match) => match.id), createdMatchIds);
  const matchIds = matches.map((match) => match.id);
  if (matchIds.length) {
    // This ownership FK intentionally has no ON DELETE CASCADE.
    await serviceRequest(`match_result_history?match_id=in.(${matchIds.join(",")})`, { method: "DELETE" });
    for (const table of ["match_events", "match_attendance", "match_lineups", "match_lineup_publications"]) {
      await serviceRequest(`${table}?match_id=in.(${matchIds.join(",")})`, { method: "DELETE" });
    }
    await serviceRequest(`tournament_matches?id=in.(${matchIds.join(",")})`, { method: "DELETE" });
  }
  if (teamIds.length) {
    for (const [table, column] of [["tournament_awards", "team_id"], ["tournament_rankings", "team_id"], ["team_invites", "team_id"], ["tournament_participants", "team_id"]] as const) {
      await serviceRequest(`${table}?${column}=in.(${teamIds.join(",")})`, { method: "DELETE" });
    }
  }
  const prefixedProfiles = await serviceSelect<{ id: string; full_name_en: string | null }>(
    "profiles",
    `full_name_en=like.${encodeURIComponent(environment.runPrefix)}*&select=id,full_name_en`,
  );
  const expectedNames = new Set(environment.athletes.map((athlete) => athlete.displayName));
  if (!prefixedProfiles.every((profile) => profile.full_name_en && expectedNames.has(profile.full_name_en))) {
    throw new Error("Cleanup refused: prefix matches an unconfigured athlete profile");
  }
  const userIds = prefixedProfiles.map((profile) => profile.id);
  if (userIds.length) {
    await serviceRequest(`team_invites?tournament_id=in.(${ids.join(",")})&player_id=in.(${userIds.join(",")})`, { method: "DELETE" });
    await serviceRequest(`tournament_participants?tournament_id=in.(${ids.join(",")})&user_id=in.(${userIds.join(",")})`, { method: "DELETE" });
  }
  if (teamIds.length) await serviceRequest(`tournament_teams?id=in.(${teamIds.join(",")})`, { method: "DELETE" });

  for (const snapshot of tournamentSnapshots) {
    const id = String(snapshot.id);
    await serviceRequest(`tournaments?id=eq.${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: snapshot.status,
        registration_open: snapshot.registration_open,
        roster_locked: snapshot.roster_locked,
        fixtures_published_at: snapshot.fixtures_published_at,
        fixture_revision: snapshot.fixture_revision,
        version: snapshot.version,
      }),
    });
  }

  const remaining = await Promise.all([
    teamIds.length ? serviceSelect("tournament_teams", `id=in.(${teamIds.join(",")})&select=id`) : [],
    teamIds.length ? serviceSelect("tournament_participants", `team_id=in.(${teamIds.join(",")})&select=id`) : [],
    userIds.length ? serviceSelect("tournament_participants", `tournament_id=in.(${ids.join(",")})&user_id=in.(${userIds.join(",")})&select=id`) : [],
    teamIds.length ? serviceSelect("team_invites", `team_id=in.(${teamIds.join(",")})&select=id`) : [],
    userIds.length ? serviceSelect("team_invites", `tournament_id=in.(${ids.join(",")})&player_id=in.(${userIds.join(",")})&select=id`) : [],
    matchIds.length ? serviceSelect("tournament_matches", `id=in.(${matchIds.join(",")})&select=id`) : [],
    teamIds.length ? serviceSelect("tournament_awards", `team_id=in.(${teamIds.join(",")})&select=id`) : [],
    matchIds.length ? serviceSelect("match_result_history", `match_id=in.(${matchIds.join(",")})&select=id`) : [],
  ]);
  const labels = [
    "teams",
    "team-scoped participants",
    "athlete-scoped participants",
    "team-scoped invites",
    "athlete-scoped invites",
    "matches",
    "awards",
    "result history",
  ];
  remaining.forEach((rows, index) => {
    expect(rows, `cleanup must remove all prefix-scoped ${labels[index]}`).toHaveLength(0);
  });
  const remainingMatchCount = await serviceCount(
    "tournament_matches",
    `tournament_id=in.(${ids.join(",")})`,
  );
  expect(remainingMatchCount, "cleanup must restore the zero-match disposable precondition").toBe(0);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
