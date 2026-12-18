import { describe, expect, it } from "vitest";

import {
  formatFindings,
  oversizedTextFinding,
  scanText,
  type HygieneFinding,
} from "../../scripts/check-repo-hygiene.mjs";

describe("repository hygiene scanner", () => {
  it("detects sensitive and production-demo patterns without returning their values", () => {
    const sensitiveValue = "super-secret-value-that-must-not-be-printed";
    const jwtValue = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue";
    const findings = scanText(
      "fixture.env",
      [
        `SERVICE_ROLE_KEY=${sensitiveValue}`,
        `const token = "${jwtValue}";`,
        "-----BEGIN PRIVATE KEY-----",
        "console.log('qr token', token);",
        "create_demo_user('demo@example.com');",
      ].join("\n"),
    );

    expect(findings.map(({ ruleId }) => ruleId)).toEqual(
      expect.arrayContaining([
        "credential-assignment",
        "jwt-shaped-value",
        "private-key-header",
        "raw-qr-token-output",
        "demo-production-pattern",
      ]),
    );

    const output = formatFindings(findings);
    expect(output).not.toContain(sensitiveValue);
    expect(output).not.toContain(jwtValue);
  });

  it("allows documented placeholders and environment lookups", () => {
    expect(
      scanText(
        ".env.example",
        [
          "VITE_SUPABASE_URL=https://your-project.supabase.co",
          "VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key",
          "const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("rejects literal auth password mutations in SQL without exposing the literal", () => {
    const literal = "fixture-password-value";
    const findings = scanText(
      "supabase/migrations/fixture.sql",
      [
        `update auth.users set encrypted_password = '${literal}' where id = target_id;`,
        `select crypt('${literal}', gen_salt('bf'));`,
      ].join("\n"),
    );

    expect(findings.map(({ ruleId }) => ruleId)).toEqual([
      "literal-auth-password-mutation",
    ]);
    expect(formatFindings(findings)).not.toContain(literal);
  });

  it("rejects tagged and untagged dollar-quoted password literals", () => {
    const findings = scanText(
      "supabase/migrations/dollar-quoted-password.sql",
      [
        "update auth.users set encrypted_password = $fixture$fixture-value$fixture$ where id = target_id;",
        "select crypt($$fixture-value$$, gen_salt('bf'));",
      ].join("\n"),
    );

    expect(findings.map(({ ruleId }) => ruleId)).toEqual([
      "literal-auth-password-mutation",
    ]);
  });

  it("recursively rejects password mutations inside tagged and untagged procedural bodies", () => {
    const tagged = scanText(
      "supabase/migrations/tagged-procedure.sql",
      [
        "do $body$",
        "begin",
        "  update auth.users",
        "  set encrypted_password = crypt('fixture-value', gen_salt('bf'));",
        "end",
        "$body$;",
      ].join("\n"),
    );
    const untagged = scanText(
      "supabase/migrations/untagged-procedure.sql",
      [
        "do $$",
        "begin",
        "  update auth.users set encrypted_password = $fixture$fixture-value$fixture$;",
        "end",
        "$$;",
      ].join("\n"),
    );

    expect(tagged.map(({ ruleId }) => ruleId)).toEqual([
      "literal-auth-password-mutation",
    ]);
    expect(untagged.map(({ ruleId }) => ruleId)).toEqual([
      "literal-auth-password-mutation",
    ]);
  });

  it("rejects password literals wrapped in grouping parentheses", () => {
    const findings = scanText(
      "supabase/migrations/grouped-password.sql",
      [
        "update auth.users set encrypted_password = (($fixture$fixture-value$fixture$));",
        "select crypt((($$fixture-value$$)), gen_salt('bf'));",
      ].join("\n"),
    );

    expect(findings.map(({ ruleId }) => ruleId)).toEqual([
      "literal-auth-password-mutation",
    ]);
  });

  it("ignores password mutation examples inside SQL comments", () => {
    expect(
      scanText(
        "supabase/migrations/commented-example.sql",
        [
          "-- update auth.users set encrypted_password = $fixture$fixture-value$fixture$;",
          "/*",
          "  select crypt($$fixture-value$$, gen_salt('bf'));",
          "  /* nested comment with crypt('fixture-value', gen_salt('bf')) */",
          "*/",
          "select 1;",
        ].join("\n"),
      ),
    ).toEqual([]);

    expect(
      scanText(
        "supabase/migrations/commented-procedure.sql",
        [
          "do $body$",
          "begin",
          "  -- update auth.users set encrypted_password = 'fixture-value';",
          "  /* perform crypt($$fixture-value$$, gen_salt('bf')); */",
          "  perform 1;",
          "end",
          "$body$;",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("allows parameterized password helpers and generated non-SQL code", () => {
    expect(
      scanText(
        "supabase/migrations/safe-password-helper.sql",
        [
          "create function hash_password(password text) returns text",
          "language sql as $$ select crypt(password, gen_salt('bf')) $$;",
        ].join("\n"),
      ),
    ).toEqual([]);

    expect(
      scanText(
        "src/integrations/supabase/types.ts",
        [
          "// generated code",
          "export type User = { encrypted_password: string };",
          "export const generatedSql = \"update auth.users set encrypted_password = crypt('fixture-only', gen_salt('bf'))\";",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("formats only file names, counts, and rule identifiers", () => {
    const findings: HygieneFinding[] = [
      { file: "a.env", ruleId: "credential-assignment" },
      { file: "a.env", ruleId: "jwt-shaped-value" },
    ];

    expect(formatFindings(findings)).toBe(
      "HYGIENE_FAIL count=2\na.env: credential-assignment,jwt-shaped-value",
    );
  });

  it("rejects likely athlete exports and non-placeholder addresses without returning matched values", () => {
    const corporateAddress = ["synthetic.person", "corp.example.sa"].join("@");
    const exportHeader = [
      "athlete_number",
      "email",
      "full_name_en",
      "full_name_ar",
      "phone",
      "gender",
    ].join(",");
    const athleteTable = ["invited", "guests"].join("_");
    const sqlValues = Array.from({ length: 11 }, (_, index) => `('${index}')`).join(",");
    const findings = scanText(
      "supabase/migrations/athlete-load.sql",
      [
        exportHeader,
        corporateAddress,
        ["synthetic.person", "example.invalid"].join("@"),
        `insert into ${athleteTable} values ${sqlValues};`,
      ].join("\n"),
    );

    expect(findings.map(({ ruleId }) => ruleId)).toEqual(expect.arrayContaining([
      "large-athlete-values",
      "non-placeholder-address",
    ]));
    expect(formatFindings(findings)).not.toContain(corporateAddress);
  });

  it("allows the explicitly reserved synthetic athlete fixture path", () => {
    expect(scanText(
      "tests/fixtures/synthetic-athletes.json",
      JSON.stringify({
        email: "synthetic.person@example.test",
        athlete_number: "SYN-001",
        full_name_en: "Synthetic Person",
        full_name_ar: "شخصية اختبار",
        gender: "male",
      }),
    )).toEqual([]);
  });

  it("rejects athlete exports in CSV and non-reserved test fixtures", () => {
    const exportHeader = [
      "athlete_number",
      "email",
      "full_name_en",
      "full_name_ar",
      "gender",
      "phone",
    ].join(",");
    const csv = [
      exportHeader,
      "SYN-001,synthetic.one@example.test,Synthetic One,اختبار واحد,male,000",
    ].join("\n");
    expect(scanText("private-leak.csv", csv).map(({ ruleId }) => ruleId))
      .toContain("athlete-export-columns");
    expect(scanText("tests/fixtures/not-reserved.csv", csv).map(({ ruleId }) => ruleId))
      .toContain("athlete-export-columns");
    expect(scanText("src/leak.test.ts", `const leaked = ${JSON.stringify(csv)}`).map(({ ruleId }) => ruleId))
      .toContain("athlete-export-columns");
  });

  it("rejects likely JSON athlete arrays and long SQL value payloads", () => {
    const jsonRows = JSON.stringify(Array.from({ length: 12 }, (_, index) => ({
      athlete_number: `SYN-${index}`,
      email: `synthetic-${index}@example.test`,
      full_name_en: `Synthetic ${index}`,
      full_name_ar: `اختبار ${index}`,
      gender: index % 2 ? "female" : "male",
    })));
    expect(scanText("tests/fixtures/not-reserved.json", jsonRows).map(({ ruleId }) => ruleId))
      .toContain("athlete-export-columns");

    const padding = "x".repeat(1_500);
    const values = Array.from({ length: 12 }, (_, index) => `('${index}')`).join(",\n");
    expect(scanText(
      "supabase/migrations/long-load.sql",
      `insert into public.invited_guests(id) ${padding} values ${values};`,
    ).map(({ ruleId }) => ruleId)).toContain("large-athlete-values");
  });

  it("fails safely instead of skipping oversized likely text data files", () => {
    expect(oversizedTextFinding("tests/fixtures/large-export.csv", 2_000_001)).toEqual({
      file: "tests/fixtures/large-export.csv",
      ruleId: "oversized-text-file",
    });
    expect(oversizedTextFinding("public/image.png", 2_000_001)).toBeUndefined();
  });
});
