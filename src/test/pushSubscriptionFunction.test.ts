import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("save-push-subscription Edge Function", () => {
  it("returns a non-success response when deleting a saved subscription fails", () => {
    const source = readFileSync(
      path.join(process.cwd(), "supabase/functions/save-push-subscription/index.ts"),
      "utf8",
    );

    expect(source).toMatch(/const\s+\{\s*error:\s*deleteError\s*\}\s*=\s*await\s+admin/);
    expect(source).toContain("if (deleteError)");
    expect(source).toMatch(/if\s*\(deleteError\)[\s\S]*?status:\s*500/);

    const errorBranch = source.indexOf("if (deleteError)");
    const successBranch = source.indexOf("JSON.stringify({ ok: true })", errorBranch);
    expect(errorBranch).toBeGreaterThan(-1);
    expect(successBranch).toBeGreaterThan(errorBranch);
  });
});
