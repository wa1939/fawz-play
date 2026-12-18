import { beforeEach, describe, expect, it, vi } from 'vitest'
import { needsOnboarding, onboardingKey } from './onboarding'

describe('needsOnboarding', () => {
  const values = new Map<string, string>()

  beforeEach(() => {
    values.clear()
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: vi.fn((key: string) => values.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => values.set(key, value)),
        removeItem: vi.fn((key: string) => values.delete(key)),
        clear: vi.fn(() => values.clear()),
      },
    })
  })

  it('shows onboarding once even when an imported profile already has a name', () => {
    expect(
      needsOnboarding('athlete-1', {
        full_name_ar: 'لاعب',
        full_name_en: 'Athlete',
      }),
    ).toBe(true)
  })

  it('does not show onboarding after this athlete completed or skipped it', () => {
    localStorage.setItem(onboardingKey('athlete-1'), '1')

    expect(
      needsOnboarding('athlete-1', {
        full_name_ar: 'لاعب',
        full_name_en: 'Athlete',
      }),
    ).toBe(false)
  })

  it('does not route before a user identity exists', () => {
    expect(needsOnboarding(null, null)).toBe(false)
  })
})
