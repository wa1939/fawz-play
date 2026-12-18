import { describe, expect, it } from "vitest";
import { normalizeMatchStats } from "./matchStats";

describe("match stat presentation", () => {
  it("normalizes absent and legacy array stats to an empty object", () => {
    expect(normalizeMatchStats(null)).toEqual({});
    expect(normalizeMatchStats(undefined)).toEqual({});
    expect(normalizeMatchStats([])).toEqual({});
  });

  it("preserves a stat object", () => {
    expect(normalizeMatchStats({ possession_a: 55 })).toEqual({ possession_a: 55 });
  });
});
