import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("supabase/migrations/20260718200200_enforce_sport_rule_invariants.sql");

describe("sport rule invariant migration", () => {
  it("owns one default rule per sport and enforces it at every tournament write boundary", () => {
    expect(existsSync(migrationPath)).toBe(true);
    const migration = readFileSync(migrationPath, "utf8");

    expect(migration).toContain("add column if not exists default_rules_code text");
    expect(migration).toContain("new.rules_code is distinct from v_rule.default_rules_code");
    expect(migration).toContain("p_rules_code is distinct from v_rule.default_rules_code");
    expect(migration).toContain("FAWZ_RULES_CODE_NOT_SUPPORTED");
    expect(migration).toMatch(/update of[\s\S]*rules_code/);
  });

  it("publishes the server-owned rule in the admin capability RPC", () => {
    expect(existsSync(migrationPath)).toBe(true);
    const migration = readFileSync(migrationPath, "utf8");

    expect(migration).not.toContain("drop function public.get_admin_sport_registration_capabilities()");
    expect(migration).toMatch(/get_admin_sport_tournament_capabilities\(\)[\s\S]*rules_code text/);
    expect(migration).toContain("r.default_rules_code");
  });
});
