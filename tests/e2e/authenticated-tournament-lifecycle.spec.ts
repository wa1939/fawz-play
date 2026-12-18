import { expect, test, type Page } from "@playwright/test";

const enabled = process.env.RUN_LIVE_TOURNAMENT_E2E === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const ids = {
  footballMale: process.env.E2E_FOOTBALL_MALE_TOURNAMENT_ID,
  padelMale: process.env.E2E_PADEL_MALE_TOURNAMENT_ID,
  tennisMale: process.env.E2E_TENNIS_MALE_TOURNAMENT_ID,
  fifaMale: process.env.E2E_FIFA_MALE_TOURNAMENT_ID,
  fifaFemale: process.env.E2E_FIFA_FEMALE_TOURNAMENT_ID,
  tekkenMale: process.env.E2E_TEKKEN_MALE_TOURNAMENT_ID,
  tekkenFemale: process.env.E2E_TEKKEN_FEMALE_TOURNAMENT_ID,
};
const hasConfiguration = Boolean(adminEmail && adminPassword && Object.values(ids).every(Boolean));
const runtimeErrors = new WeakMap<Page, string[]>();

// This authenticated suite handles real athlete candidate data. Even on
// failure, Playwright must not persist page or network state to disk.
test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
});

test.describe("authenticated read-only tournament smoke", () => {
  test.skip(!enabled || !hasConfiguration, "Live credentials, explicit tournament IDs, and opt-in are required");

  test.beforeEach(({ page }) => {
    const errors: string[] = [];
    runtimeErrors.set(page, errors);
    page.on("pageerror", () => errors.push("pageerror"));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push("console:error");
    });
  });

  test.afterEach(async ({ page }) => {
    // Give rejected promises queued by the last interaction one event-loop turn
    // to reach Playwright before the assertion closes the page.
    await page.waitForTimeout(50);
    expect(runtimeErrors.get(page) ?? [], "browser console/page errors").toEqual([]);
  });

  async function signIn(page: Page) {
    await page.goto("/login");
    await page.getByLabel(/البريد الإلكتروني|Email/i).fill(adminEmail!);
    await page.getByLabel(/كلمة المرور|Password/i).fill(adminPassword!);
    await page.getByRole("button", { name: /تسجيل الدخول|Sign in/i }).click();
    await expect(page).toHaveURL(/\/(home|onboarding)/);
    if (page.url().endsWith("/onboarding")) {
      await page.getByRole("button", { name: /تخطي|Skip/i }).click();
      await expect(page).toHaveURL(/\/home/);
    }
  }

  test("Football offers team, free-player, and market paths without prize values", async ({ page }) => {
    await signIn(page);
    await page.goto(`/tournaments/${ids.footballMale}`);

    await expect(page.getByRole("button", { name: /أنشئ فريقاً|Create a team/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /انضم كلاعب حر|Join as free player/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /لاعبون أحرار|Free agents/i })).toBeVisible();
    await expect(page.getByText(/Tournament Podium|منصة الترتيب/i)).toBeVisible();
    await expect(page.getByText(/1st Place|المركز الأول/i)).toBeVisible();
    await expect(page.getByText(/2nd Place|المركز الثاني/i)).toBeVisible();
    await expect(page.getByText(/3rd Place|المركز الثالث/i)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/\bSAR\b|ريال/i);
  });

  test("Football complete-roster registration is safe to inspect without submitting", async ({ page }) => {
    await signIn(page);
    const searchTerm = process.env.E2E_ROSTER_SAFE_SEARCH_TERM?.trim() || "a";
    const publicKeys = new Set([
      "athlete_id", "user_id", "full_name_ar", "full_name_en", "avatar_url",
      "activated", "position", "secondary_position", "availability_status",
    ]);

    for (const lang of ["en", "ar"] as const) {
      await page.evaluate((language) => localStorage.setItem("fawz-lang", language), lang);
      await page.goto(`/tournaments/${ids.footballMale}`);
      await page.getByRole("button", { name: /أنشئ فريقاً|Create a team/i }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();

      await expect(sheet.getByRole("radio", { name: /لاعب|Player/i })).toBeChecked();
      await expect(sheet.getByLabel(/مركزك|Your position/i)).toBeVisible();
      await expect(sheet.getByText(/Players remaining 13.*Coach 1.*Manager 1|المتبقي.*13.*1.*1/i)).toBeVisible();

      await sheet.getByRole("radio", { name: /مدرب|Coach/i }).click();
      await expect(sheet.getByLabel(/مركزك|Your position/i)).toHaveCount(0);
      await expect(sheet.getByText(/Players remaining 14.*Coach 0.*Manager 1|المتبقي.*14.*0.*1/i)).toBeVisible();

      await sheet.getByRole("radio", { name: /مدير|Manager/i }).click();
      await expect(sheet.getByLabel(/مركزك|Your position/i)).toHaveCount(0);
      await expect(sheet.getByText(/Players remaining 14.*Coach 1.*Manager 0|المتبقي.*14.*1.*0/i)).toBeVisible();

      await sheet.getByRole("radio", { name: /لاعب|Player/i }).click();
      await sheet.getByLabel(/اسم الفريق|Team name/i).fill("Read-only roster inspection");
      await sheet.getByLabel(/مركزك|Your position/i).selectOption("GK");
      await sheet.getByRole("button", { name: /التالي|Next/i }).click();

      const candidateResponse = page.waitForResponse((response) => response.url().includes("/rpc/search_football_roster_candidates") && response.request().method() === "POST");
      await sheet.getByRole("searchbox", { name: /ابحث عن لاعب|Search athletes/i }).fill(searchTerm);
      const response = await candidateResponse;
      expect(response.ok(), "privacy-safe candidate search must succeed").toBe(true);
      const payload = await response.json() as unknown;
      const rows = Array.isArray(payload) ? payload : [];
      const responseKeys = new Set(rows.flatMap((row) => row && typeof row === "object" ? Object.keys(row) : []));
      expect([...responseKeys].every((key) => publicKeys.has(key)), "candidate response contains only roster-safe keys").toBe(true);

      const cards = sheet.locator("article");
      await expect(cards.first()).toBeVisible();
      const exposesPrivateLabel = await cards.evaluateAll((nodes) => nodes.some((node) => {
        const text = node.textContent ?? "";
        return /[^\s@]+@[^\s@]+\.[^\s@]+|athlete\s*(number|no\.?|id)|رقم\s*اللاعب/i.test(text);
      }));
      expect(exposesPrivateLabel, "candidate cards must not render contact or athlete-number fields").toBe(false);
      await expect(sheet.getByRole("button", { name: /تسجيل الفريق|Register team/i })).toHaveCount(0);
      await sheet.getByRole("button", { name: /السابق|Back/i }).click();
      await sheet.getByRole("button", { name: /إلغاء|Cancel/i }).click();
      await expect(sheet).toHaveCount(0);
    }
  });

  test("Padel and Tennis remain team-only", async ({ page }) => {
    await signIn(page);

    for (const tournamentId of [ids.padelMale, ids.tennisMale]) {
      await page.goto(`/tournaments/${tournamentId}`);
      await expect(page.getByRole("button", { name: /أنشئ فريقاً|Create a team/i })).toBeVisible();
      await expect(page.getByRole("button", { name: /انضم كلاعب حر|Join as free player/i })).toHaveCount(0);
      await expect(page.getByRole("tab", { name: /لاعبون أحرار|Free agents/i })).toHaveCount(0);
    }
  });

  test("catalogue omits unsupported women divisions and keeps four independent eSports cards", async ({ page }) => {
    await signIn(page);
    await page.goto("/tournaments");

    const cards = page.locator("button.relative.w-full");
    await expect(cards, "the final catalogue must finish loading all 13 tournament cards").toHaveCount(13);
    for (const sport of [/كرة القدم|Football/i, /كرة الطائرة|Volleyball/i, /الكريكت|Cricket/i]) {
      await expect(cards.filter({ hasText: sport }).filter({ hasText: /سيدات|Women/i })).toHaveCount(0);
    }

    await expect(cards.filter({ hasText: /FIFA|فيفا/i }).filter({ hasText: /رجال|Men/i })).toHaveCount(1);
    await expect(cards.filter({ hasText: /FIFA|فيفا/i }).filter({ hasText: /سيدات|Women/i })).toHaveCount(1);
    await expect(cards.filter({ hasText: /Tekken|تيكن/i }).filter({ hasText: /رجال|Men/i })).toHaveCount(1);
    await expect(cards.filter({ hasText: /Tekken|تيكن/i }).filter({ hasText: /سيدات|Women/i })).toHaveCount(1);

    const esportIds = [ids.fifaMale, ids.fifaFemale, ids.tekkenMale, ids.tekkenFemale];
    expect(new Set(esportIds).size, "FIFA/Tekken men/women IDs must be independent").toBe(4);
    for (const tournamentId of esportIds) {
      await page.goto(`/tournaments/${tournamentId}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(/FIFA|فيفا|Tekken|تيكن/i);
    }
  });

  test("profile keeps install and notification guidance available after onboarding", async ({ page }) => {
    await signIn(page);
    await page.goto("/profile");
    await expect(page.getByText(/تثبيت التطبيق|Install as app/i)).toBeVisible();
    await expect(page.getByText(/الإشعارات|Notifications/i)).toBeVisible();
    await page.getByRole("button", { name: /تثبيت التطبيق|Install as app/i }).click();
    await expect(page.getByText(/iOS|Android|Chrome|Edge/i).first()).toBeVisible();
    await page.getByRole("button", { name: /إغلاق|Close/i }).click();
    await page.getByRole("button", { name: /الإشعارات|Notifications/i }).click();
    await expect(page).toHaveURL(/\/notifications/);
    await expect(page.getByRole("heading", { name: /إشعارات الجهاز|Push notifications/i })).toBeVisible();
    await expect(page.getByText(/الإشعارات مفعّلة|الإشعارات متوقفة|الإشعارات محظورة|غير مدعومة|ثبّت التطبيق أولًا|Alerts are on|Alerts are off|Blocked in browser settings|not supported|Install the app first/i)).toBeVisible();
  });

  test("admin control room exposes catalogue and tournament operations", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/tournaments");

    await expect(page.getByRole("heading", { name: /غرفة تحكم البطولات|Tournament control room/i })).toBeVisible();
    const tournaments = page.locator("main > div.space-y-3 > article");
    await expect(tournaments, "admin must receive the same final 13-tournament catalogue").toHaveCount(13);
    await expect(page.getByRole("button", { name: /بطولة جديدة|New tournament/i })).toBeVisible();

    const football = tournaments
      .filter({ hasText: /بطولة كرة القدم|Football Tournament/i })
      .filter({ hasText: /رجال|Men/i })
      .first();
    await expect(football).toBeVisible();
    await football.locator(":scope > button").click();

    for (const tab of [
      /نظرة عامة|Overview/i,
      /الجدول|Fixtures/i,
      /المباريات|Matches/i,
      /الفرق|Teams/i,
      /الترتيب|Standings/i,
    ]) {
      await expect(football.getByRole("tab", { name: tab })).toBeVisible();
    }
    await expect(football.getByText(/مشكلات مانعة|Blockers/i)).toBeVisible();
    await expect(football.getByText(/team or free agent|فريق أو لاعب حر/i).first()).toBeVisible();

    await football.getByRole("tab", { name: /المباريات|Matches/i }).click();
    await expect(football.getByText(/لا توجد مباريات مطابقة|No matching games/i)).toBeVisible();
  });
});
