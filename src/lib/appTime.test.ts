import { afterEach, describe, expect, it, vi } from 'vitest'

describe('app time helpers', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

  it('converts wall-clock input to ISO using the zone offset at that instant (fixed offset zone)', async () => {
    const { localToIso, isoToLocal } = await import('./appTime')
    expect(localToIso('2026-10-07T16:00', 'Asia/Riyadh')).toBe('2026-10-07T13:00:00.000Z')
    expect(isoToLocal('2026-10-07T13:00:00+00:00', 'Asia/Riyadh')).toBe('2026-10-07T16:00')
  })

  it('handles daylight-saving transitions', async () => {
    const { localToIso, isoToLocal, zoneOffsetMinutes } = await import('./appTime')
    // New York: EDT (UTC-4) in July, EST (UTC-5) in January.
    expect(zoneOffsetMinutes('America/New_York', Date.UTC(2026, 6, 1))).toBe(-240)
    expect(zoneOffsetMinutes('America/New_York', Date.UTC(2026, 0, 1))).toBe(-300)
    expect(localToIso('2026-07-01T09:00', 'America/New_York')).toBe('2026-07-01T13:00:00.000Z')
    expect(localToIso('2026-01-01T09:00', 'America/New_York')).toBe('2026-01-01T14:00:00.000Z')
    expect(isoToLocal('2026-01-01T14:00:00Z', 'America/New_York')).toBe('2026-01-01T09:00')
  })

  it('defaults to the configured instance timezone', async () => {
    vi.stubEnv('VITE_APP_TIMEZONE', 'Asia/Riyadh')
    const { localToIso, isoToLocal, formatAppDateTime, isValidTimeZone } = await import('./appTime')
    expect(localToIso('2026-10-07T16:00')).toBe('2026-10-07T13:00:00.000Z')
    expect(isoToLocal('2026-10-07T13:00:00Z')).toBe('2026-10-07T16:00')
    expect(formatAppDateTime('2026-10-07T13:00:00Z', 'en-GB')).toContain('2026')
    expect(isoToLocal(null)).toBe('')
    expect(isValidTimeZone('Asia/Riyadh')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false)
  })

  it('rejects impossible wall-clock values', async () => {
    const { localToIso } = await import('./appTime')
    expect(() => localToIso('2026-13-01T10:00', 'UTC')).toThrow('Invalid local date/time')
    expect(() => localToIso('2026-02-30T10:00', 'UTC')).toThrow('Invalid local date/time')
    expect(() => localToIso('2026-10-07 10:00', 'UTC')).toThrow('Invalid local date/time')
  })
})
