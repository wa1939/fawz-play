export type MatchStats = Record<string, unknown>;

export function normalizeMatchStats(value: unknown): MatchStats {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as MatchStats
    : {};
}
