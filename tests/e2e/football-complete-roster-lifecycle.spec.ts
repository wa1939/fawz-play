import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  assertMutationBrowserBackendBinding,
  parseMutationEnvironment,
  type MutationAthlete,
  type MutationEnvironment,
} from "./support/mutationEnvironment";
import {
  requireCleanupAbsent,
  requireOnlyTrackedIds,
  requireScopedInactiveAthleteRows,
  requireSingleCreatedMatchId,
} from "./support/mutationLifecycleSafety";

type ImportedAthlete = {
  id: string;
  email: string;
  full_name_en: string | null;
  gender: "male" | "female";
};
type Profile = { id: string; email: string; full_name_en: string | null; gender: string | null; activated_at: string | null };
type Team = { id: string; name: string; owner_user_id: string; version: number };
type RosterRow = {
  entry_kind: "participant" | "reservation";
  entry_id: string;
  athlete_id: string;
  user_id: string | null;
  team_id: string;
  team_role: "starter" | "substitute" | "coach" | "manager";
  position: string | null;
  activation_status: string;
};

const mutationEnabled = process.env.RUN_TOURNAMENT_MUTATION_E2E === "1";
const footballPositions = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"] as const;

let environment: MutationEnvironment;
const activeProfiles = new Map<string, Profile>();
const activeAthletes = new Map<string, ImportedAthlete>();
const inactiveAthletes = new Map<string, ImportedAthlete>();
let baselineTeamIds = new Set<string>();
let baselineReservationIds = new Set<string>();
let mainTeam: Team | null = null;
let mainExpectedAthleteIds = new Set<string>();
let createdMatchId: string | null = null;
const trackedTeamIds = new Set<string>();
const liveTeamIds = new Set<string>();
const trackedParticipantIds = new Set<string>();
const liveParticipantIds = new Set<string>();
const trackedReservationIds = new Set<string>();
const liveReservationIds = new Set<string>();
const trackedTemporaryUserIds = new Set<string>();
const liveTemporaryUserIds = new Set<string>();
const trackedImportedAthleteIds = new Set<string>();

test.describe("disposable complete Football roster lifecycle", () => {
  test.describe.configure({ mode: "serial", timeout: 300_000 });
  test.skip(!mutationEnabled, "RUN_TOURNAMENT_MUTATION_E2E=1 is required for disposable roster mutation coverage");

  test.beforeAll(async () => {
    // Target and project rejection happens before the parser reads any secret.
    environment = parseMutationEnvironment(process.env);
    const tournamentId = environment.tournamentIds.footballMale;
    const tournament = await serviceSelect<Record<string, unknown>>(
      "tournaments",
      `id=eq.${tournamentId}&select=id,status,registration_open,roster_locked,rules_code`,
    );
    expect(tournament).toEqual([expect.objectContaining({
      id: tournamentId,
      status: "upcoming",
      registration_open: true,
      roster_locked: false,
      rules_code: "football_balanced_league_playoffs",
    })]);

    const baselineTeams = await serviceSelect<{ id: string; name: string }>(
      "tournament_teams",
      `tournament_id=eq.${tournamentId}&select=id,name`,
    );
    expect(baselineTeams.every(({ name }) => name.startsWith(environment.runPrefix)), "Football contains a non-prefixed baseline team").toBe(true);
    expect(baselineTeams.some(({ name }) => name === environment.footballOpponentTeamName), "the exact prefixed opponent must exist").toBe(true);
    baselineTeamIds = new Set(baselineTeams.map(({ id }) => id));
    baselineReservationIds = new Set((await serviceSelect<{ id: string }>(
      "tournament_roster_reservations",
      `tournament_id=eq.${tournamentId}&select=id`,
    )).map(({ id }) => id));
    expect(await serviceCount("tournament_matches", `tournament_id=eq.${tournamentId}`), "Football must start without matches").toBe(0);
    expect(await serviceCount("team_invites", `tournament_id=eq.${tournamentId}`), "Football must start without invitations").toBe(0);

    for (const athlete of environment.athletes) {
      const profiles = await serviceSelect<Profile>("profiles", `email=eq.${encodeURIComponent(athlete.email)}&select=id,email,full_name_en,gender,activated_at`);
      expect(profiles, "every disposable account needs one exact profile").toHaveLength(1);
      expect(profiles[0]).toMatchObject({ full_name_en: athlete.displayName, gender: athlete.gender });
      expect(profiles[0].activated_at, "every configured active account must be activated").toBeTruthy();
      activeProfiles.set(athlete.email, profiles[0]);

      const imported = await serviceSelect<ImportedAthlete>("invited_guests", `email=eq.${encodeURIComponent(athlete.email)}&select=id,email,full_name_en,gender`);
      expect(imported, "every disposable active account needs one imported athlete identity").toHaveLength(1);
      expect(imported[0]).toMatchObject({ full_name_en: athlete.displayName, gender: athlete.gender });
      activeAthletes.set(athlete.email, imported[0]);
    }

    const configuredUserIds = environment.athletes.map((athlete) => activeProfiles.get(athlete.email)!.id);
    expect(await serviceSelect("tournament_participants", `tournament_id=eq.${tournamentId}&user_id=in.(${configuredUserIds.join(",")})&select=id`), "configured accounts must start unregistered").toHaveLength(0);

    for (const inactive of environment.inactiveAthletes) {
      expect(await serviceSelect("profiles", `email=eq.${encodeURIComponent(inactive.email)}&select=id`), "inactive identity must not already have an account").toHaveLength(0);
      expect(await serviceSelect("invited_guests", `email=eq.${encodeURIComponent(inactive.email)}&select=email`), "inactive identity must be created only by this run").toHaveLength(0);
      const created = await serviceInsert<ImportedAthlete>("invited_guests", {
        email: inactive.email,
        full_name_en: inactive.displayName,
        full_name_ar: inactive.displayName,
        gender: "male",
      });
      expect(created).toHaveLength(1);
      inactiveAthletes.set(inactive.email, created[0]);
      trackedImportedAthleteIds.add(created[0].id);
    }
    requireScopedInactiveAthleteRows(
      [...inactiveAthletes.values()].map((row) => ({ id: row.id, email: row.email, gender: "male", displayName: row.full_name_en ?? "" })),
      environment.inactiveAthletes,
      environment.runPrefix,
    );
  });

  test.beforeEach(async ({ page }) => {
    await assertMutationBrowserBackendBinding(page, environment);
  });

  test.afterAll(async () => {
    if (!environment) return;
    await cleanupCurrentFootballMutation();
    await cleanupInactiveAccountsAndAthletes();
    await proveClean();
  });

  test("registers a complete Manager-created roster atomically without invitations", async ({ page }) => {
    const men = athletes("male");
    const inactive = environment.inactiveAthletes[0];
    const teamName = `${environment.runPrefix}manager-complete-roster`;
    const playerSelections = [
      ...men.slice(1, 14).map((athlete, index) => ({ athlete, position: footballPositions[index % footballPositions.length] })),
      { athlete: inactive, position: "CM" as const },
    ];

    await registerCompleteTeamThroughUi(page, {
      creator: men[0],
      creatorRole: "manager",
      teamName,
      players: playerSelections,
      coach: men[14],
    });

    const teams = await serviceSelect<Team>("tournament_teams", `tournament_id=eq.${environment.tournamentIds.footballMale}&name=eq.${encodeURIComponent(teamName)}&select=id,name,owner_user_id,version`);
    expect(teams).toHaveLength(1);
    mainTeam = teams[0];
    trackTeam(mainTeam.id);
    expect(mainTeam.owner_user_id).toBe(activeProfiles.get(men[0].email)!.id);
    mainExpectedAthleteIds = new Set([
      athleteId(men[0]),
      ...playerSelections.map(({ athlete }) => athleteId(athlete)),
      athleteId(men[14]),
    ]);
    const roster = await trackExpectedRoster(mainTeam.id, mainExpectedAthleteIds);
    expect(roster.filter(({ entry_kind }) => entry_kind === "participant")).toHaveLength(15);
    expect(roster.filter(({ entry_kind }) => entry_kind === "reservation")).toHaveLength(1);
    expectRoleCounts(roster);
    expect(await serviceCount("team_invites", `team_id=eq.${mainTeam.id}`)).toBe(0);
    await expect(page.getByText(/Account not activated yet|الحساب لم يُفعّل بعد/i)).toBeVisible();
  });

  test("keeps reservations and staff out of lineup and event choices", async ({ page }) => {
    expect(mainTeam).not.toBeNull();
    const before = await serviceSelect<{ id: string }>("tournament_matches", `tournament_id=eq.${environment.tournamentIds.footballMale}&select=id`);
    await signInAdmin(page);
    const article = await openAdminFootball(page);
    await article.getByRole("tab", { name: /الجدول|Fixtures/i }).click();
    const manual = article.getByText(/إضافة مباراة يدوياً|Add manual match/i).locator("..");
    await manual.locator("select").nth(0).selectOption({ label: mainTeam!.name });
    await manual.locator("select").nth(1).selectOption({ label: environment.footballOpponentTeamName });
    await manual.getByPlaceholder("Stage").fill(`${environment.runPrefix}roster-active-only`);
    await manual.getByRole("button", { name: /إضافة المباراة|Add match/i }).click();
    let afterIds: string[] = [];
    await expect.poll(async () => {
      const after = await serviceSelect<{ id: string }>("tournament_matches", `tournament_id=eq.${environment.tournamentIds.footballMale}&select=id`);
      afterIds = after.map(({ id }) => id);
      return afterIds.filter((id) => !before.some((row) => row.id === id)).length;
    }).toBe(1);
    createdMatchId = requireSingleCreatedMatchId(before.map(({ id }) => id), afterIds);

    await article.getByRole("tab", { name: /المباريات|Matches/i }).click();
    const lineup = article.locator('section[aria-label="Match lineup"]');
    await lineup.getByLabel(/فريق التشكيلة|Lineup team/i).selectOption({ label: mainTeam!.name });
    for (const player of athletes("male").slice(1, 14)) {
      await expect(lineup.getByText(player.displayName, { exact: true })).toBeVisible();
    }
    await expect(lineup.getByText(athletes("male")[0].displayName, { exact: true })).toHaveCount(0);
    await expect(lineup.getByText(athletes("male")[14].displayName, { exact: true })).toHaveCount(0);
    await expect(lineup.getByText(environment.inactiveAthletes[0].displayName, { exact: true })).toHaveCount(0);

    const events = article.locator('section[aria-label="Match events"]');
    await events.getByLabel(/فريق الحدث|Event team/i).selectOption({ label: mainTeam!.name });
    const options = await events.getByLabel(/لاعب الحدث|Event player/i).locator("option").allTextContents();
    expect(options).not.toContain(athletes("male")[0].displayName);
    expect(options).not.toContain(athletes("male")[14].displayName);
    expect(options).not.toContain(environment.inactiveAthletes[0].displayName);
  });

  test("links activation, supports immediate market add, preserves owner controls, and denies outsiders", async ({ page }) => {
    const men = athletes("male");
    const tournamentId = environment.tournamentIds.footballMale;
    const inactive = environment.inactiveAthletes[0];
    const reservation = (await rosterForTeam(mainTeam!.id)).find((row) => row.entry_kind === "reservation")!;
    const temporaryUserId = await createTemporaryActivationUser(inactive.email, inactive.displayName);
    await servicePatch("profiles", `id=eq.${temporaryUserId}`, { activated_at: new Date().toISOString() });
    await expect.poll(async () => (await rosterForTeam(mainTeam!.id)).filter((row) => row.entry_kind === "reservation").length).toBe(0);
    liveReservationIds.delete(reservation.entry_id);
    const linked = await trackExpectedRoster(mainTeam!.id, mainExpectedAthleteIds);
    expect(linked.find((row) => row.athlete_id === athleteId(inactive))).toMatchObject({
      entry_kind: "participant",
      team_role: "substitute",
      position: "CM",
    });

    await authenticatedRpc(men[1], "unregister_from_tournament", { p_tournament_id: tournamentId });
    const withdrawn = await participantFor(men[1]);
    expect(withdrawn).toMatchObject({ team_id: null, is_free_agent: true, position: "GK" });
    trackedParticipantIds.add(withdrawn.id);
    liveParticipantIds.add(withdrawn.id);
    mainExpectedAthleteIds.delete(athleteId(men[1]));

    await signIn(page, men[0]);
    await page.goto(`/tournaments/${tournamentId}`);
    await page.getByRole("tab", { name: /لاعبون أحرار|Free agents/i }).click();
    const marketCard = page.locator("article").filter({ hasText: men[1].displayName });
    await expect(marketCard).toBeVisible();
    await marketCard.getByLabel(new RegExp(`Position for ${escapeRegex(men[1].displayName)}|مركز`)).selectOption("GK");
    await marketCard.getByRole("button", { name: new RegExp(`Add ${escapeRegex(men[1].displayName)}|إضافة`) }).click();
    mainExpectedAthleteIds.add(athleteId(men[1]));
    await expect.poll(async () => (await rosterForTeam(mainTeam!.id)).length).toBe(16);

    const exitingCoach = await participantFor(men[14]);
    await authenticatedRpc(men[14], "leave_tournament_team", { p_tournament_id: tournamentId });
    liveParticipantIds.delete(exitingCoach.id);
    mainExpectedAthleteIds.delete(athleteId(men[14]));
    expect(await participantRowsFor(men[14])).toHaveLength(0);
    mainTeam = await currentTeam(mainTeam!.id);
    await authenticatedRpc(men[0], "fill_football_roster_vacancy", {
      p_team_id: mainTeam.id,
      p_expected_team_version: mainTeam.version,
      p_athlete_id: athleteId(men[15]),
      p_role: "coach",
      p_position: null,
    });
    mainExpectedAthleteIds.add(athleteId(men[15]));

    const exitingManager = await participantFor(men[0]);
    await authenticatedRpc(men[0], "leave_tournament_team", { p_tournament_id: tournamentId });
    liveParticipantIds.delete(exitingManager.id);
    mainExpectedAthleteIds.delete(athleteId(men[0]));
    expect(await participantRowsFor(men[0])).toHaveLength(0);
    const ownerState = await authenticatedRpc<Record<string, unknown>>(men[0], "get_registration_state", { p_tournament_id: tournamentId });
    expect(ownerState).toMatchObject({ registered: false, managed_team_id: mainTeam!.id });
    expect(ownerState.allowed_actions).toEqual(expect.arrayContaining(["manage_roster"]));
    mainTeam = await currentTeam(mainTeam!.id);
    await authenticatedRpc(men[0], "fill_football_roster_vacancy", {
      p_team_id: mainTeam.id,
      p_expected_team_version: mainTeam.version,
      p_athlete_id: athleteId(men[16]),
      p_role: "manager",
      p_position: null,
    });
    mainExpectedAthleteIds.add(athleteId(men[16]));

    let roster = await trackExpectedRoster(mainTeam.id, mainExpectedAthleteIds);
    const playerToRemove = roster.find((row) => row.athlete_id === athleteId(men[2]))!;
    mainTeam = await currentTeam(mainTeam.id);
    await authenticatedRpc(men[16], "remove_football_roster_member", {
      p_team_id: mainTeam.id,
      p_expected_team_version: mainTeam.version,
      p_member_kind: "participant",
      p_member_id: playerToRemove.entry_id,
    });
    mainExpectedAthleteIds.delete(athleteId(men[2]));
    mainTeam = await currentTeam(mainTeam.id);
    await authenticatedRpc(men[16], "fill_football_roster_vacancy", {
      p_team_id: mainTeam.id,
      p_expected_team_version: mainTeam.version,
      p_athlete_id: athleteId(men[17]),
      p_role: "player",
      p_position: "ST",
    });
    mainExpectedAthleteIds.add(athleteId(men[17]));
    roster = await trackExpectedRoster(mainTeam.id, mainExpectedAthleteIds);
    expectRoleCounts(roster);
    mainTeam = await currentTeam(mainTeam.id);
    const coach = roster.find((row) => row.team_role === "coach")!;
    await authenticatedRpcExpectFailure(men[19], "remove_football_roster_member", {
      p_team_id: mainTeam.id,
      p_expected_team_version: mainTeam.version,
      p_member_kind: "participant",
      p_member_id: coach.entry_id,
    }, 403);

    const womenSearch = await authenticatedRpc<unknown[]>(men[0], "search_football_roster_candidates", {
      p_tournament_id: tournamentId,
      p_search: athletes("female")[0].displayName,
      p_after_athlete_id: null,
      p_page_size: 20,
    });
    expect(womenSearch).toEqual([]);
    expect(await serviceCount("team_invites", `tournament_id=eq.${tournamentId}`)).toBe(0);
  });

  test("rolls back invalid registration and covers Player and Coach creators in isolation", async () => {
    const men = athletes("male");
    const tournamentId = environment.tournamentIds.footballMale;
    const failedTeamName = `${environment.runPrefix}atomic-failure`;
    const duplicate = athleteId(men[1]);
    await authenticatedRpcExpectFailure(men[18], "register_football_team", {
      p_tournament_id: tournamentId,
      p_team_name: failedTeamName,
      p_creator_role: "manager",
      p_creator_position: null,
      p_selections: Array.from({ length: 15 }, (_, index) => ({
        athlete_id: index < 2 ? duplicate : athleteId(men[index]),
        role: index < 14 ? "player" : "coach",
        position: index < 14 ? (index === 0 ? "GK" : "CM") : null,
      })),
    });
    expect(await serviceSelect("tournament_teams", `tournament_id=eq.${tournamentId}&name=eq.${encodeURIComponent(failedTeamName)}&select=id`)).toHaveLength(0);

    await cleanupCurrentFootballMutation();

    const playerTeam = await registerCompleteTeamRpc(men[0], "player", `${environment.runPrefix}player-creator`);
    let roster = await trackExpectedRoster(playerTeam.id, expectedActiveRosterAthleteIds(men[0], "player"));
    expectRoleCounts(roster);
    await authenticatedRpc(men[0], "unregister_from_tournament", { p_tournament_id: tournamentId });
    const ownerState = await authenticatedRpc<Record<string, unknown>>(men[0], "get_registration_state", { p_tournament_id: tournamentId });
    expect(ownerState).toMatchObject({ registered: true, mode: "free_agent", managed_team_id: playerTeam.id });
    const playerTeamCurrent = await currentTeam(playerTeam.id);
    await authenticatedRpc(men[15], "fill_football_roster_vacancy", {
      p_team_id: playerTeam.id,
      p_expected_team_version: playerTeamCurrent.version,
      p_athlete_id: athleteId(men[16]),
      p_role: "player",
      p_position: "GK",
    });
    const playerExpected = expectedActiveRosterAthleteIds(men[0], "player");
    playerExpected.delete(athleteId(men[0]));
    playerExpected.add(athleteId(men[16]));
    roster = await trackExpectedRoster(playerTeam.id, playerExpected);
    expectRoleCounts(roster);
    await cleanupCurrentFootballMutation();

    const coachTeam = await registerCompleteTeamRpc(men[14], "coach", `${environment.runPrefix}coach-creator`);
    roster = await trackExpectedRoster(coachTeam.id, expectedActiveRosterAthleteIds(men[14], "coach"));
    expectRoleCounts(roster);
    expect(await serviceCount("team_invites", `team_id=eq.${coachTeam.id}`)).toBe(0);
    await cleanupCurrentFootballMutation();
  });
});

function athletes(gender: "male" | "female") {
  return environment.athletes.filter((athlete) => athlete.gender === gender);
}

function athleteId(athlete: Pick<MutationAthlete, "email"> | { email: string }) {
  return activeAthletes.get(athlete.email)?.id ?? inactiveAthletes.get(athlete.email)?.id ?? "";
}

function trackTeam(teamId: string) {
  trackedTeamIds.add(teamId);
  liveTeamIds.add(teamId);
}

async function rosterForTeam(teamId: string): Promise<RosterRow[]> {
  const rows = await authenticatedRpc<RosterRow[]>(athletes("male")[0], "get_tournament_roster", {
    p_tournament_id: environment.tournamentIds.footballMale,
  });
  return rows.filter((row) => row.team_id === teamId);
}

async function trackExpectedRoster(teamId: string, expectedAthleteIds: Set<string>): Promise<RosterRow[]> {
  const rows = (await authenticatedRpc<RosterRow[]>(athletes("male")[0], "get_tournament_roster", {
    p_tournament_id: environment.tournamentIds.footballMale,
  })).filter((row) => row.team_id === teamId);
  expect(new Set(rows.map(({ athlete_id }) => athlete_id))).toEqual(expectedAthleteIds);
  for (const row of rows) {
    if (row.entry_kind === "participant") {
      trackedParticipantIds.add(row.entry_id);
      liveParticipantIds.add(row.entry_id);
    } else {
      trackedReservationIds.add(row.entry_id);
      liveReservationIds.add(row.entry_id);
    }
  }
  return rows;
}

function expectRoleCounts(rows: RosterRow[]) {
  expect(rows.filter(({ team_role }) => team_role === "starter" || team_role === "substitute")).toHaveLength(14);
  expect(rows.filter(({ team_role }) => team_role === "coach")).toHaveLength(1);
  expect(rows.filter(({ team_role }) => team_role === "manager")).toHaveLength(1);
  expect(rows.some(({ team_role, position }) => ["starter", "substitute"].includes(team_role) && position === "GK")).toBe(true);
}

async function clearSession(page: Page) {
  await page.goto("/login");
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("fawz-lang", "en"); });
  await page.context().clearCookies();
  await page.reload();
}

async function signIn(page: Page, athlete: MutationAthlete) {
  await clearSession(page);
  await page.getByLabel(/البريد الإلكتروني|Email/i).fill(athlete.email);
  await page.getByLabel(/كلمة المرور|Password/i).fill(athlete.password);
  await page.getByRole("button", { name: /تسجيل الدخول|Sign in/i }).click();
  await expect(page).toHaveURL(/\/(home|onboarding)/);
  if (page.url().endsWith("/onboarding")) throw new Error("Disposable active accounts must complete onboarding before mutation E2E");
}

async function signInAdmin(page: Page) {
  await signIn(page, { ...environment.admin, gender: "male", displayName: "admin" });
}

async function registerCompleteTeamThroughUi(page: Page, input: {
  creator: MutationAthlete;
  creatorRole: "manager";
  teamName: string;
  players: Array<{ athlete: { email: string; displayName: string }; position: string }>;
  coach: MutationAthlete;
}) {
  await signIn(page, input.creator);
  await page.goto(`/tournaments/${environment.tournamentIds.footballMale}`);
  await page.getByRole("button", { name: /أنشئ فريقاً|Create a team/i }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(/اسم الفريق|Team name/i).fill(input.teamName);
  await sheet.getByRole("radio", { name: /مدير|Manager/i }).click();
  await expect(sheet.getByText(/Players remaining 14.*Coach 1.*Manager 0|المتبقي.*14/i)).toBeVisible();
  await sheet.getByRole("button", { name: /التالي|Next/i }).click();
  for (const { athlete, position } of input.players) {
    const search = sheet.getByRole("searchbox", { name: /ابحث عن لاعب|Search athletes/i });
    await search.fill(athlete.displayName);
    const candidate = sheet.locator("article").filter({ hasText: athlete.displayName }).last();
    await expect(candidate).toBeVisible();
    if (athlete.email === environment.inactiveAthletes[0].email) {
      await expect(candidate.getByText(/Account not activated yet|الحساب لم يُفعّل بعد/i)).toBeVisible();
    }
    await candidate.getByLabel(new RegExp(`Position for ${escapeRegex(athlete.displayName)}|مركز`)).selectOption(position);
    await candidate.getByRole("button", { name: new RegExp(`Add ${escapeRegex(athlete.displayName)}|إضافة`) }).click();
  }
  await sheet.getByRole("button", { name: /التالي|Next/i }).click();
  const staffSearch = sheet.getByRole("searchbox", { name: /ابحث عن لاعب|Search athletes/i });
  await staffSearch.fill(input.coach.displayName);
  const coach = sheet.locator("article").filter({ hasText: input.coach.displayName }).last();
  await expect(coach).toBeVisible();
  await coach.getByRole("button", { name: new RegExp(`Add ${escapeRegex(input.coach.displayName)}|إضافة`) }).click();
  const submit = sheet.getByRole("button", { name: /تسجيل الفريق|Register team/i });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText(input.teamName, { exact: true }).first()).toBeVisible();
}

async function openAdminFootball(page: Page): Promise<Locator> {
  await page.goto("/admin/tournaments");
  const article = page.locator("article")
    .filter({ hasText: /بطولة كرة القدم|Football Tournament/i })
    .filter({ hasText: /رجال|Men/i })
    .first();
  await expect(article).toBeVisible();
  await article.locator("button[aria-expanded]").click();
  await expect(article.getByRole("tab", { name: /نظرة عامة|Overview/i })).toBeVisible();
  return article;
}

async function currentTeam(teamId: string): Promise<Team> {
  const teams = await serviceSelect<Team>("tournament_teams", `id=eq.${teamId}&select=id,name,owner_user_id,version`);
  expect(teams).toHaveLength(1);
  return teams[0];
}

async function participantRowsFor(athlete: MutationAthlete) {
  return serviceSelect<Record<string, unknown>>(
    "tournament_participants",
    `tournament_id=eq.${environment.tournamentIds.footballMale}&user_id=eq.${activeProfiles.get(athlete.email)!.id}&select=id,team_id,is_free_agent,position`,
  );
}

async function participantFor(athlete: MutationAthlete) {
  const rows = await participantRowsFor(athlete);
  expect(rows).toHaveLength(1);
  return rows[0] as { id: string; team_id: string | null; is_free_agent: boolean; position: string | null };
}

function activeRosterSelections(_actor: MutationAthlete, role: "player" | "coach") {
  const men = athletes("male");
  if (role === "player") {
    return [
      ...men.slice(1, 14).map((athlete, index) => ({ athlete_id: athleteId(athlete), role: "player", position: footballPositions[(index + 1) % footballPositions.length] })),
      { athlete_id: athleteId(men[14]), role: "coach", position: null },
      { athlete_id: athleteId(men[15]), role: "manager", position: null },
    ];
  }
  return [
    ...men.slice(0, 14).map((athlete, index) => ({ athlete_id: athleteId(athlete), role: "player", position: footballPositions[index % footballPositions.length] })),
    { athlete_id: athleteId(men[15]), role: "manager", position: null },
  ];
}

function expectedActiveRosterAthleteIds(actor: MutationAthlete, role: "player" | "coach") {
  return new Set([athleteId(actor), ...activeRosterSelections(actor, role).map(({ athlete_id }) => athlete_id)]);
}

async function registerCompleteTeamRpc(actor: MutationAthlete, role: "player" | "coach", teamName: string) {
  const result = await authenticatedRpc<{ team: Team }>(actor, "register_football_team", {
    p_tournament_id: environment.tournamentIds.footballMale,
    p_team_name: teamName,
    p_creator_role: role,
    p_creator_position: role === "player" ? "GK" : null,
    p_selections: activeRosterSelections(actor, role),
  });
  trackTeam(result.team.id);
  return result.team;
}

async function createTemporaryActivationUser(email: string, displayName: string) {
  const password = `E2E-only-${crypto.randomUUID()}-A1!`;
  const response = await serviceAuthRequest("/auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name_en: displayName } }),
  });
  const body = await response.json() as { id?: string; user?: { id?: string } };
  const id = body.id ?? body.user?.id;
  if (!id) throw new Error("Disposable activation user response omitted its ID");
  trackedTemporaryUserIds.add(id);
  liveTemporaryUserIds.add(id);
  return id;
}

async function authenticatedRpc<T = unknown>(athlete: MutationAthlete, functionName: string, body: Record<string, unknown>): Promise<T> {
  const token = await passwordToken(athlete);
  const response = await fetch(new URL(`/rest/v1/rpc/${functionName}`, environment.supabaseUrl), {
    method: "POST",
    headers: {
      apikey: environment.serviceRoleKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Disposable authenticated RPC failed (${functionName} ${response.status})`);
  return await response.json() as T;
}

async function authenticatedRpcExpectFailure(athlete: MutationAthlete, functionName: string, body: Record<string, unknown>, status?: number) {
  const token = await passwordToken(athlete);
  const response = await fetch(new URL(`/rest/v1/rpc/${functionName}`, environment.supabaseUrl), {
    method: "POST",
    headers: { apikey: environment.serviceRoleKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.ok, `${functionName} must fail atomically`).toBe(false);
  if (status) expect(response.status).toBe(status);
}

async function passwordToken(athlete: MutationAthlete) {
  const response = await fetch(new URL("/auth/v1/token?grant_type=password", environment.supabaseUrl), {
    method: "POST",
    headers: { apikey: environment.serviceRoleKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: athlete.email, password: athlete.password }),
  });
  if (!response.ok) throw new Error(`Disposable password grant failed (${response.status})`);
  const body = await response.json() as { access_token?: string };
  if (!body.access_token) throw new Error("Disposable password grant omitted its token");
  return body.access_token;
}

async function serviceSelect<T>(table: string, query: string): Promise<T[]> {
  const response = await serviceRequest(`/rest/v1/${table}?${query}`, { method: "GET" });
  return await response.json() as T[];
}

async function serviceInsert<T>(table: string, body: Record<string, unknown>): Promise<T[]> {
  const response = await serviceRequest(`/rest/v1/${table}`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  return await response.json() as T[];
}

async function servicePatch(table: string, query: string, body: Record<string, unknown>) {
  await serviceRequest(`/rest/v1/${table}?${query}`, { method: "PATCH", body: JSON.stringify(body) });
}

async function serviceDelete(table: string, query: string) {
  await serviceRequest(`/rest/v1/${table}?${query}`, { method: "DELETE" });
}

async function serviceCount(table: string, query: string) {
  const response = await serviceRequest(`/rest/v1/${table}?${query}&select=id`, { method: "HEAD", headers: { Prefer: "count=exact" } });
  const count = Number(response.headers.get("content-range")?.split("/").at(-1));
  if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Disposable count unavailable for ${table}`);
  return count;
}

async function serviceRequest(path: string, init: RequestInit) {
  const response = await fetch(new URL(path, environment.supabaseUrl), {
    ...init,
    headers: {
      apikey: environment.serviceRoleKey,
      Authorization: `Bearer ${environment.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`Disposable service operation failed (${init.method ?? "GET"} ${path.split("?")[0]} ${response.status})`);
  return response;
}

async function serviceAuthRequest(path: string, init: RequestInit) {
  const response = await fetch(new URL(path, environment.supabaseUrl), {
    ...init,
    headers: {
      apikey: environment.serviceRoleKey,
      Authorization: `Bearer ${environment.serviceRoleKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`Disposable auth operation failed (${init.method ?? "GET"} ${path} ${response.status})`);
  return response;
}

async function cleanupCurrentFootballMutation() {
  if (!environment) return;
  const tournamentId = environment.tournamentIds.footballMale;
  const currentTeams = await serviceSelect<{ id: string; name: string }>("tournament_teams", `tournament_id=eq.${tournamentId}&select=id,name`);
  const unexpected = currentTeams.filter(({ id, name }) => !baselineTeamIds.has(id) && (!liveTeamIds.has(id) || !name.startsWith(environment.runPrefix)));
  if (unexpected.length) throw new Error("Cleanup refused: Football contains an untracked non-prefixed mutation team");
  requireOnlyTrackedIds(currentTeams.filter(({ id }) => liveTeamIds.has(id)).map(({ id }) => id), liveTeamIds, "team");
  if (await serviceCount("team_invites", `tournament_id=eq.${tournamentId}`)) {
    throw new Error("Cleanup refused: Football contains an untracked team invitation");
  }

  if (createdMatchId) {
    const matches = await serviceSelect<{ id: string }>("tournament_matches", `tournament_id=eq.${tournamentId}&select=id`);
    const nonBaseline = matches.map(({ id }) => id);
    requireOnlyTrackedIds(nonBaseline, [createdMatchId], "match");
    for (const table of ["match_result_history", "match_events", "match_attendance", "match_lineups", "match_lineup_publications"]) {
      await serviceDelete(table, `match_id=eq.${createdMatchId}`);
    }
    await serviceDelete("tournament_matches", `id=eq.${createdMatchId}`);
    createdMatchId = null;
  }

  const configuredUserIds = environment.athletes.map((athlete) => activeProfiles.get(athlete.email)!.id);
  if (liveTemporaryUserIds.size) configuredUserIds.push(...liveTemporaryUserIds);
  const currentParticipants = await serviceSelect<{ id: string }>(
    "tournament_participants",
    `tournament_id=eq.${tournamentId}&user_id=in.(${configuredUserIds.join(",")})&select=id`,
  );
  requireOnlyTrackedIds(currentParticipants.map(({ id }) => id), liveParticipantIds, "participant");
  if (liveParticipantIds.size) await serviceDelete("tournament_participants", `id=in.(${[...liveParticipantIds].join(",")})`);
  liveParticipantIds.clear();

  const currentReservations = await serviceSelect<{ id: string }>("tournament_roster_reservations", `tournament_id=eq.${tournamentId}&select=id`);
  if (currentReservations.some(({ id }) => !baselineReservationIds.has(id) && !liveReservationIds.has(id))) {
    throw new Error("Cleanup refused: Football contains an untracked reservation");
  }
  const ownedReservations = currentReservations.filter(({ id }) => !baselineReservationIds.has(id)).map(({ id }) => id);
  requireOnlyTrackedIds(ownedReservations, liveReservationIds, "reservation");
  if (liveReservationIds.size) await serviceDelete("tournament_roster_reservations", `id=in.(${[...liveReservationIds].join(",")})`);
  liveReservationIds.clear();

  if (liveTeamIds.size) await serviceDelete("tournament_teams", `id=in.(${[...liveTeamIds].join(",")})`);
  liveTeamIds.clear();
  mainTeam = null;
  mainExpectedAthleteIds.clear();
}

async function cleanupInactiveAccountsAndAthletes() {
  for (const id of [...liveTemporaryUserIds]) {
    await serviceAuthRequest(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
    liveTemporaryUserIds.delete(id);
  }
  const rows: Array<{ id: string; email: string; gender: "male"; displayName: string }> = [];
  for (const inactive of environment.inactiveAthletes) {
    const matches = await serviceSelect<ImportedAthlete>("invited_guests", `email=eq.${encodeURIComponent(inactive.email)}&select=id,email,full_name_en,gender`);
    expect(matches).toHaveLength(1);
    rows.push({ id: matches[0].id, email: matches[0].email, gender: "male", displayName: matches[0].full_name_en ?? "" });
  }
  const ids = requireScopedInactiveAthleteRows(rows, environment.inactiveAthletes, environment.runPrefix);
  requireOnlyTrackedIds(ids, trackedImportedAthleteIds, "imported athlete");
  if (ids.length) await serviceDelete("invited_guests", `id=in.(${ids.join(",")})`);
}

async function proveClean() {
  const remainingParticipants: string[] = [];
  // Query each captured ID independently so a free-agent row cannot hide behind
  // team-scoped cleanup evidence or a grouped filter mistake.
  for (const id of trackedParticipantIds) {
    const rows = await serviceSelect<{ id: string }>(
      "tournament_participants",
      `id=eq.${id}&select=id`,
    );
    expect(rows, `tracked participant ${id} must be absent after cleanup`).toHaveLength(0);
    remainingParticipants.push(...rows.map((row) => row.id));
  }
  const remainingReservations = trackedReservationIds.size
    ? await serviceSelect<{ id: string }>("tournament_roster_reservations", `id=in.(${[...trackedReservationIds].join(",")})&select=id`)
    : [];
  const remainingImported = trackedImportedAthleteIds.size
    ? await serviceSelect<{ id: string }>("invited_guests", `id=in.(${[...trackedImportedAthleteIds].join(",")})&select=id`)
    : [];
  const remainingUsers: string[] = [];
  for (const id of trackedTemporaryUserIds) {
    const response = await fetch(new URL(`/auth/v1/admin/users/${id}`, environment.supabaseUrl), {
      headers: { apikey: environment.serviceRoleKey, Authorization: `Bearer ${environment.serviceRoleKey}` },
    });
    if (response.ok) remainingUsers.push(id);
    else expect(response.status).toBe(404);
  }
  requireCleanupAbsent({
    participantIds: [...trackedParticipantIds],
    reservationIds: [...trackedReservationIds],
    temporaryUserIds: [...trackedTemporaryUserIds],
    importedAthleteIds: [...trackedImportedAthleteIds],
  }, {
    participantIds: remainingParticipants,
    reservationIds: remainingReservations.map(({ id }) => id),
    temporaryUserIds: remainingUsers,
    importedAthleteIds: remainingImported.map(({ id }) => id),
  });
  expect(await serviceCount("tournament_matches", `tournament_id=eq.${environment.tournamentIds.footballMale}`)).toBe(0);
  expect(await serviceCount("team_invites", `tournament_id=eq.${environment.tournamentIds.footballMale}`)).toBe(0);
  const remainingTeams = await serviceSelect<{ id: string }>("tournament_teams", `tournament_id=eq.${environment.tournamentIds.footballMale}&select=id`);
  expect(new Set(remainingTeams.map(({ id }) => id))).toEqual(baselineTeamIds);
  const remainingBaselineReservations = await serviceSelect<{ id: string }>("tournament_roster_reservations", `tournament_id=eq.${environment.tournamentIds.footballMale}&select=id`);
  expect(new Set(remainingBaselineReservations.map(({ id }) => id))).toEqual(baselineReservationIds);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
