import { describe, expect, it, vi } from "vitest";
import { fixtureManifestSchema } from "./contracts";
import { createFixtureCommands } from "./fixtureCommands";

const tournamentId = "11111111-1111-4111-8111-111111111111";
const drawId = "22222222-2222-4222-8222-222222222222";
const idempotencyKey = "33333333-3333-4333-8333-333333333333";
const teamA = "44444444-4444-4444-8444-444444444444";
const teamB = "55555555-5555-4555-8555-555555555555";

const manifest = {
  schema_version: 1 as const,
  stage: "league" as const,
  algorithm: "football_circle_v1",
  source_standings_revision: null,
  team_snapshot: [
    { team_id: teamA, entry_kind: "team" as const, pot: 1, group_id: null, team_version: 1, roster_hash: "sha256:a" },
    { team_id: teamB, entry_kind: "team" as const, pot: 2, group_id: null, team_version: 1, roster_hash: "sha256:b" },
  ],
  rounds: [{
    round: 1,
    matches: [{ fixture_key: "league-r1-m1", order: 1, home_team_id: teamA, away_team_id: teamB, best_of: 1 }],
  }],
};

const draw = {
  id: drawId,
  tournament_id: tournamentId,
  revision: 1,
  idempotency_key: idempotencyKey,
  algorithm_version: "football_circle_v1",
  random_seed: "release-seed",
  team_snapshot_hash: "sha256:snapshot",
  source_standings_revision: null,
  fixture_manifest: manifest,
  fairness_summary: {},
  status: "draft",
  created_at: "2026-07-17T00:00:00.000Z",
};

describe("fixture contracts and commands", () => {
  it("strictly parses fixture manifests", () => {
    expect(fixtureManifestSchema.parse(manifest).rounds[0].matches).toHaveLength(1);
    expect(() => fixtureManifestSchema.parse({ ...manifest, winner_id: teamA })).toThrow();
    expect(() => fixtureManifestSchema.parse({
      ...manifest,
      rounds: [{ round: 1, matches: [{ ...manifest.rounds[0].matches[0], home_team_id: teamA, away_team_id: teamA }] }],
    })).toThrow();
    expect(() => fixtureManifestSchema.parse({
      ...manifest,
      rounds: [{ round: 1, matches: [{ ...manifest.rounds[0].matches[0], source_a_key: "previous-winner" }] }],
    })).toThrow();
  });

  it("previews once with exact deterministic arguments", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: draw, error: null });
    const commands = createFixtureCommands({ rpc });
    await expect(commands.previewFixtures({
      tournamentId,
      stage: "league",
      randomSeed: "release-seed",
      idempotencyKey,
      manualManifest: null,
    })).resolves.toMatchObject({ id: drawId, status: "draft" });
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("admin_preview_fixtures", {
      p_tournament_id: tournamentId,
      p_stage: "league",
      p_random_seed: "release-seed",
      p_idempotency_key: idempotencyKey,
      p_manual_manifest: null,
    });
  });

  it("publishes once without transparent retry", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 45, error: null });
    const commands = createFixtureCommands({ rpc });
    await expect(commands.publishFixtureDraw({ fixtureDrawId: drawId, expectedTournamentVersion: 3 })).resolves.toBe(45);
    expect(rpc).toHaveBeenCalledOnce();
  });
});
