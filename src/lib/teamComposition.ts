// Per-sport team composition rules for the team builder.
export type RoleCode = 'captain' | 'starter' | 'bench' | 'coach' | 'admin';

export interface TeamComposition {
  starters: number;          // default number of on-field starters
  benchMax: number;          // max bench players
  squadMin?: number;         // min total registered (players + staff)
  squadMax?: number;         // max total registered (players + staff)
  allowCoach: boolean;
  allowAdmin?: boolean;      // supports an "إداري" slot
  positionRequired: boolean;
  needsGoalkeeper?: boolean;
  label: { ar: string; en: string };
}

// Sensible defaults per sport. `starters` may be overridden by tournament.team_size.
// Football: 11 starters + 3 bench players + 1 coach + 1 manager/admin.
export const TEAM_COMPOSITION: Record<string, TeamComposition> = {
  football:   { starters: 11, benchMax: 3,  squadMin: 16, squadMax: 16, allowCoach: true, allowAdmin: true, positionRequired: true, needsGoalkeeper: true, label: { ar: 'كرة قدم', en: 'Football' } },
  padel:      { starters: 2,  benchMax: 2,  squadMin: 2,  squadMax: 4,  allowCoach: false, positionRequired: true,  label: { ar: 'بادل',      en: 'Padel' } },
  volleyball: { starters: 6,  benchMax: 6,  squadMin: 8,  squadMax: 14, allowCoach: true, allowAdmin: true, positionRequired: true, label: { ar: 'كرة طائرة', en: 'Volleyball' } },
  tennis:     { starters: 1,  benchMax: 0,  squadMin: 1,  squadMax: 1,  allowCoach: false, positionRequired: false, label: { ar: 'تنس',       en: 'Tennis' } },
  bowling:    { starters: 1,  benchMax: 0,  squadMin: 1,  squadMax: 1,  allowCoach: false, positionRequired: false, label: { ar: 'بولينج',    en: 'Bowling' } },
  cricket:      { starters: 11, benchMax: 4,  squadMin: 12, squadMax: 15, allowCoach: true,  positionRequired: true,  label: { ar: 'كريكيت',    en: 'Cricket' } },
  table_tennis: { starters: 1,  benchMax: 1,  squadMin: 1,  squadMax: 2,  allowCoach: false, positionRequired: true,  label: { ar: 'تنس الطاولة', en: 'Table Tennis' } },
  esports_fifa: { starters: 1,  benchMax: 0,  squadMin: 1,  squadMax: 1,  allowCoach: false, positionRequired: false, label: { ar: 'إي سبورتس - فيفا', en: 'eSports — FIFA' } },
  esports_tekken: { starters: 1, benchMax: 0, squadMin: 1, squadMax: 1, allowCoach: false, positionRequired: false, label: { ar: 'إي سبورتس - تيكن', en: 'eSports — Tekken' } },
  baloot:       { starters: 2,  benchMax: 0,  squadMin: 2,  squadMax: 2,  allowCoach: false, positionRequired: false, label: { ar: 'بلوت', en: 'Baloot' } },
};

export function getComposition(sportKey: string | null | undefined, teamSize?: number | null): TeamComposition {
  const base = (sportKey && TEAM_COMPOSITION[sportKey]) || TEAM_COMPOSITION.football;
  return { ...base, starters: teamSize && teamSize > 0 ? teamSize : base.starters };
}

export function roleLabel(role: RoleCode, lang: 'ar' | 'en'): string {
  const map: Record<RoleCode, { ar: string; en: string }> = {
    captain: { ar: 'قائد', en: 'Captain' },
    starter: { ar: 'أساسي', en: 'Starter' },
    bench:   { ar: 'احتياطي', en: 'Bench' },
    coach:   { ar: 'مدرب', en: 'Coach' },
    admin:   { ar: 'إداري', en: 'Admin' },
  };
  return lang === 'ar' ? map[role].ar : map[role].en;
}
