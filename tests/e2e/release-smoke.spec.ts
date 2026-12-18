import { expect, test } from "../../playwright-fixture";

test.describe("public release boundary", () => {
  test("landing and protected tournament routes settle without page errors", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    await page.goto("/");
    await expect(page).toHaveTitle(/Fawz/i);
    await expect(
      page.getByRole("button", { name: /(تسجيل الدخول|Sign In)/i }),
    ).toBeVisible();
    await expect
      .poll(
        () =>
          page.locator("img").evaluateAll((images) =>
            images
              .filter(
                (image) =>
                  !(image as HTMLImageElement).complete ||
                  (image as HTMLImageElement).naturalWidth === 0,
              )
              .map((image) => (image as HTMLImageElement).getAttribute("src")),
          ),
        { timeout: 10_000 },
      )
      .toEqual([]);

    await page.goto("/tournaments");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", {
        name: /(أهلاً بك في البطولات|Welcome to the tournaments)/i,
      }),
    ).toBeVisible();
    await expect(page.locator(".animate-spin")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("login exposes labeled controls and a submit action", async ({ page }) => {
    await page.goto("/login");

    await expect(
      page.getByRole("textbox", { name: /(البريد الإلكتروني|Email)/i }),
    ).toBeVisible();
    await expect(
      page.getByLabel(/(كلمة المرور|Password)/i),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /(تسجيل الدخول|Sign In)/i }),
    ).toBeVisible();
  });

  test("unknown routes render the application not-found state", async ({
    page,
  }) => {
    await page.goto("/this-route-does-not-exist");

    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.getByText("Oops! Page not found")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Return to Home" }),
    ).toHaveAttribute("href", "/");
  });

  test("manifest, install icons, and service worker are deployable", async ({
    request,
  }) => {
    const manifestResponse = await request.get("/manifest.webmanifest");
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as {
      display: string;
      icons: Array<{ src: string; sizes: string }>;
    };

    expect(manifest.display).toBe("standalone");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192" }),
        expect.objectContaining({ sizes: "512x512" }),
      ]),
    );

    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).status()).toBe(200);
    }
    expect((await request.get("/sw.js")).status()).toBe(200);
  });
});
