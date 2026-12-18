import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();
const packageJson = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
  name: string;
  license: string;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe("release verification contract", () => {
  it("identifies the project and its license", () => {
    expect(packageJson.name).toBe("fawz");
    expect(packageJson.license).toBe("MIT");
  });

  it("preserves the existing development scripts", () => {
    expect(packageJson.scripts).toMatchObject({
      dev: "vite",
      build: "vite build && node scripts/inject-sw-manifest.mjs",
      "build:dev": "vite build --mode development",
      lint: "eslint .",
      preview: "vite preview",
      test: "vitest run",
      "test:watch": "vitest",
    });
  });

  it("defines the exact release scripts", () => {
    expect(packageJson.scripts).toMatchObject({
      typecheck: "tsc -p tsconfig.app.json --noEmit",
      "test:e2e": "playwright test",
      "audit:prod": "npm audit --omit=dev --audit-level=critical",
      "audit:known": "npm audit --omit=dev --audit-level=high || true",
      "check:hygiene": "node scripts/check-repo-hygiene.mjs",
      "test:contrast": "node scripts/check-css-contrast.mjs",
      "test:db": "supabase test db",
      "verify:db": "supabase db reset && npm run test:db",
      "verify:frontend":
        "npm run check:hygiene && npm run test:contrast && npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e && npm run audit:prod",
      "verify:release": "npm run verify:db && npm run verify:frontend",
    });
  });

  it("keeps PWA caches versioned and excludes application data traffic", () => {
    const worker = readFileSync(path.join(repoRoot, "public/sw.js"), "utf8");
    const injector = readFileSync(path.join(repoRoot, "scripts/inject-sw-manifest.mjs"), "utf8");
    const registration = readFileSync(path.join(repoRoot, "src/lib/serviceWorker.ts"), "utf8");
    expect(worker).toContain('const CACHE_VERSION = "__CACHE_VERSION__"');
    expect(worker).toContain('request.method !== "GET"');
    expect(worker).toContain('/^\\/(rest|auth|realtime|functions|storage)\\/v1');
    expect(worker).toContain('url.origin !== self.location.origin');
    expect(worker).toContain('"/notification-badge.png"');
    expect(injector).toContain("manifest.json");
    expect(injector).toContain('createHash("sha256")');
    expect(registration).toContain("if (!shouldReloadOnControllerChange) return");
    expect(registration).toContain("shouldReloadOnControllerChange = true");
  });

  it("uses npm as the only lockfile authority", () => {
    expect(existsSync(path.join(repoRoot, "package-lock.json"))).toBe(true);
    expect(existsSync(path.join(repoRoot, "bun.lock"))).toBe(false);
    expect(existsSync(path.join(repoRoot, "bun.lockb"))).toBe(false);
  });

  it("defines an anonymous npm-based release verification workflow", () => {
    const workflowPath = path.join(repoRoot, ".github", "workflows", "release-verification.yml");
    expect(existsSync(workflowPath)).toBe(true);
    const workflow = readFileSync(workflowPath, "utf8");
    for (const fragment of [
      "pull_request:", "main", "concurrency:", "node-version: 22", "cache: npm",
      "cache-dependency-path: package-lock.json", "npm ci", "npx playwright install --with-deps chromium",
      "npm run check:hygiene", "npm run test:contrast", "npm run typecheck", "npm run lint", "npm test",
      "npm run build", "npm run test:e2e", "npm run audit:prod", "if: failure()",
    ]) {
      expect(workflow).toContain(fragment);
    }
    expect(workflow).not.toContain("E2E_");
    expect(workflow).not.toContain("RUN_LIVE_TOURNAMENT_E2E");
  });

  it("pins the release dependency corrections exactly", () => {
    expect(packageJson.dependencies["react-router-dom"]).toBe("6.30.6");
    expect(packageJson.devDependencies).toMatchObject({
      "@axe-core/playwright": "4.12.1",
      "@testing-library/user-event": "14.6.1",
      supabase: "2.109.1",
    });
  });

  it("carries no builder-platform or vendor SDK dependencies", () => {
    const all = { ...packageJson.dependencies, ...packageJson.devDependencies };
    expect(Object.keys(all).filter((name) => /lovable|drizzle|^three$|lottie/i.test(name))).toEqual([]);
    const functionsRoot = path.join(repoRoot, "supabase", "functions");
    for (const file of readdirSync(functionsRoot, { recursive: true }) as string[]) {
      if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
      const source = readFileSync(path.join(functionsRoot, file), "utf8");
      expect(source, `${file} imports a vendor SDK`).not.toMatch(/npm:@lovable\.dev\//);
    }
  });

  it("uses the official Playwright test runner", () => {
    const config = readFileSync(path.join(repoRoot, "playwright.config.ts"), "utf8");
    const fixture = readFileSync(path.join(repoRoot, "playwright-fixture.ts"), "utf8");
    expect(config).not.toContain("lovable-agent-playwright-config");
    expect(fixture).not.toContain("lovable-agent-playwright-config");
    expect(config).toContain('from "@playwright/test"');
    expect(fixture).toContain('from "@playwright/test"');
  });

  it("discovers pure Edge helper tests without loading Edge entrypoints", () => {
    const vitestConfig = readFileSync(path.join(repoRoot, "vitest.config.ts"), "utf8");
    expect(vitestConfig).toContain("supabase/functions/**/*.test.ts");
    expect(vitestConfig).toContain("src/**/*.{test,spec}.{ts,tsx}");
  });

  it("keeps legacy explicit-any debt visible while new tournament APIs are strict", () => {
    const eslintConfig = readFileSync(path.join(repoRoot, "eslint.config.js"), "utf8");
    expect(eslintConfig).toContain('"@typescript-eslint/no-explicit-any": "warn"');
    expect(eslintConfig).toContain('"src/features/tournament/api/**/*.{ts,tsx}"');
    expect(eslintConfig).toContain('"@typescript-eslint/no-explicit-any": "error"');
  });

  it("declares the complete Edge gateway JWT matrix explicitly", () => {
    const functionsRoot = path.join(repoRoot, "supabase", "functions");
    const deployedFunctions = readdirSync(functionsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(path.join(functionsRoot, entry.name, "index.ts")))
      .map((entry) => entry.name)
      .sort();
    const config = readFileSync(path.join(repoRoot, "supabase", "config.toml"), "utf8");
    const configuredModes = Object.fromEntries(
      Array.from(config.matchAll(/\[functions\.([^\]]+)\]\s+verify_jwt\s*=\s*(true|false)/g), (match) => [match[1], match[2] === "true"]),
    );
    expect(Object.keys(configuredModes).sort()).toEqual(deployedFunctions);
    expect(configuredModes).toEqual({
      "admin-create-user": false,
      "admin-generate-activation-link": false,
      "admin-generate-otp": false,
      "admin-set-temp-password": false,
      "auth-email-hook": false,
      "complete-password-change": false,
      "get-vapid-public-key": false,
      "handle-email-events": false,
      "invite-guest": false,
      "issue-qr-token": false,
      "match-check-in": false,
      "preview-transactional-email": false,
      "request-password-reset": false,
      "request-signup": false,
      "save-push-subscription": false,
      "schedule-reminders": true,
      "send-push-notification": false,
      "send-tournament-announcements": true,
      "verify-login-otp": false,
    });
  });

  it("keeps signed-out entry endpoints compatible with opaque publishable keys", () => {
    const config = readFileSync(path.join(repoRoot, "supabase", "config.toml"), "utf8");
    const browserClient = readFileSync(path.join(repoRoot, "src", "integrations", "supabase", "client.ts"), "utf8");
    for (const functionName of ["request-signup", "request-password-reset", "verify-login-otp", "get-vapid-public-key", "auth-email-hook", "handle-email-events"]) {
      expect(config).toMatch(new RegExp(`\\[functions\\.${functionName}\\]\\s+verify_jwt\\s*=\\s*false`));
    }
    expect(browserClient).toContain("sb_publishable_");
    expect(browserClient).toContain("headers.delete('Authorization')");
    expect(browserClient).toContain("flowType: 'pkce'");
    expect(browserClient).not.toMatch(/sb_publishable_[A-Za-z0-9]{10,}/);
    expect(browserClient).not.toMatch(/\['sb',\s*'publishable'/);
  });

  it("sends email through the provider-neutral transport with a verified webhook", () => {
    const hook = readFileSync(path.join(repoRoot, "supabase", "functions", "auth-email-hook", "index.ts"), "utf8");
    const events = readFileSync(path.join(repoRoot, "supabase", "functions", "handle-email-events", "index.ts"), "utf8");
    const sender = readFileSync(path.join(repoRoot, "supabase", "functions", "_shared", "transactional-email-templates", "send-email.ts"), "utf8");
    const transport = readFileSync(path.join(repoRoot, "supabase", "functions", "_shared", "email", "transport.ts"), "utf8");
    expect(hook).toContain("verifyStandardWebhook(payload, req.headers, Deno.env.get('SEND_EMAIL_HOOK_SECRET')");
    expect(hook).toContain("hook.email ?? hook.email_data");
    expect(events).toContain("RESEND_WEBHOOK_SECRET");
    expect(events).toContain("parseDeliveryEvent");
    expect(sender).toContain("isRecipientSuppressed");
    expect(sender).not.toMatch(/LOVABLE|unsubscribe_token/);
    expect(transport).toContain("https://api.resend.com/emails");
    expect(transport).toContain("Idempotency-Key");
  });

  it("reproduces the on-demand email dispatcher without embedded secrets or hosts", () => {
    const migration = readFileSync(path.join(repoRoot, "supabase", "migrations", "20260723130000_email_delivery_reliability.sql"), "utf8");
    expect(migration).toContain("'rate_limited'");
    expect(migration).toContain("email_queue_service_role_key");
    expect(migration).toContain("email_queue_wake_auth");
    expect(migration).toContain("email_queue_wake_transactional");
    expect(migration).toContain("purge_email_operational_data");
    expect(migration).toContain("coalesce(state.retry_after_until");
    expect(migration.match(/CREATE TRIGGER email_queue_wake_/g)).toHaveLength(2);
    expect(migration).toContain("name = 'project_url'");
    expect(migration).not.toMatch(/https:\/\/[a-z]{20}\.supabase\.co/);
    expect(migration).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
  });

  it("creates every operational email table inside the migration chain", () => {
    const baseline = readFileSync(path.join(repoRoot, "supabase", "migrations", "20260723110000_email_operational_tables.sql"), "utf8");
    for (const table of ["email_send_log", "email_send_state", "suppressed_emails", "email_unsubscribe_tokens"]) {
      expect(baseline).toContain(`create table if not exists public.${table}`);
    }
  });

  it("enforces SSO domain allow-listing server-side", () => {
    const migration = readFileSync(path.join(repoRoot, "supabase", "migrations", "20261214000000_sso_domain_allowlist.sql"), "utf8");
    expect(migration).toContain("create table if not exists public.sso_allowed_domains");
    expect(migration).toContain("before insert on auth.users");
    expect(migration).toContain("SSO_DOMAIN_NOT_ALLOWED");
    expect(migration).toContain("auth_provider");
  });

  it("ships the community and legal files a public repository needs", () => {
    for (const file of ["LICENSE", "SECURITY.md", "CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "CHANGELOG.md", "README.md", "docs/AUTHENTICATION.md", "docs/CONFIGURATION.md", "docs/DEPLOYMENT.md", "docs/ARCHITECTURE.md"]) {
      expect(existsSync(path.join(repoRoot, file)), file).toBe(true);
    }
    expect(readFileSync(path.join(repoRoot, "LICENSE"), "utf8")).toContain("MIT License");
  });
});
