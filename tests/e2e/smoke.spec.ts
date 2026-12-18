import { expect, test } from "../../playwright-fixture";

test.describe("public smoke", () => {
  test("splash renders and offers login CTA", async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    await page.goto("/");
    await expect(page).toHaveTitle(/Fawz/i);
    await expect(
      page.getByRole("button", { name: /(تسجيل الدخول|Sign In)/i }),
    ).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("login page renders a labeled form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel(/(البريد الإلكتروني|Email)/i)).toBeVisible();
    await expect(page.getByLabel(/(كلمة المرور|Password)/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /(تسجيل الدخول|Sign In)/i }),
    ).toBeVisible();
  });

  test("protected routes redirect to login when signed out", async ({ page }) => {
    for (const path of ["/home", "/tournaments", "/admin"]) {
      await Promise.all([
        page.waitForURL(/\/login$/),
        page.goto(path).catch((error: Error) => {
          if (!error.message.includes("interrupted by another navigation")) {
            throw error;
          }
        }),
      ]);
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole("heading", {
          name: /(أهلاً بك في البطولات|Welcome to the tournaments)/i,
        }),
      ).toBeVisible();
    }
  });

  test("language switcher toggles document direction", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const before = await html.getAttribute("dir");
    const toggle = page.getByRole("button", { name: /^(EN|عربي)$/i });

    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect
      .poll(() => html.getAttribute("dir"))
      .not.toBe(before);
  });
});
