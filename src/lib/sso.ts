/**
 * Sign-in provider configuration, driven entirely by build-time environment.
 *
 *   VITE_AUTH_PROVIDERS=google,azure:Microsoft,keycloak,custom:acme:Acme SSO,saml,saml-id:<uuid>
 *
 * Token grammar (comma separated) — names follow @supabase/auth-js `Provider`:
 *   <provider>              Supabase built-in OAuth/OIDC provider: google, azure (Microsoft Entra ID),
 *                           keycloak, github, gitlab, apple, facebook, bitbucket, discord, figma, kakao,
 *                           linkedin, linkedin_oidc, notion, slack, slack_oidc, spotify, twitch, twitter, x,
 *                           workos, zoom, fly. `microsoft` is accepted as an alias of `azure`.
 *   <provider>:<Label>      same, with a custom button label
 *   custom:<id>[:<Label>]   any other OIDC provider (Okta, Auth0, Entra via custom app, …) added in the
 *                           Supabase dashboard as a "Custom" provider with identifier <id>
 *   saml[:<Label>]          SAML 2.0 SSO → signInWithSSO({ domain }) (asks for the club email first)
 *   saml-id:<providerId>[:<Label>]  SAML 2.0 connection by its Supabase provider UUID →
 *                           signInWithSSO({ providerId }). Supabase has no OIDC-by-provider-UUID flow.
 *
 * Shared options:
 *   VITE_AUTH_SCOPES        extra OAuth scopes (space separated), e.g. "openid profile"
 *   VITE_AUTH_QUERY_PARAMS  extra authorize query params (k=v|k=v), e.g. "hd=example.com"
 *   VITE_AUTH_PASSWORD_DISABLED=true  hide the password form (SSO-only deployments)
 */
import type { Provider } from '@supabase/supabase-js';

export type SsoEntryKind = 'oauth' | 'saml' | 'saml-id';

export interface SsoEntry {
  /** Identifier sent to Supabase (`provider` for OAuth, `domain`-less SAML label, or `providerId` for saml-id). */
  id: string;
  /** Button label. */
  label: string;
  kind: SsoEntryKind;
  scopes?: string;
  queryParams?: Record<string, string>;
}

export interface SsoDefaults {
  scopes?: string;
  queryParams?: Record<string, string>;
}

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  azure: 'Microsoft',
  microsoft: 'Microsoft',
  keycloak: 'Keycloak',
  github: 'GitHub',
  gitlab: 'GitLab',
  apple: 'Apple',
  facebook: 'Facebook',
  bitbucket: 'Bitbucket',
  slack: 'Slack',
  slack_oidc: 'Slack',
  discord: 'Discord',
  notion: 'Notion',
  figma: 'Figma',
  linkedin: 'LinkedIn',
  linkedin_oidc: 'LinkedIn',
  workos: 'WorkOS',
  zoom: 'Zoom',
  kakao: 'Kakao',
  spotify: 'Spotify',
  twitch: 'Twitch',
  twitter: 'X',
  x: 'X',
  fly: 'Fly.io',
};

/** Every id the installed @supabase/auth-js accepts as `provider` (see node_modules/@supabase/auth-js …/lib/types.d.ts). */
export const BUILTIN_PROVIDERS = Object.keys(PROVIDER_LABELS);

/** `microsoft` is accepted as a friendlier alias for Supabase's `azure` provider id. */
const PROVIDER_ALIASES: Record<string, string> = { microsoft: 'azure' };

const capitalize = (value: string) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

export const parseQueryParams = (raw: string | undefined): Record<string, string> | undefined => {
  const text = String(raw ?? '').trim();
  if (!text) return undefined;
  const params: Record<string, string> = {};
  for (const pair of text.split('|')) {
    const [key, value = ''] = pair.split('=');
    if (key?.trim()) params[key.trim()] = value.trim();
  }
  return Object.keys(params).length ? params : undefined;
};

export const parseAuthProviders = (raw: string | undefined, defaults: SsoDefaults = {}): SsoEntry[] => {
  const base = {
    scopes: String(defaults.scopes ?? '').trim() || undefined,
    queryParams: defaults.queryParams,
  };
  const entries: SsoEntry[] = [];
  const seen = new Set<string>();

  for (const token of String(raw ?? '').split(',').map((item) => item.trim()).filter(Boolean)) {
    const [head, second, third] = token.split(':');
    let entry: SsoEntry;
    if (head === 'saml') {
      entry = { id: 'saml', label: second || 'Sign in with SSO (SAML)', kind: 'saml', ...base };
    } else if (head === 'saml-id') {
      if (!second) continue;
      entry = { id: second, label: third || 'Sign in with SSO (SAML)', kind: 'saml-id', ...base };
    } else if (head === 'custom') {
      if (!second) continue;
      entry = { id: `custom:${second}`, label: third || `Sign in with ${capitalize(second)}`, kind: 'oauth', ...base };
    } else {
      const id = PROVIDER_ALIASES[head] ?? head;
      // Unknown ids are not Supabase providers; the dashboard's "Custom" providers must be addressed
      // as `custom:<id>` so a typo cannot reach signInWithOAuth and fail live.
      if (!PROVIDER_LABELS[id]) continue;
      entry = { id, label: second || `Sign in with ${PROVIDER_LABELS[id] ?? capitalize(id)}`, kind: 'oauth', ...base };
    }
    if (seen.has(entry.id + entry.kind)) continue;
    seen.add(entry.id + entry.kind);
    entries.push(entry);
  }
  return entries;
};

const truthy = (value: unknown) => ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());

export const env = import.meta.env;

export const AUTH_PROVIDERS: SsoEntry[] = parseAuthProviders(String(env.VITE_AUTH_PROVIDERS ?? ''), {
  scopes: String(env.VITE_AUTH_SCOPES ?? ''),
  queryParams: parseQueryParams(String(env.VITE_AUTH_QUERY_PARAMS ?? '')),
});

export const PASSWORD_LOGIN_DISABLED = truthy(env.VITE_AUTH_PASSWORD_DISABLED);

export const isOAuthProvider = (id: string): id is Provider => typeof id === 'string' && id.length > 0;
