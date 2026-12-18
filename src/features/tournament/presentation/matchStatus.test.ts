import { describe, expect, it } from "vitest";
import { presentMatchStatus } from "./matchStatus";

describe("presentMatchStatus", () => {
  const rows = [
    ["draft", "Draft", "مسودة", "neutral"], ["scheduled", "Scheduled", "مجدولة", "scheduled"],
    ["live", "Live", "مباشر", "live"], ["completed", "Full time", "انتهت", "final"],
    ["postponed", "Postponed", "مؤجلة", "warning"], ["cancelled", "Cancelled", "ملغاة", "cancelled"],
  ] as const;
  it.each(rows)("maps %s", (status, en, ar, tone) => {
    expect(presentMatchStatus(status, "en")).toMatchObject({ label: en, tone, valid: true });
    expect(presentMatchStatus(status, "ar")).toMatchObject({ label: ar, tone, valid: true });
  });
  it("defines upcoming narrowly with an injected clock", () => {
    const now = new Date("2026-07-17T12:00:00Z");
    expect(presentMatchStatus("scheduled", "en", { scheduledAt: "2026-07-17T13:00:00Z", now }).isUpcoming).toBe(true);
    for (const value of [null, "bad-date", "2026-07-17T11:00:00Z"]) expect(presentMatchStatus("scheduled", "en", { scheduledAt: value, now }).isUpcoming).toBe(false);
    for (const status of ["draft", "live", "completed", "postponed", "cancelled"]) expect(presentMatchStatus(status, "en", { scheduledAt: "2026-07-17T13:00:00Z", now }).isUpcoming).toBe(false);
  });
  it("never promotes an unknown value to scheduled", () => {
    expect(presentMatchStatus("pending", "en")).toEqual(expect.objectContaining({ label: "Status unavailable", valid: false, isUpcoming: false }));
  });
});
