import { describe, expect, it, vi } from "vitest";
import { createTournamentCommands } from "./commands";

const match = {
  id: "11111111-1111-4111-8111-111111111111",
  tournament_id: "22222222-2222-4222-8222-222222222222",
  status: "live",
  stage: "final",
  version: 3,
  result_revision: 0,
  result_payload: null,
  scheduled_at: "2026-07-17T12:00:00.000Z",
  venue: "Court 1",
  venue_address: null,
  venue_lat: null,
  venue_lng: null,
  notes: null,
  participant_a_id: "33333333-3333-4333-8333-333333333333",
  participant_b_id: "44444444-4444-4444-8444-444444444444",
  winner_id: null,
  is_live: true,
  minute: 1,
  current_period: "1",
};

describe("tournament commands", () => {
  it("submits one exact result RPC and parses its row", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: match, error: null });
    const commands = createTournamentCommands({ rpc });
    await expect(commands.submitMatchResult({
      matchId: match.id,
      expectedVersion: 3,
      result: { schema_version: 1, kind: "aggregate", home: 2, away: 1 },
    })).resolves.toMatchObject({ id: match.id, status: "live" });
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("admin_submit_match_result", {
      p_match_id: match.id,
      p_expected_version: 3,
      p_result_payload: { schema_version: 1, kind: "aggregate", home: 2, away: 1 },
    });
  });

  it("maps stable RPC failures without returning ad-hoc error objects", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "FAWZ_STALE_VERSION" } });
    const commands = createTournamentCommands({ rpc });
    await expect(commands.transitionMatch({
      matchId: match.id,
      expectedVersion: 2,
      toStatus: "live",
      reason: null,
      currentMinute: 0,
      currentPeriod: "1",
    })).rejects.toMatchObject({ code: "STALE_VERSION", retryable: true });
  });
});
