import { describe, expect, it } from "vitest";
import { normalizePublishedLineupEntry } from "./queries";

const ids = {
  entry: "11111111-1111-4111-8111-111111111111",
  match: "22222222-2222-4222-8222-222222222222",
  team: "33333333-3333-4333-8333-333333333333",
  participant: "44444444-4444-4444-8444-444444444444",
  user: "55555555-5555-4555-8555-555555555555",
};

describe("published lineup query boundary", () => {
  it("removes publication metadata before strict entry validation", () => {
    expect(normalizePublishedLineupEntry({
      id: ids.entry,
      match_id: ids.match,
      team_id: ids.team,
      participant_id: ids.participant,
      user_id: ids.user,
      role: "starter",
      position: "SINGLES",
      shirt_number: null,
      is_captain: true,
      display_name_ar: "لاعب",
      display_name_en: "Player",
      avatar_url: null,
      published_at: "2026-07-17T09:16:23.803969+00:00",
      version: 1,
    })).toEqual(expect.not.objectContaining({ published_at: expect.anything(), version: expect.anything() }));
  });
});
