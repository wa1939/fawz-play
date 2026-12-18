import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { publishedLineupSchema } from "../api/contracts";
import { MatchLineupView } from "./MatchLineupView";

const ids = { match: "11111111-1111-4111-8111-111111111111", a: "22222222-2222-4222-8222-222222222222", b: "33333333-3333-4333-8333-333333333333", p: "44444444-4444-4444-8444-444444444444", u: "55555555-5555-4555-8555-555555555555", e: "66666666-6666-4666-8666-666666666666" };
describe("MatchLineupView", () => {
  it("distinguishes published and unpublished teams", () => {
    const lineup = publishedLineupSchema.parse({ match_id: ids.match, team_id: ids.a, published_at: "2026-07-17T10:00:00Z", version: 1, entries: [{ id: ids.e, match_id: ids.match, team_id: ids.a, participant_id: ids.p, user_id: ids.u, role: "starter", position: "GK", shirt_number: 1, is_captain: true, display_name_ar: "حارس", display_name_en: "Keeper", avatar_url: null }] });
    render(<MatchLineupView lineups={[lineup]} teams={[{ id: ids.a, name: "A" }, { id: ids.b, name: "B" }]} lang="en" />);
    expect(screen.getByText("Keeper")).toBeInTheDocument();
    expect(screen.getByText("Lineup not published yet")).toBeInTheDocument();
  });
  it("rejects entries from the wrong team", () => {
    expect(() => publishedLineupSchema.parse({ match_id: ids.match, team_id: ids.a, published_at: "2026-07-17T10:00:00Z", version: 1, entries: [{ id: ids.e, match_id: ids.match, team_id: ids.b, participant_id: ids.p, user_id: ids.u, role: "starter", position: null, shirt_number: null, is_captain: false, display_name_ar: null, display_name_en: "Player", avatar_url: null }] })).toThrow();
  });
});
