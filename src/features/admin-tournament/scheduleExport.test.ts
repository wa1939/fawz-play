import { describe, expect, it, vi } from "vitest";

// Export renders wall-clock times in the instance timezone; pin it like a deployment would.
vi.hoisted(() => vi.stubEnv("VITE_APP_TIMEZONE", "Asia/Riyadh"));
import { buildScheduleSheets, type ScheduleExportData } from "./scheduleExport";

const data: ScheduleExportData = {
  tournaments: [{ id: "t1", name_ar: "بطولة البادل", name_en: "Padel", status: "in_progress", gender_division: "male", season_year: 2026, starts_on: "2026-10-07", ends_on: null, default_venue: "بادل إت العمارية", sport: { name_ar: "بادل", name_en: "Padel" } }],
  teams: [
    { id: "a", tournament_id: "t1", name: "فريق أ", club_code: null },
    { id: "b", tournament_id: "t1", name: "فريق ب", club_code: null },
  ],
  matches: [
    { id: "m2", tournament_id: "t1", stage: "group", round: 1, match_order: 2, status: "scheduled", participant_a_id: "a", participant_b_id: "b", scheduled_at: "2026-10-07T15:00:00+00:00", venue: "ملعب 2", venue_address: "الرياض", score_a: null, score_b: null, home_sets: null, away_sets: null, winner_id: null, notes: null },
    { id: "m1", tournament_id: "t1", stage: "group", round: 1, match_order: 1, status: "completed", participant_a_id: "a", participant_b_id: "b", scheduled_at: "2026-10-07T13:00:00+00:00", venue: "ملعب 1", venue_address: "الرياض", score_a: "6", score_b: "3", home_sets: 2, away_sets: 0, winner_id: "a", notes: null },
  ],
  heats: [],
  heatEntries: [],
};

describe("buildScheduleSheets", () => {
  it("lists tournaments with team and match counts", () => {
    const [tournaments] = buildScheduleSheets(data);
    expect(tournaments.rows).toHaveLength(1);
    expect(tournaments.rows[0]).toContain("بطولة البادل");
    expect(tournaments.rows[0].slice(-2)).toEqual([2, 2]);
  });

  it("sorts matches by kickoff and renders local date, venue and score", () => {
    const [, matches] = buildScheduleSheets(data);
    expect(matches.rows.map((row) => row[11])).toEqual(["ملعب 1", "ملعب 2"]);
    expect(matches.rows[0][8]).toBe("2026-10-07");
    expect(matches.rows[0][9]).toBe("16:00");
    expect(matches.rows[0][14]).toBe("6 - 3");
    expect(matches.rows[0][16]).toBe("فريق أ");
  });

  it("omits the bowling sheet when there are no heats", () => {
    expect(buildScheduleSheets(data).map((sheet) => sheet.name)).toHaveLength(2);
  });

  it("includes a bowling sheet with lanes and scores", () => {
    const sheets = buildScheduleSheets({
      ...data,
      heats: [{ id: "h1", tournament_id: "t1", round: 1, heat_order: 1, stage: "qualifier", status: "completed", scheduled_at: "2026-10-11T13:00:00+00:00", venue: "بلو باي", venue_address: "حطين", winner_team_id: "b" }],
      heatEntries: [
        { heat_id: "h1", lane: 2, team_id: "b", score: 120 },
        { heat_id: "h1", lane: 1, team_id: "a", score: 90 },
      ],
    });
    expect(sheets).toHaveLength(3);
    expect(sheets[2].rows[0][9]).toBe("1: فريق أ | 2: فريق ب");
    expect(sheets[2].rows[0][10]).toBe("1: 90 | 2: 120");
    expect(sheets[2].rows[0][11]).toBe("فريق ب");
  });
});
