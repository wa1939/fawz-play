import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

type VerifyRequestAudit = {
  count: number;
  bodies: Array<Record<string, unknown>>;
};

const runtimeRecipient = () =>
  `spa-${randomUUID()}@${['example', 'test'].join('.')}`;

const mockedSession = () => {
  const now = new Date().toISOString();
  const id = randomUUID();
  return {
    access_token: `access-${randomUUID()}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresh-${randomUUID()}`,
    user: {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      email: runtimeRecipient(),
      email_confirmed_at: now,
      phone: '',
      confirmed_at: now,
      last_sign_in_at: now,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      created_at: now,
      updated_at: now,
      is_anonymous: false,
    },
  };
};

async function installDeterministicBackend(page: Page) {
  await page.route('**/rest/v1/rpc/get_my_profile', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/rest/v1/rpc/has_role', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: 'false' }));
}

async function fulfillVerify(route: Route) {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(mockedSession()),
  });
}

test.describe('scanner-safe auth in the built SPA', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fawz-lang', 'en'));
  });

  test('mounting and unmounting a legacy callback never exchanges it', async ({ page }) => {
    const audit: VerifyRequestAudit = { count: 0, bodies: [] };
    await installDeterministicBackend(page);
    await page.route('**/auth/v1/verify', async (route) => {
      audit.count += 1;
      await fulfillVerify(route);
    });

    const credential = randomUUID();
    await page.goto(`/auth/continue?type=magiclink&token_hash=${credential}`);
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    expect(audit.count).toBe(0);

    await page.goto('/login');
    await expect(page).toHaveURL(/\/login$/);
    expect(audit.count).toBe(0);
  });

  test('legacy Continue scrubs immediately, exchanges once, and reaches its finalizer', async ({ page }) => {
    const audit: VerifyRequestAudit = { count: 0, bodies: [] };
    let requestSeen!: () => void;
    const seen = new Promise<void>((resolve) => {
      requestSeen = resolve;
    });
    let releaseResponse!: () => void;
    const responseGate = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });

    await installDeterministicBackend(page);
    await page.route('**/auth/v1/verify', async (route) => {
      audit.count += 1;
      audit.bodies.push(route.request().postDataJSON() as Record<string, unknown>);
      requestSeen();
      await responseGate;
      await fulfillVerify(route);
    });

    const credential = randomUUID();
    await page.goto(`/auth/continue?type=signup&token_hash=${credential}`);
    const continueButton = page.getByRole('button', { name: 'Continue' });
    await expect(continueButton).toBeVisible();
    expect(audit.count).toBe(0);

    const clickDone = continueButton.click();
    await seen;

    const scrubbedUrl = new URL(page.url());
    expect(scrubbedUrl.pathname).toBe('/auth/continue');
    expect(scrubbedUrl.search).toBe('');
    expect(scrubbedUrl.hash).toBe('');
    expect(audit.count).toBe(1);
    expect(audit.bodies[0]?.type).toBe('signup');
    expect(audit.bodies[0]?.token_hash === credential).toBe(true);

    releaseResponse();
    await clickDone;
    await expect(page).toHaveURL(/\/set-password$/);
    expect(audit.count).toBe(1);
  });

  test('email-code submission verifies once and reaches the recovery finalizer', async ({ page }) => {
    const audit: VerifyRequestAudit = { count: 0, bodies: [] };
    await installDeterministicBackend(page);
    await page.route('**/auth/v1/verify', async (route) => {
      audit.count += 1;
      audit.bodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await fulfillVerify(route);
    });

    const email = runtimeRecipient();
    const code = String(randomInt(100_000, 1_000_000));
    await page.goto('/verify-email?type=recovery');
    expect(audit.count).toBe(0);

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Six-digit code').fill(code);
    await page.getByRole('button', { name: 'Verify code' }).click();

    await expect(page).toHaveURL(/\/reset-password$/);
    expect(audit.count).toBe(1);
    expect(audit.bodies[0]?.type).toBe('recovery');
    expect(audit.bodies[0]?.email === email).toBe(true);
    expect(audit.bodies[0]?.token === code).toBe(true);
  });
});
