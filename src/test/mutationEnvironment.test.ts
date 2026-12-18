import { describe, expect, it } from "vitest";
import * as mutationEnvironmentModule from "../../tests/e2e/support/mutationEnvironment";
import {
  parseMutationEnvironment,
  productionSupabaseProjectRef,
  productionTournamentHost,
  productionTournamentHostAliases,
  type MutationEnvironmentInput,
} from "../../tests/e2e/support/mutationEnvironment";

const tournamentIds = {
  footballMale: "00000000-0000-4000-8000-000000000001",
  padelMale: "00000000-0000-4000-8000-000000000002",
  padelFemale: "00000000-0000-4000-8000-000000000003",
  tennisMale: "00000000-0000-4000-8000-000000000004",
  tennisFemale: "00000000-0000-4000-8000-000000000005",
  tableTennisFemale: "00000000-0000-4000-8000-000000000006",
  volleyballMale: "00000000-0000-4000-8000-000000000007",
  cricketMale: "00000000-0000-4000-8000-000000000008",
  fifaMale: "00000000-0000-4000-8000-000000000009",
  fifaFemale: "00000000-0000-4000-8000-000000000010",
  tekkenMale: "00000000-0000-4000-8000-000000000011",
  tekkenFemale: "00000000-0000-4000-8000-000000000012",
};

const athletes = [
  ...Array.from({ length: 20 }, (_, index) => ({
    email: `e2e-20260718-a1b2c3-male-${index}@example.invalid`,
    password: `not-a-real-secret-${index}`,
    gender: "male",
    displayName: `E2E-20260718-A1B2C3-male-${index}`,
  })),
  ...Array.from({ length: 2 }, (_, index) => ({
    email: `e2e-20260718-a1b2c3-female-${index}@example.invalid`,
    password: `not-a-real-secret-f-${index}`,
    gender: "female",
    displayName: `E2E-20260718-A1B2C3-female-${index}`,
  })),
];

const inactiveAthletes = [{
  email: "e2e-20260718-a1b2c3-inactive-0@example.invalid",
  gender: "male" as const,
  displayName: "E2E-20260718-A1B2C3-inactive-0",
}];

function validInput(overrides: Partial<MutationEnvironmentInput> = {}): MutationEnvironmentInput {
  return {
    RUN_TOURNAMENT_MUTATION_E2E: "1",
    PLAYWRIGHT_BASE_URL: "https://disposable-tournament.example.invalid",
    E2E_MUTATION_ADMIN_EMAIL: "admin@example.invalid",
    E2E_MUTATION_ADMIN_PASSWORD: "not-a-real-secret-admin",
    E2E_MUTATION_ATHLETES_JSON: JSON.stringify(athletes),
    E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify(inactiveAthletes),
    E2E_MUTATION_TOURNAMENT_IDS_JSON: JSON.stringify(tournamentIds),
    E2E_MUTATION_RUN_PREFIX: "E2E-20260718-A1B2C3-",
    E2E_MUTATION_FOOTBALL_OPPONENT_TEAM_NAME: "E2E-20260718-A1B2C3-opponent",
    E2E_MUTATION_SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
    E2E_MUTATION_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
    E2E_MUTATION_SERVICE_ROLE_KEY: "not-a-real-service-role-key",
    ...overrides,
  };
}

describe("parseMutationEnvironment", () => {
  it("rejects the production tournament host before credentials are considered", () => {
    const input = new Proxy<MutationEnvironmentInput>({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: `https://${productionTournamentHost}`,
    }, {
      get(target, property, receiver) {
        if (typeof property === "string" && /(PASSWORD|SERVICE_ROLE_KEY|ATHLETES_JSON)/.test(property)) {
          throw new Error(`secret read: ${property}`);
        }
        return Reflect.get(target, property, receiver);
      },
    });
    expect(() => parseMutationEnvironment(input)).toThrowError("Mutation E2E is forbidden on production");
  });

  it("normalizes and rejects the production tournament host and known aliases", () => {
    expect(() => parseMutationEnvironment({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: `https://${productionTournamentHost.toUpperCase()}.`,
    })).toThrowError("Mutation E2E is forbidden on production");

    expect(() => parseMutationEnvironment({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: `https://${productionTournamentHostAliases[0]}`,
    })).toThrowError("Mutation E2E is forbidden on production");
  });

  it.each([
    "legacy.fawz.example.invalid",
    "www.legacy.fawz.example.invalid",
    "LEGACY.FAWZ.EXAMPLE.INVALID.",
    "WWW.LEGACY.FAWZ.EXAMPLE.INVALID.",
  ])("rejects the retained production domain alias %s", (host) => {
    expect(() => parseMutationEnvironment({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: `https://${host}`,
    })).toThrowError("Mutation E2E is forbidden on production");
  });

  it("rejects the production Supabase project before athlete or admin credentials are considered", () => {
    const productionInput = new Proxy<MutationEnvironmentInput>({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: "https://disposable-tournament.example.invalid",
      E2E_MUTATION_SUPABASE_PROJECT_REF: productionSupabaseProjectRef,
      E2E_MUTATION_SUPABASE_URL: `https://${productionSupabaseProjectRef}.supabase.co`,
    }, {
      get(target, property, receiver) {
        if (typeof property === "string" && /(PASSWORD|SERVICE_ROLE_KEY|ATHLETES_JSON)/.test(property)) {
          throw new Error(`secret read: ${property}`);
        }
        return Reflect.get(target, property, receiver);
      },
    });
    expect(() => parseMutationEnvironment(productionInput)).toThrowError("Mutation E2E is forbidden on the production Supabase project");

    expect(() => parseMutationEnvironment({
      RUN_TOURNAMENT_MUTATION_E2E: "1",
      PLAYWRIGHT_BASE_URL: "https://disposable-tournament.example.invalid",
      E2E_MUTATION_SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      E2E_MUTATION_SUPABASE_URL: `https://${productionSupabaseProjectRef}.supabase.co`,
    })).toThrowError("Mutation E2E is forbidden on the production Supabase project");
  });

  it("requires an explicit disposable Supabase ref that matches the Supabase URL", () => {
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_SUPABASE_PROJECT_REF: undefined })))
      .toThrowError("E2E_MUTATION_SUPABASE_PROJECT_REF is required");
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_SUPABASE_PROJECT_REF: "not-a-project-ref" })))
      .toThrowError("must be a 20-character Supabase project ref");
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_SUPABASE_PROJECT_REF: "qrstabcdefghijklmnop" })))
      .toThrowError("must match E2E_MUTATION_SUPABASE_URL");
  });

  it("requires an explicit base URL when mutation E2E is enabled", () => {
    expect(() => parseMutationEnvironment({ RUN_TOURNAMENT_MUTATION_E2E: "1" }))
      .toThrowError("PLAYWRIGHT_BASE_URL is required");
  });

  it("requires a second opt-in before localhost may be mutated", () => {
    expect(() => parseMutationEnvironment(validInput({ PLAYWRIGHT_BASE_URL: "http://127.0.0.1:4173" })))
      .toThrowError("E2E_MUTATION_ALLOW_LOCALHOST=1");
  });

  it("accepts explicitly intended localhost", () => {
    const parsed = parseMutationEnvironment(validInput({
      PLAYWRIGHT_BASE_URL: "http://localhost:4173",
      E2E_MUTATION_ALLOW_LOCALHOST: "1",
    }));

    expect(parsed.baseUrl.hostname).toBe("localhost");
  });

  it("requires all explicit tournament IDs and refuses duplicate IDs", () => {
    const missing = { ...tournamentIds } as Partial<typeof tournamentIds>;
    delete missing.tekkenFemale;
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_TOURNAMENT_IDS_JSON: JSON.stringify(missing) })))
      .toThrowError("tekkenFemale");

    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_TOURNAMENT_IDS_JSON: JSON.stringify({ ...tournamentIds, tekkenFemale: tournamentIds.fifaFemale }),
    }))).toThrowError("Tournament IDs must be unique");
  });

  it("requires twenty unique active male accounts and two unique active female accounts", () => {
    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_ATHLETES_JSON: JSON.stringify([
        ...athletes.filter((athlete) => athlete.gender === "male").slice(0, 19),
        ...athletes.filter((athlete) => athlete.gender === "female"),
      ]),
    }))).toThrowError("at least 20 male and 2 female");

    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_ATHLETES_JSON: JSON.stringify([...athletes, athletes[0]]),
    }))).toThrowError("Athlete emails must be unique");
  });

  it("requires one or more prefixed inactive male imported athletes", () => {
    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify([]),
    }))).toThrowError("at least one inactive male imported athlete");

    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify([{ ...inactiveAthletes[0], gender: "female" }]),
    }))).toThrowError("gender must be male");

    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify([{ ...inactiveAthletes[0], email: "inactive@example.invalid" }]),
    }))).toThrowError("email must start with E2E_MUTATION_RUN_PREFIX");

    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify([{ ...inactiveAthletes[0], displayName: "Unscoped inactive athlete" }]),
    }))).toThrowError("displayName must start with E2E_MUTATION_RUN_PREFIX");
  });

  it("rejects active and inactive athlete identity overlap", () => {
    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_INACTIVE_ATHLETES_JSON: JSON.stringify([{
        email: athletes[0].email,
        gender: "male",
        displayName: athletes[0].displayName,
      }]),
    }))).toThrowError("Active and inactive athlete emails must be unique");
  });

  it("requires a constrained unique-run prefix and a disposable cleanup credential", () => {
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_RUN_PREFIX: "team" })))
      .toThrowError("E2E_MUTATION_RUN_PREFIX");
    expect(() => parseMutationEnvironment(validInput({ E2E_MUTATION_SERVICE_ROLE_KEY: undefined })))
      .toThrowError("E2E_MUTATION_SERVICE_ROLE_KEY");
  });

  it("requires every disposable athlete identity to carry the unique run prefix", () => {
    const wrongIdentity = athletes.map((athlete, index) => index === 0
      ? { ...athlete, displayName: "Unrelated athlete" }
      : athlete);
    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_ATHLETES_JSON: JSON.stringify(wrongIdentity),
    }))).toThrowError("displayName must start with E2E_MUTATION_RUN_PREFIX");
  });

  it("requires the seeded Football opponent to carry the unique run prefix", () => {
    expect(() => parseMutationEnvironment(validInput({
      E2E_MUTATION_FOOTBALL_OPPONENT_TEAM_NAME: "Existing company team",
    }))).toThrowError("E2E_MUTATION_FOOTBALL_OPPONENT_TEAM_NAME must start with E2E_MUTATION_RUN_PREFIX");
  });

  it("returns normalized configuration without exposing secret fields in its summary", () => {
    const parsed = parseMutationEnvironment(validInput());

    expect(parsed.athletes.filter((athlete) => athlete.gender === "male")).toHaveLength(20);
    expect(parsed.athletes.filter((athlete) => athlete.gender === "female")).toHaveLength(2);
    expect(parsed.inactiveAthletes).toEqual(inactiveAthletes);
    expect(parsed.athletes[0].displayName).toBe("E2E-20260718-A1B2C3-male-0");
    expect(parsed.footballOpponentTeamName).toBe("E2E-20260718-A1B2C3-opponent");
    expect(parsed.summary).toEqual({
      baseHost: "disposable-tournament.example.invalid",
      runPrefix: "E2E-20260718-A1B2C3-",
      tournamentCount: 12,
      athleteCount: 22,
      inactiveAthleteCount: 1,
    });
    expect(JSON.stringify(parsed.summary)).not.toContain("not-a-real-secret");
  });
});

describe("mutation browser backend binding", () => {
  it("rejects an app request routed to a different Supabase project", () => {
    const assertMutationBackendRequestUrl = (
      mutationEnvironmentModule as typeof mutationEnvironmentModule & {
        assertMutationBackendRequestUrl?: (requestUrl: string, expectedProjectRef: string) => void;
      }
    ).assertMutationBackendRequestUrl;

    expect(() => assertMutationBackendRequestUrl?.(
      `https://${productionSupabaseProjectRef}.supabase.co/auth/v1/token`,
      "abcdefghijklmnopqrst",
    )).toThrowError("Browser app Supabase project mismatch");
  });
});
