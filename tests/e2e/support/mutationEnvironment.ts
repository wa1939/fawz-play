import type { Page } from "@playwright/test";

export const productionTournamentHost = "fawz.example.invalid";
export const productionTournamentHostAliases = [
  "preview.fawz.example.invalid",
  "legacy.fawz.example.invalid",
  "www.legacy.fawz.example.invalid",
] as const;
export const productionSupabaseProjectRef = "fawzproduction000000";

export type MutationEnvironmentInput = Record<string, string | undefined>;

export const tournamentIdKeys = [
  "footballMale",
  "padelMale",
  "padelFemale",
  "tennisMale",
  "tennisFemale",
  "tableTennisFemale",
  "volleyballMale",
  "cricketMale",
  "fifaMale",
  "fifaFemale",
  "tekkenMale",
  "tekkenFemale",
] as const;

export type TournamentIdKey = typeof tournamentIdKeys[number];
export type MutationTournamentIds = Record<TournamentIdKey, string>;
export type MutationAthlete = { email: string; password: string; gender: "male" | "female"; displayName: string };
export type MutationInactiveAthlete = { email: string; gender: "male"; displayName: string };

export type MutationEnvironment = {
  baseUrl: URL;
  admin: { email: string; password: string };
  athletes: MutationAthlete[];
  inactiveAthletes: MutationInactiveAthlete[];
  tournamentIds: MutationTournamentIds;
  runPrefix: string;
  footballOpponentTeamName: string;
  supabaseUrl: URL;
  supabaseProjectRef: string;
  serviceRoleKey: string;
  summary: {
    baseHost: string;
    runPrefix: string;
    tournamentCount: number;
    athleteCount: number;
    inactiveAthleteCount: number;
  };
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const supabaseProjectRefPattern = /^[a-z0-9]{20}$/;
const productionTournamentHosts = new Set([
  productionTournamentHost,
  ...productionTournamentHostAliases,
]);

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.+$/, "");
}

function isProductionTournamentHost(hostname: string): boolean {
  const normalized = normalizeHost(hostname);
  return productionTournamentHosts.has(normalized)
    || (normalized.endsWith(".fawz.example.invalid"));
}

export function assertMutationBackendRequestUrl(
  requestUrl: string,
  expectedProjectRef: string,
): void {
  const url = parseUrl(requestUrl, "Browser Supabase request URL");
  const host = normalizeHost(url.hostname);
  const actualProjectRef = host.endsWith(".supabase.co")
    ? host.slice(0, -".supabase.co".length)
    : "";
  if (actualProjectRef !== expectedProjectRef || actualProjectRef === productionSupabaseProjectRef) {
    throw new Error("Browser app Supabase project mismatch");
  }
}

export async function assertMutationBrowserBackendBinding(
  page: Page,
  environment: Pick<MutationEnvironment, "supabaseProjectRef">,
): Promise<void> {
  const supabasePattern = "https://*.supabase.co/**";
  await page.route(supabasePattern, async (route) => {
    await route.abort("blockedbyclient");
  });
  try {
    await page.goto("/login");
    await page.getByLabel(/البريد الإلكتروني|Email/i).fill("binding-probe@example.invalid");
    await page.getByLabel(/كلمة المرور|Password/i).fill("not-a-real-binding-probe-password");
    const requestPromise = page.waitForRequest(supabasePattern, { timeout: 10_000 });
    await page.getByRole("button", { name: /تسجيل الدخول|Sign in/i }).click();
    const request = await requestPromise;
    assertMutationBackendRequestUrl(request.url(), environment.supabaseProjectRef);
  } finally {
    await page.unroute(supabasePattern);
  }
}

function required(input: MutationEnvironmentInput, name: string): string {
  const value = input[name]?.trim();
  if (!value) throw new Error(`${name} is required for mutation E2E`);
  return value;
}

function parseUrl(value: string, name: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute http(s) URL`);
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an absolute http(s) URL without embedded credentials`);
  }
  return url;
}

function parseJson(value: string, name: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`${name} must be valid JSON`);
  }
}

function parseTournamentIds(value: string): MutationTournamentIds {
  const parsed = parseJson(value, "E2E_MUTATION_TOURNAMENT_IDS_JSON");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("E2E_MUTATION_TOURNAMENT_IDS_JSON must be an object");
  }
  const record = parsed as Record<string, unknown>;
  const tournamentIds = {} as MutationTournamentIds;
  for (const key of tournamentIdKeys) {
    if (typeof record[key] !== "string" || !uuidPattern.test(record[key])) {
      throw new Error(`E2E_MUTATION_TOURNAMENT_IDS_JSON.${key} must be an explicit UUID`);
    }
    tournamentIds[key] = record[key];
  }
  if (Object.keys(record).some((key) => !tournamentIdKeys.includes(key as TournamentIdKey))) {
    throw new Error("E2E_MUTATION_TOURNAMENT_IDS_JSON contains an unknown tournament key");
  }
  if (new Set(Object.values(tournamentIds)).size !== tournamentIdKeys.length) {
    throw new Error("Tournament IDs must be unique");
  }
  return tournamentIds;
}

function parseAthletes(value: string, runPrefix: string): MutationAthlete[] {
  const parsed = parseJson(value, "E2E_MUTATION_ATHLETES_JSON");
  if (!Array.isArray(parsed)) throw new Error("E2E_MUTATION_ATHLETES_JSON must be an array");
  const athletes = parsed.map((row, index): MutationAthlete => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}] must be an object`);
    }
    const record = row as Record<string, unknown>;
    if (Object.keys(record).some((key) => !["email", "password", "gender", "displayName"].includes(key))) {
      throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}] contains an unknown field`);
    }
    const email = typeof record.email === "string" ? record.email.trim().toLowerCase() : "";
    const password = typeof record.password === "string" ? record.password : "";
    const gender = record.gender;
    const displayName = typeof record.displayName === "string" ? record.displayName.trim() : "";
    if (!emailPattern.test(email)) throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}].email is invalid`);
    if (!password) throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}].password is required`);
    if (gender !== "male" && gender !== "female") throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}].gender is invalid`);
    if (!displayName.startsWith(runPrefix)) {
      throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}].displayName must start with E2E_MUTATION_RUN_PREFIX`);
    }
    if (!email.startsWith(runPrefix.toLowerCase())) {
      throw new Error(`E2E_MUTATION_ATHLETES_JSON[${index}].email must start with E2E_MUTATION_RUN_PREFIX`);
    }
    return { email, password, gender, displayName };
  });
  if (new Set(athletes.map((athlete) => athlete.email)).size !== athletes.length) {
    throw new Error("Athlete emails must be unique");
  }
  if (athletes.filter((athlete) => athlete.gender === "male").length < 20
      || athletes.filter((athlete) => athlete.gender === "female").length < 2) {
    throw new Error("E2E_MUTATION_ATHLETES_JSON requires at least 20 male and 2 female disposable accounts");
  }
  return athletes;
}

function parseInactiveAthletes(value: string, runPrefix: string): MutationInactiveAthlete[] {
  const parsed = parseJson(value, "E2E_MUTATION_INACTIVE_ATHLETES_JSON");
  if (!Array.isArray(parsed)) throw new Error("E2E_MUTATION_INACTIVE_ATHLETES_JSON must be an array");
  if (parsed.length < 1) {
    throw new Error("E2E_MUTATION_INACTIVE_ATHLETES_JSON requires at least one inactive male imported athlete");
  }
  const athletes = parsed.map((row, index): MutationInactiveAthlete => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}] must be an object`);
    }
    const record = row as Record<string, unknown>;
    if (Object.keys(record).some((key) => !["email", "gender", "displayName"].includes(key))) {
      throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}] contains an unknown field`);
    }
    const email = typeof record.email === "string" ? record.email.trim().toLowerCase() : "";
    const displayName = typeof record.displayName === "string" ? record.displayName.trim() : "";
    if (!emailPattern.test(email)) throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}].email is invalid`);
    if (record.gender !== "male") throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}].gender must be male`);
    if (!email.startsWith(runPrefix.toLowerCase())) {
      throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}].email must start with E2E_MUTATION_RUN_PREFIX`);
    }
    if (!displayName.startsWith(runPrefix)) {
      throw new Error(`E2E_MUTATION_INACTIVE_ATHLETES_JSON[${index}].displayName must start with E2E_MUTATION_RUN_PREFIX`);
    }
    return { email, gender: "male", displayName };
  });
  if (new Set(athletes.map(({ email }) => email)).size !== athletes.length) {
    throw new Error("Inactive athlete emails must be unique");
  }
  return athletes;
}

export function parseMutationEnvironment(input: MutationEnvironmentInput): MutationEnvironment {
  if (input.RUN_TOURNAMENT_MUTATION_E2E !== "1") {
    throw new Error("RUN_TOURNAMENT_MUTATION_E2E=1 is required");
  }

  // Check the target before reading any secret-bearing configuration so a
  // production typo fails at the earliest possible point.
  const baseUrl = parseUrl(required(input, "PLAYWRIGHT_BASE_URL"), "PLAYWRIGHT_BASE_URL");
  const baseHost = normalizeHost(baseUrl.hostname);
  if (isProductionTournamentHost(baseHost)) {
    throw new Error("Mutation E2E is forbidden on production");
  }
  if (localHosts.has(baseHost) && input.E2E_MUTATION_ALLOW_LOCALHOST !== "1") {
    throw new Error("Set E2E_MUTATION_ALLOW_LOCALHOST=1 when localhost is intentionally disposable");
  }
  if (!localHosts.has(baseHost) && baseUrl.protocol !== "https:") {
    throw new Error("Remote mutation E2E requires an HTTPS PLAYWRIGHT_BASE_URL");
  }

  // Bind service-role access to an explicit disposable Supabase project before
  // reading athlete, admin, or service-role secrets.
  const supabaseProjectRef = required(input, "E2E_MUTATION_SUPABASE_PROJECT_REF").toLowerCase();
  const supabaseUrl = parseUrl(required(input, "E2E_MUTATION_SUPABASE_URL"), "E2E_MUTATION_SUPABASE_URL");
  const supabaseHost = normalizeHost(supabaseUrl.hostname);
  const urlProjectRef = supabaseHost.endsWith(".supabase.co")
    ? supabaseHost.slice(0, -".supabase.co".length)
    : "";
  if (supabaseProjectRef === productionSupabaseProjectRef || urlProjectRef === productionSupabaseProjectRef) {
    throw new Error("Mutation E2E is forbidden on the production Supabase project");
  }
  if (!supabaseProjectRefPattern.test(supabaseProjectRef)) {
    throw new Error("E2E_MUTATION_SUPABASE_PROJECT_REF must be a 20-character Supabase project ref");
  }
  if (supabaseUrl.protocol !== "https:" || supabaseUrl.port || urlProjectRef !== supabaseProjectRef) {
    throw new Error("E2E_MUTATION_SUPABASE_PROJECT_REF must match E2E_MUTATION_SUPABASE_URL");
  }

  const runPrefix = required(input, "E2E_MUTATION_RUN_PREFIX");
  if (!/^E2E-[A-Za-z0-9][A-Za-z0-9-]{7,47}-$/.test(runPrefix)) {
    throw new Error("E2E_MUTATION_RUN_PREFIX must match E2E-<unique-run-token>- and contain only letters, numbers, and hyphens");
  }

  const tournamentIds = parseTournamentIds(required(input, "E2E_MUTATION_TOURNAMENT_IDS_JSON"));
  const athletes = parseAthletes(required(input, "E2E_MUTATION_ATHLETES_JSON"), runPrefix);
  const inactiveAthletes = parseInactiveAthletes(
    required(input, "E2E_MUTATION_INACTIVE_ATHLETES_JSON"),
    runPrefix,
  );
  const activeEmails = new Set(athletes.map(({ email }) => email));
  if (inactiveAthletes.some(({ email }) => activeEmails.has(email))) {
    throw new Error("Active and inactive athlete emails must be unique");
  }
  const footballOpponentTeamName = required(input, "E2E_MUTATION_FOOTBALL_OPPONENT_TEAM_NAME");
  if (!footballOpponentTeamName.startsWith(runPrefix)) {
    throw new Error("E2E_MUTATION_FOOTBALL_OPPONENT_TEAM_NAME must start with E2E_MUTATION_RUN_PREFIX");
  }
  const serviceRoleKey = required(input, "E2E_MUTATION_SERVICE_ROLE_KEY");
  const admin = {
    email: required(input, "E2E_MUTATION_ADMIN_EMAIL").toLowerCase(),
    password: required(input, "E2E_MUTATION_ADMIN_PASSWORD"),
  };
  if (!emailPattern.test(admin.email)) throw new Error("E2E_MUTATION_ADMIN_EMAIL is invalid");

  return {
    baseUrl,
    admin,
    athletes,
    inactiveAthletes,
    tournamentIds,
    runPrefix,
    footballOpponentTeamName,
    supabaseUrl,
    supabaseProjectRef,
    serviceRoleKey,
    summary: {
      baseHost,
      runPrefix,
      tournamentCount: tournamentIdKeys.length,
      athleteCount: athletes.length,
      inactiveAthleteCount: inactiveAthletes.length,
    },
  };
}
