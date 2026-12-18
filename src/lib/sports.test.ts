import { describe, it, expect } from 'vitest';
import { SPORT_META, metaFor, sportFamilyKey } from './sports';
import { TEAM_COMPOSITION } from './teamComposition';

describe('sports meta', () => {
  it('has all 9 sports', () => {
    const keys = Object.keys(SPORT_META);
    expect(keys.sort()).toEqual(['bowling', 'cricket', 'esports_fifa', 'esports_tekken', 'football', 'padel', 'table_tennis', 'tennis', 'volleyball']);
  });

  it('every sport has bilingual name + emoji + color token', () => {
    for (const [key, meta] of Object.entries(SPORT_META)) {
      expect(meta.nameAr.length, `${key} nameAr`).toBeGreaterThan(0);
      expect(meta.nameEn.length, `${key} nameEn`).toBeGreaterThan(0);
      expect(meta.emoji.length, `${key} emoji`).toBeGreaterThan(0);
      expect(meta.color, `${key} color`).toMatch(/hsl\(var\(--sport-/);
    }
  });

  it('metaFor returns entry for known keys', () => {
    expect(metaFor('football')?.nameEn).toBe('Football');
    expect(metaFor('bowling')?.emoji).toBe('🎳');
    expect(metaFor('esports_tekken')).toMatchObject({ nameAr: 'إي سبورتس - تيكن', nameEn: 'eSports — Tekken', emoji: '🎮' });
  });

  it('groups both eSports titles into one family', () => {
    expect(sportFamilyKey('esports_fifa')).toBe('esports');
    expect(sportFamilyKey('esports_tekken')).toBe('esports');
    expect(sportFamilyKey('football')).toBe('football');
  });

  it('uses the exact Football roster and individual Tekken composition', () => {
    expect(TEAM_COMPOSITION.football).toMatchObject({
      starters: 11,
      benchMax: 3,
      squadMin: 16,
      squadMax: 16,
      allowCoach: true,
      allowAdmin: true,
    });
    expect(TEAM_COMPOSITION.football.starters + TEAM_COMPOSITION.football.benchMax).toBe(14);
    expect(TEAM_COMPOSITION.esports_tekken).toMatchObject({
      starters: 1,
      benchMax: 0,
      squadMin: 1,
      squadMax: 1,
      allowCoach: false,
      positionRequired: false,
    });
  });

  it('metaFor returns null for unknown / empty', () => {
    expect(metaFor(null)).toBeNull();
    expect(metaFor(undefined)).toBeNull();
    expect(metaFor('')).toBeNull();
    expect(metaFor('cricketball')).toBeNull();
  });
});
