import { beforeEach, describe, expect, it, vi } from 'vitest';

// The client fails fast without project values; provide placeholders like a .env would.
vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://unit-test-project.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_unit_test_placeholder');
});

const clientMocks = vi.hoisted(() => ({
  createClient: vi.fn((
    _url: string,
    _key: string,
    _options: { auth: { detectSessionInUrl?: boolean } },
  ) => ({ auth: {} })),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: clientMocks.createClient,
}));

describe('production Supabase client auth callback policy', () => {
  beforeEach(() => {
    vi.resetModules();
    clientMocks.createClient.mockClear();
  });

  it('disables automatic callback detection so page mount cannot spend credentials', async () => {
    await import('./client');

    expect(clientMocks.createClient).toHaveBeenCalledTimes(1);
    const options = clientMocks.createClient.mock.calls[0][2];
    expect(options.auth.detectSessionInUrl).toBe(false);
  });
});
