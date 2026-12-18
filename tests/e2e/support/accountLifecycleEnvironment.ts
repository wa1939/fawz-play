export type AccountLifecycleEnvironmentInput = Record<string, string | undefined>;

export type AccountLifecycleEnvironment = {
  supabaseUrl: URL;
  anonKey: string;
  serviceRoleKey: string;
};

export type DisposableAccountRole =
  | "primary"
  | "pending"
  | "admin"
  | "temporary";

export type DisposableAccountIdentity = {
  email: string;
  password: string;
  fullName: string;
  gender: "male" | "female";
};

export type DisposableAccountIdentities = {
  prefix: string;
  accounts: Record<DisposableAccountRole, DisposableAccountIdentity>;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function isAccountLifecycleEnabled(input: AccountLifecycleEnvironmentInput): boolean {
  return input.RUN_ACCOUNT_LIFECYCLE_E2E === "1";
}

function required(input: AccountLifecycleEnvironmentInput, name: string): string {
  const value = input[name]?.trim();
  if (!value) throw new Error(`${name} is required for local account lifecycle E2E`);
  return value;
}

function parseLoopbackSupabaseUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("E2E_ACCOUNT_SUPABASE_URL must be an absolute http(s) URL");
  }

  if (url.username || url.password) {
    throw new Error("E2E_ACCOUNT_SUPABASE_URL must not contain embedded credentials");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("E2E_ACCOUNT_SUPABASE_URL must be an absolute http(s) URL");
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!LOOPBACK_HOSTS.has(hostname)) {
    throw new Error("Account lifecycle E2E requires a loopback Supabase URL");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("E2E_ACCOUNT_SUPABASE_URL must identify the loopback Supabase origin");
  }

  return url;
}

export function parseAccountLifecycleEnvironment(
  input: AccountLifecycleEnvironmentInput,
): AccountLifecycleEnvironment {
  if (!isAccountLifecycleEnabled(input)) {
    throw new Error("RUN_ACCOUNT_LIFECYCLE_E2E=1 is required");
  }

  // Validate the mutation target before reading secret-bearing values. An
  // accidental remote URL therefore fails before credentials are considered.
  const supabaseUrl = parseLoopbackSupabaseUrl(
    required(input, "E2E_ACCOUNT_SUPABASE_URL"),
  );

  return {
    supabaseUrl,
    anonKey: required(input, "E2E_ACCOUNT_SUPABASE_ANON_KEY"),
    serviceRoleKey: required(input, "E2E_ACCOUNT_SUPABASE_SERVICE_ROLE_KEY"),
  };
}

function makePassword(): string {
  return `${crypto.randomUUID()}-Aa1!`;
}

export function createDisposableAccountIdentities(): DisposableAccountIdentities {
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const prefix = `e2e-account-${token}`;
  const identity = (
    role: DisposableAccountRole,
    gender: DisposableAccountIdentity["gender"],
  ): DisposableAccountIdentity => ({
    email: `${prefix}-${role}@example.test`,
    password: makePassword(),
    fullName: `${prefix}-${role}`,
    gender,
  });

  return {
    prefix,
    accounts: {
      primary: identity("primary", "male"),
      pending: identity("pending", "female"),
      admin: identity("admin", "male"),
      temporary: identity("temporary", "female"),
    },
  };
}
