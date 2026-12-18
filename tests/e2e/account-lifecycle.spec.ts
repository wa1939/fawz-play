import { expect, test } from "@playwright/test";
import {
  createClient,
  type EmailOtpType,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  createDisposableAccountIdentities,
  isAccountLifecycleEnabled,
  parseAccountLifecycleEnvironment,
  type AccountLifecycleEnvironment,
  type DisposableAccountIdentities,
  type DisposableAccountIdentity,
} from "./support/accountLifecycleEnvironment";
import { runCleanupAttempts } from "./support/bestEffortCleanup";

test.use({ trace: "off", screenshot: "off", video: "off" });

test.describe("account lifecycle environment safety", () => {
  test("requires an exact opt-in value", () => {
    expect(isAccountLifecycleEnabled({})).toBe(false);
    expect(isAccountLifecycleEnabled({ RUN_ACCOUNT_LIFECYCLE_E2E: "true" })).toBe(false);
    expect(isAccountLifecycleEnabled({ RUN_ACCOUNT_LIFECYCLE_E2E: "1" })).toBe(true);
  });

  test("rejects every non-loopback Supabase URL before reading keys", () => {
    expect(() => parseAccountLifecycleEnvironment({
      RUN_ACCOUNT_LIFECYCLE_E2E: "1",
      E2E_ACCOUNT_SUPABASE_URL: "https://project.supabase.co",
    })).toThrow(/loopback/i);
    expect(() => parseAccountLifecycleEnvironment({
      RUN_ACCOUNT_LIFECYCLE_E2E: "1",
      E2E_ACCOUNT_SUPABASE_URL: "http://localhost.example.test:54321",
    })).toThrow(/loopback/i);
  });

  test("rejects embedded credentials and missing local keys", () => {
    expect(() => parseAccountLifecycleEnvironment({
      RUN_ACCOUNT_LIFECYCLE_E2E: "1",
      E2E_ACCOUNT_SUPABASE_URL: "http://user:pass@127.0.0.1:54321",
    })).toThrow(/credentials/i);
    expect(() => parseAccountLifecycleEnvironment({
      RUN_ACCOUNT_LIFECYCLE_E2E: "1",
      E2E_ACCOUNT_SUPABASE_URL: "http://127.0.0.1:54321",
    })).toThrow(/E2E_ACCOUNT_SUPABASE_ANON_KEY/);
  });

  test("accepts only explicit loopback hosts with both keys", () => {
    for (const url of [
      "http://localhost:54321",
      "http://127.0.0.1:54321",
      "http://[::1]:54321",
    ]) {
      const environment = parseAccountLifecycleEnvironment({
        RUN_ACCOUNT_LIFECYCLE_E2E: "1",
        E2E_ACCOUNT_SUPABASE_URL: url,
        E2E_ACCOUNT_SUPABASE_ANON_KEY: "local-anon",
        E2E_ACCOUNT_SUPABASE_SERVICE_ROLE_KEY: "local-service",
      });
      expect(environment.supabaseUrl.origin).toBe(new URL(url).origin);
    }
  });

  test("generates unique in-memory example.test identities under one disposable prefix", () => {
    const identities = createDisposableAccountIdentities();
    const values = Object.values(identities.accounts);
    expect(identities.prefix).toMatch(/^e2e-account-[a-f0-9]{12}$/);
    expect(new Set(values.map(({ email }) => email)).size).toBe(values.length);
    expect(new Set(values.map(({ password }) => password)).size).toBe(values.length);
    for (const identity of values) {
      expect(identity.email).toMatch(
        new RegExp(`^${identities.prefix}-(primary|pending|admin|temporary)@example\\.test$`),
      );
      expect(identity.password.length).toBeGreaterThanOrEqual(24);
      expect(new TextEncoder().encode(identity.password).byteLength).toBeLessThanOrEqual(72);
    }
  });

  test("attempts every cleanup class and verification while aggregating failures", async () => {
    const calls: string[] = [];
    let caught: unknown;

    try {
      await runCleanupAttempts(
        [
          {
            label: "OTP rows",
            run: async () => {
              calls.push("otp");
              throw new Error("otp delete failed");
            },
          },
          {
            label: "Auth users",
            run: async () => {
              calls.push("auth");
            },
          },
          {
            label: "roster rows",
            run: async () => {
              calls.push("roster");
              throw new Error("roster delete failed");
            },
          },
        ],
        async () => {
          calls.push("verify");
          throw new Error("leftovers remain");
        },
      );
    } catch (error) {
      caught = error;
    }

    expect(calls).toEqual(["otp", "auth", "roster", "verify"]);
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toHaveLength(3);
  });

  test("mirrors production metadata when generating controlled invite material", () => {
    const identity = createDisposableAccountIdentities().accounts.primary;

    expect(buildGeneratedLinkParams(identity, "invite")).toEqual({
      type: "invite",
      email: identity.email,
      options: {
        data: {
          full_name_en: identity.fullName,
          full_name_ar: identity.fullName,
          gender: identity.gender,
        },
      },
    });
    expect(buildGeneratedLinkParams(identity, "recovery")).toEqual({
      type: "recovery",
      email: identity.email,
    });
  });

});

const lifecycleEnabled = isAccountLifecycleEnabled(process.env);
const functionPreflights = [
  { name: "request-signup", expectedStatus: 400 },
  { name: "request-password-reset", expectedStatus: 400 },
  { name: "admin-set-temp-password", expectedStatus: 403 },
] as const;

type ProfileState = {
  id: string;
  activated_at: string | null;
  must_change_password: boolean;
};

test.describe("disposable account lifecycle", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });
  test.skip(
    !lifecycleEnabled,
    "RUN_ACCOUNT_LIFECYCLE_E2E=1 is required for local account mutation coverage",
  );

  test("covers signup, recovery, and temporary-password completion", async ({ browserName: _browserName }, testInfo) => {
    test.skip(
      testInfo.project.name !== "chromium",
      "The API lifecycle runs once in the desktop Chromium project",
    );

    const environment = parseAccountLifecycleEnvironment(process.env);
    const unavailable = await findUnavailableLocalFunctions(environment);
    if (unavailable.length > 0) {
      throw new Error(`Required local Edge handlers unavailable: ${unavailable.join(", ")}`);
    }

    const identities = createDisposableAccountIdentities();
    const service = localClient(environment, environment.serviceRoleKey);

    try {
      await seedRoster(service, identities);
      const adminAccessToken = await createDisposableAdmin(
        service,
        environment,
        identities.accounts.admin,
      );

      await exercisePrimaryLifecycle(
        service,
        environment,
        identities.accounts.primary,
      );
      await exercisePendingRecovery(
        service,
        environment,
        identities.accounts.pending,
      );
      await exerciseTemporaryPasswordLifecycle(
        service,
        environment,
        identities.accounts.temporary,
        adminAccessToken,
      );
    } finally {
      await cleanupDisposableAccounts(service, identities);
    }
  });
});

function localClient(
  environment: AccountLifecycleEnvironment,
  key: string,
): SupabaseClient {
  return createClient(environment.supabaseUrl.toString(), key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function findUnavailableLocalFunctions(
  environment: AccountLifecycleEnvironment,
): Promise<string[]> {
  const unavailable: string[] = [];
  for (const preflight of functionPreflights) {
    let response: Response;
    try {
      response = await fetch(
        new URL(`/functions/v1/${preflight.name}`, environment.supabaseUrl),
        {
          method: "POST",
          headers: {
            apikey: environment.anonKey,
            Authorization: `Bearer ${environment.anonKey}`,
            "Content-Type": "application/json",
          },
          body: "{}",
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch {
      unavailable.push(preflight.name);
      continue;
    }

    if ([404, 502, 503, 504].includes(response.status)) {
      unavailable.push(preflight.name);
      continue;
    }
    if (response.status !== preflight.expectedStatus) {
      throw new Error(
        `${preflight.name} rejected the local availability preflight (${response.status})`,
      );
    }
  }
  return unavailable;
}

async function invokeLocalFunction(
  environment: AccountLifecycleEnvironment,
  name: string,
  body: Record<string, unknown>,
  bearer = environment.anonKey,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(new URL(`/functions/v1/${name}`, environment.supabaseUrl), {
      method: "POST",
      headers: {
        apikey: environment.anonKey,
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error(`${name} could not be reached on the local Edge runtime`);
  }

  if (!response.ok) {
    throw new Error(`${name} failed on the local Edge runtime (${response.status})`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${name} returned a non-JSON local response`);
  }
}

function assertGenericSuccess(value: unknown, name: string): void {
  if (!value || typeof value !== "object" || (value as { success?: unknown }).success !== true) {
    throw new Error(`${name} did not return its generic success response`);
  }
}

async function seedRoster(
  service: SupabaseClient,
  identities: DisposableAccountIdentities,
): Promise<void> {
  const rows = Object.values(identities.accounts).map((identity, index) => ({
    email: identity.email,
    full_name_en: identity.fullName,
    full_name_ar: identity.fullName,
    athlete_number: `${identities.prefix}-${index + 1}`,
    gender: identity.gender,
  }));
  const { error } = await service.from("invited_guests").insert(rows);
  if (error) throw new Error("Disposable roster setup failed");
}

async function createDisposableAdmin(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
): Promise<string> {
  const { data, error } = await service.auth.admin.createUser({
    email: identity.email,
    password: identity.password,
    email_confirm: true,
    user_metadata: {
      full_name_en: identity.fullName,
      full_name_ar: identity.fullName,
      gender: identity.gender,
    },
  });
  if (error || !data.user) {
    const status = error?.status ?? "no-status";
    const code = error && "code" in error ? String(error.code) : "no-code";
    throw new Error(`Disposable admin creation failed (${status} ${code})`);
  }

  const { data: profile, error: profileError } = await service
    .from("profiles")
    .update({
      activated_at: new Date().toISOString(),
      must_change_password: false,
    })
    .eq("id", data.user.id)
    .select("id")
    .single();
  if (profileError || !profile) throw new Error("Disposable admin profile setup failed");

  const { error: roleError } = await service
    .from("user_roles")
    .insert({ user_id: data.user.id, role: "admin" });
  if (roleError) throw new Error("Disposable admin role setup failed");

  const admin = localClient(environment, environment.anonKey);
  const { data: signIn, error: signInError } = await admin.auth.signInWithPassword({
    email: identity.email,
    password: identity.password,
  });
  if (signInError || !signIn.session) throw new Error("Disposable admin sign-in failed");
  return signIn.session.access_token;
}

async function requestSignup(
  environment: AccountLifecycleEnvironment,
  email: string,
): Promise<void> {
  const result = await invokeLocalFunction(environment, "request-signup", { email });
  assertGenericSuccess(result, "request-signup");
}

async function requestPasswordReset(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  email: string,
  userId: string,
): Promise<void> {
  const before = await readAuthUser(service, userId);
  expect(
    before.recovery_sent_at,
    "the disposable account must not have a pre-existing recovery request",
  ).toBeFalsy();
  const result = await invokeLocalFunction(environment, "request-password-reset", { email });
  assertGenericSuccess(result, "request-password-reset");
  const after = await readAuthUser(service, userId);
  expect(
    after.recovery_sent_at,
    "request-password-reset must issue recovery state before the test creates a controlled link",
  ).toBeTruthy();
}

async function waitForProfile(
  service: SupabaseClient,
  email: string,
): Promise<ProfileState> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const { data, error } = await service
      .from("profiles")
      .select("id, activated_at, must_change_password")
      .eq("email", email)
      .maybeSingle();
    if (error) throw new Error("Disposable profile lookup failed");
    if (data) return data as ProfileState;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Disposable profile was not created");
}

async function readProfile(
  service: SupabaseClient,
  id: string,
): Promise<ProfileState> {
  const { data, error } = await service
    .from("profiles")
    .select("id, activated_at, must_change_password")
    .eq("id", id)
    .single();
  if (error || !data) throw new Error("Disposable profile state could not be read");
  return data as ProfileState;
}

async function readAuthUser(service: SupabaseClient, id: string) {
  const { data, error } = await service.auth.admin.getUserById(id);
  if (error || !data.user) throw new Error("Disposable Auth user state could not be read");
  return data.user;
}

type VerifyRequestAudit = {
  requests: number;
  missingType: number;
};

type GeneratedAuthMaterial = {
  emailOtp: string;
  hashedToken: string;
  verificationType: EmailOtpType;
};

function buildGeneratedLinkParams(
  identity: DisposableAccountIdentity,
  type: "invite" | "magiclink" | "recovery",
) {
  if (type === "recovery") {
    return { type, email: identity.email } as const;
  }

  return {
    type,
    email: identity.email,
    options: {
      data: {
        full_name_en: identity.fullName,
        full_name_ar: identity.fullName,
        gender: identity.gender,
      },
    },
  } as const;
}

function trackedLocalClient(
  environment: AccountLifecycleEnvironment,
  audit: VerifyRequestAudit,
): SupabaseClient {
  return createClient(environment.supabaseUrl.toString(), environment.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const requestUrl = typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
        if (new URL(requestUrl).pathname.endsWith("/auth/v1/verify")) {
          audit.requests += 1;
          if (typeof init?.body !== "string") {
            audit.missingType += 1;
          } else {
            const body = JSON.parse(init.body) as { type?: unknown };
            if (typeof body.type !== "string" || !body.type) audit.missingType += 1;
          }
        }
        return fetch(input, init);
      },
    },
  });
}

async function generateAuthMaterial(
  service: SupabaseClient,
  identity: DisposableAccountIdentity,
  type: "invite" | "magiclink" | "recovery",
): Promise<GeneratedAuthMaterial> {
  const { data, error } = await service.auth.admin.generateLink(
    buildGeneratedLinkParams(identity, type),
  );
  if (
    error
    || !data.properties.email_otp
    || !data.properties.hashed_token
    || !data.properties.verification_type
  ) {
    throw new Error(`Disposable ${type} auth material could not be generated`);
  }
  expect(/^\d{6}$/.test(data.properties.email_otp), "generated email code must be six digits").toBe(true);
  expect(data.properties.verification_type, "generated auth type must remain explicit").toBe(type);

  return {
    emailOtp: data.properties.email_otp,
    hashedToken: data.properties.hashed_token,
    verificationType: data.properties.verification_type as EmailOtpType,
  };
}

async function clientFromGeneratedCode(
  environment: AccountLifecycleEnvironment,
  email: string,
  material: GeneratedAuthMaterial,
): Promise<SupabaseClient> {
  const audit = { requests: 0, missingType: 0 };
  const client = trackedLocalClient(environment, audit);
  const { data: verified, error: verifyError } = await client.auth.verifyOtp({
    email,
    token: material.emailOtp,
    type: material.verificationType,
  });
  if (verifyError || !verified.session) {
    throw new Error("Disposable email-code session could not be verified");
  }
  expect(audit.requests, "code submit must make exactly one verification request").toBe(1);
  expect(audit.missingType, "code verification requests must always include type").toBe(0);
  return client;
}

async function clientFromGeneratedLegacyContinue(
  environment: AccountLifecycleEnvironment,
  material: GeneratedAuthMaterial,
): Promise<SupabaseClient> {
  const audit = { requests: 0, missingType: 0 };
  const client = trackedLocalClient(environment, audit);
  const { data: beforeContinue } = await client.auth.getSession();
  expect(beforeContinue.session, "scanner-like legacy mount must not establish a session").toBeNull();
  expect(audit.requests, "scanner-like legacy mount must not call the verify endpoint").toBe(0);

  const continueExchange = () => client.auth.verifyOtp({
    token_hash: material.hashedToken,
    type: material.verificationType,
  });
  const { data: verified, error: verifyError } = await continueExchange();
  if (verifyError || !verified.session) {
    throw new Error("Disposable legacy session could not be verified");
  }
  expect(audit.requests, "explicit Continue must make exactly one verification request").toBe(1);
  expect(audit.missingType, "legacy verification requests must always include type").toBe(0);
  return client;
}

async function updatePasswordAndFinalize(
  client: SupabaseClient,
  password: string,
): Promise<void> {
  const { data, error } = await client.functions.invoke(
    "complete-password-change",
    { body: { password, completionId: crypto.randomUUID() } },
  );
  if (error || data?.success !== true) {
    throw new Error("Disposable password completion failed");
  }
}

async function signOut(client: SupabaseClient): Promise<void> {
  const { error } = await client.auth.signOut();
  if (error) throw new Error("Disposable sign-out failed");
}

async function verifyPasswordSignIn(
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
  password: string,
): Promise<void> {
  const client = localClient(environment, environment.anonKey);
  const { data, error } = await client.auth.signInWithPassword({
    email: identity.email,
    password,
  });
  if (error || !data.session) throw new Error("Disposable password sign-in failed");
  await signOut(client);
}

function freshPassword(): string {
  return `${crypto.randomUUID()}-Aa1!`;
}

async function activateFromSignup(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
): Promise<ProfileState> {
  await requestSignup(environment, identity.email);
  const pendingProfile = await waitForProfile(service, identity.email);
  const invitedUser = await readAuthUser(service, pendingProfile.id);
  expect(invitedUser.invited_at, "request-signup must create an invited Auth user").toBeTruthy();
  expect(
    pendingProfile.activated_at,
    "a newly invited disposable profile must start pending",
  ).toBeNull();

  const inviteMaterial = await generateAuthMaterial(
    service,
    identity,
    "magiclink",
  );
  const inviteClient = await clientFromGeneratedCode(environment, identity.email, inviteMaterial);
  await updatePasswordAndFinalize(inviteClient, identity.password);
  const activated = await readProfile(service, pendingProfile.id);
  expect(activated.activated_at, "password finalization must leave the profile active").not.toBeNull();
  expect(activated.must_change_password).toBe(false);
  await signOut(inviteClient);
  return activated;
}

async function exercisePrimaryLifecycle(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
): Promise<void> {
  await activateFromSignup(service, environment, identity);
  await verifyPasswordSignIn(environment, identity, identity.password);

  const profile = await waitForProfile(service, identity.email);
  await requestPasswordReset(service, environment, identity.email, profile.id);
  const recoveryMaterial = await generateAuthMaterial(
    service,
    identity,
    "recovery",
  );
  const recovery = await clientFromGeneratedCode(environment, identity.email, recoveryMaterial);
  const resetPassword = freshPassword();
  await updatePasswordAndFinalize(recovery, resetPassword);
  await signOut(recovery);
  await verifyPasswordSignIn(environment, identity, resetPassword);
}

async function exercisePendingRecovery(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
): Promise<void> {
  await requestSignup(environment, identity.email);
  const pendingProfile = await waitForProfile(service, identity.email);
  const invitedUser = await readAuthUser(service, pendingProfile.id);
  expect(invitedUser.invited_at, "pending recovery must begin from an invited Auth user").toBeTruthy();
  expect(
    pendingProfile.activated_at,
    "the recovery subject must still be pending before consuming a recovery session",
  ).toBeNull();

  await requestPasswordReset(service, environment, identity.email, pendingProfile.id);
  const recoveryMaterial = await generateAuthMaterial(
    service,
    identity,
    "recovery",
  );
  const recovery = await clientFromGeneratedLegacyContinue(environment, recoveryMaterial);
  await updatePasswordAndFinalize(recovery, identity.password);
  const activated = await readProfile(service, pendingProfile.id);
  expect(activated.activated_at, "pending-account recovery must activate the profile").not.toBeNull();
  expect(activated.must_change_password).toBe(false);
  await signOut(recovery);
  await verifyPasswordSignIn(environment, identity, identity.password);
}

async function exerciseTemporaryPasswordLifecycle(
  service: SupabaseClient,
  environment: AccountLifecycleEnvironment,
  identity: DisposableAccountIdentity,
  adminAccessToken: string,
): Promise<void> {
  const activated = await activateFromSignup(service, environment, identity);
  const response = await invokeLocalFunction(
    environment,
    "admin-set-temp-password",
    { email: identity.email },
    adminAccessToken,
  );
  if (
    !response
    || typeof response !== "object"
    || (response as { success?: unknown }).success !== true
    || typeof (response as { tempPassword?: unknown }).tempPassword !== "string"
    || !(response as { tempPassword: string }).tempPassword
  ) {
    throw new Error("admin-set-temp-password did not return a temporary credential");
  }
  const temporaryPassword = (response as { tempPassword: string }).tempPassword;

  const flagged = await readProfile(service, activated.id);
  expect(flagged.must_change_password, "temporary issuance must set the force-change flag").toBe(true);

  const target = localClient(environment, environment.anonKey);
  const { data: tempSignIn, error: tempSignInError } = await target.auth.signInWithPassword({
    email: identity.email,
    password: temporaryPassword,
  });
  if (tempSignInError || !tempSignIn.session) {
    throw new Error("Disposable temporary-password sign-in failed");
  }

  const reusedTemporaryPassword = await target.functions.invoke(
    "complete-password-change",
    {
      body: {
        password: temporaryPassword,
        completionId: crypto.randomUUID(),
      },
    },
  );
  expect(
    reusedTemporaryPassword.error,
    "the issued temporary password must never complete its own cycle",
  ).toBeTruthy();
  const stillFlagged = await readProfile(service, activated.id);
  expect(stillFlagged.must_change_password).toBe(true);

  const completedPassword = freshPassword();
  await updatePasswordAndFinalize(target, completedPassword);
  const completed = await readProfile(service, activated.id);
  expect(completed.must_change_password, "completion must clear the force-change flag").toBe(false);
  await signOut(target);
  await verifyPasswordSignIn(environment, identity, completedPassword);
}

function assertDisposablePrefix(prefix: string): void {
  if (!/^e2e-account-[a-f0-9]{12}$/.test(prefix)) {
    throw new Error("Cleanup refused an invalid disposable account prefix");
  }
}

async function listAllAuthUsers(service: SupabaseClient) {
  const users = [];
  const perPage = 1_000;
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error("Disposable auth-user cleanup lookup failed");
    users.push(...data.users);
    if (data.users.length < perPage) return users;
  }
  throw new Error("Disposable auth-user cleanup exceeded the pagination guard");
}

function isPrefixedIdentity(email: string | undefined, prefix: string): boolean {
  return Boolean(
    email?.startsWith(`${prefix}-`)
    && email.endsWith("@example.test"),
  );
}

async function cleanupDisposableAccounts(
  service: SupabaseClient,
  identities: DisposableAccountIdentities,
): Promise<void> {
  assertDisposablePrefix(identities.prefix);
  const emailPattern = `${identities.prefix}-%@example.test`;
  let scopedUsers: Awaited<ReturnType<typeof listAllAuthUsers>> = [];
  let authDiscoveryFailure: Error | null = null;
  try {
    const authUsers = await listAllAuthUsers(service);
    scopedUsers = authUsers.filter(({ email }) => isPrefixedIdentity(email, identities.prefix));
  } catch {
    authDiscoveryFailure = new Error("Disposable auth-user cleanup lookup failed");
  }
  const userIds = scopedUsers.map(({ id }) => id);

  // Auth deletion owns the user_roles/profile cascades. Calling those tables
  // directly would couple cleanup to application ACLs that intentionally deny
  // ordinary REST mutations.
  await runCleanupAttempts(
    [
      ...(authDiscoveryFailure
        ? [{
            label: "Auth user discovery",
            run: async () => {
              throw authDiscoveryFailure;
            },
          }]
        : []),
      {
        label: "OTP rows",
        run: async () => {
          const { error } = await service
            .from("login_otps")
            .delete()
            .like("email", emailPattern);
          if (error) throw new Error("Disposable OTP cleanup failed");
        },
      },
      ...scopedUsers.map((user) => ({
        label: `Auth user ${user.id}`,
        run: async () => {
          const { error } = await service.auth.admin.deleteUser(user.id);
          if (error) throw new Error("Disposable auth-user cleanup failed");
        },
      })),
      {
        label: "roster rows",
        run: async () => {
          const { error } = await service
            .from("invited_guests")
            .delete()
            .like("email", emailPattern);
          if (error) throw new Error("Disposable roster cleanup failed");
        },
      },
    ],
    async () => {
      const [remainingUsers, profiles, roster, otps, roles] = await Promise.all([
        listAllAuthUsers(service),
        service.from("profiles").select("id").like("email", emailPattern),
        service.from("invited_guests").select("email").like("email", emailPattern),
        service.from("login_otps").select("id").like("email", emailPattern),
        userIds.length
          ? service.from("user_roles").select("id").in("user_id", userIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const queryResults = [profiles, roster, otps, roles];
      if (queryResults.some(({ error }) => error)) {
        throw new Error("Disposable cleanup verification failed");
      }
      expect(
        remainingUsers.filter(({ email }) => isPrefixedIdentity(email, identities.prefix)),
        "cleanup must remove every prefixed Auth user",
      ).toHaveLength(0);
      expect(profiles.data, "cleanup must remove every prefixed profile").toHaveLength(0);
      expect(roster.data, "cleanup must remove every prefixed roster row").toHaveLength(0);
      expect(otps.data, "cleanup must remove every prefixed OTP row").toHaveLength(0);
      expect(roles.data, "cleanup must remove every prefixed role row").toHaveLength(0);
    },
  );
}
