import { afterEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({ env: {} as Record<string, string> }))

vi.stubEnv('VITE_AUTH_PROVIDERS', hoisted.env.VITE_AUTH_PROVIDERS ?? '')

describe('SSO provider grammar', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('parses every documented token form', async () => {
    const { parseAuthProviders } = await import('./sso')
    const entries = parseAuthProviders('google, azure:Microsoft, microsoft, keycloak, custom:acme:Acme SSO, custom:okta:Okta OIDC, saml:Staff SSO, saml-id:11111111-2222-3333-4444-555555555555:Staff IdP', { scopes: 'openid', queryParams: { hd: 'example.com' } })
    expect(entries.map((entry) => [entry.id, entry.kind, entry.label])).toEqual([
      ['google', 'oauth', 'Sign in with Google'],
      ['azure', 'oauth', 'Microsoft'],
      ['keycloak', 'oauth', 'Sign in with Keycloak'],
      ['custom:acme', 'oauth', 'Acme SSO'],
      ['custom:okta', 'oauth', 'Okta OIDC'],
      ['saml', 'saml', 'Staff SSO'],
      ['11111111-2222-3333-4444-555555555555', 'saml-id', 'Staff IdP'],
    ])
    // `microsoft` is an alias of `azure`: the duplicate kind is dropped.
    expect(entries.filter((entry) => entry.id === 'azure')).toHaveLength(1)
    expect(parseAuthProviders('microsoft')[0]).toMatchObject({ id: 'azure', label: 'Sign in with Microsoft' })
    for (const entry of entries) {
      expect(entry.scopes).toBe('openid')
      expect(entry.queryParams).toEqual({ hd: 'example.com' })
    }
  })

  it('drops malformed custom/oidc tokens and tolerates blanks', async () => {
    const { parseAuthProviders } = await import('./sso')
    expect(parseAuthProviders(' custom , oidc , ,github:')).toEqual([{ id: 'github', label: 'Sign in with GitHub', kind: 'oauth' }])
    expect(parseAuthProviders('')).toEqual([])
    expect(parseAuthProviders(undefined)).toEqual([])
  })

  it('parses query params from the k=v|k=v form', async () => {
    const { parseQueryParams } = await import('./sso')
    expect(parseQueryParams('hd=example.com|prompt=select_account')).toEqual({ hd: 'example.com', prompt: 'select_account' })
    expect(parseQueryParams('=x')).toBeUndefined()
    expect(parseQueryParams('')).toBeUndefined()
  })

  it('reads the module-level provider list and password flag from the environment', async () => {
    vi.stubEnv('VITE_AUTH_PROVIDERS', 'google,saml')
    vi.stubEnv('VITE_AUTH_PASSWORD_DISABLED', 'true')
    vi.resetModules()
    const { AUTH_PROVIDERS, PASSWORD_LOGIN_DISABLED } = await import('./sso')
    expect(AUTH_PROVIDERS.map((entry) => entry.id)).toEqual(['google', 'saml'])
    expect(PASSWORD_LOGIN_DISABLED).toBe(true)
  })
})
