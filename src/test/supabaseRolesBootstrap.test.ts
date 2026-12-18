import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const rolesSql = readFileSync(resolve("supabase/roles.sql"), "utf8");

const expectedSandboxHistory = [
  "20260717113520",
  "20260717113616",
] as const;

function sandboxBootstrapRequired(recordedVersions: readonly string[]) {
  return !expectedSandboxHistory.every((version) =>
    recordedVersions.includes(version),
  );
}

describe("local roles bootstrap migration-history guards", () => {
  it.each([
    ["blank history", [], true],
    ["grant only", [expectedSandboxHistory[0]], true],
    ["revoke only", [expectedSandboxHistory[1]], true],
    ["complete history", [...expectedSandboxHistory], false],
  ] as const)(
    "requires sandbox_exec for %s",
    (_label, recordedVersions, expected) => {
      expect(sandboxBootstrapRequired(recordedVersions)).toBe(expected);
    },
  );

  it("encodes both sandbox migrations and a complete-history guard", () => {
    for (const version of expectedSandboxHistory) {
      expect(rolesSql).toContain(`'${version}'`);
    }
    expect(rolesSql).toMatch(
      /if\s+not\s+sandbox_history_complete\s+and\s+not\s+exists/i,
    );
  });

  it("keeps the notification stub on its independent canonical guard", () => {
    expect(rolesSql).toContain("'20260717000100'");
    expect(rolesSql).toMatch(
      /if\s+not\s+canonical_notification_migration_applied\s+and\s+to_regprocedure/i,
    );
    expect(rolesSql).not.toMatch(
      /if\s+not\s+canonical_notification_migration_applied\s+and\s+not\s+exists\s*\(\s*select\s+1\s+from\s+pg_roles/i,
    );
  });
});
