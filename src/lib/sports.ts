// Sport metadata for icons/labels/colors on the client.
// The DB `sports` table holds the source of truth; this map lets us render
// deterministic icons without a lookup on every render.

export type SportKey = 'football' | 'padel' | 'volleyball' | 'tennis' | 'bowling' | 'cricket' | 'table_tennis' | 'esports_fifa' | 'esports_tekken';

export const SPORT_META: Record<SportKey, { nameAr: string; nameEn: string; emoji: string; color: string }> = {
  football:     { nameAr: 'كرة القدم',    nameEn: 'Football',     emoji: '⚽️', color: 'hsl(var(--sport-football))' },
  padel:        { nameAr: 'البادل',       nameEn: 'Padel',        emoji: '🎾', color: 'hsl(var(--sport-padel))' },
  volleyball:   { nameAr: 'كرة الطائرة',  nameEn: 'Volleyball',   emoji: '🏐', color: 'hsl(var(--sport-volleyball))' },
  tennis:       { nameAr: 'التنس الأرضي', nameEn: 'Tennis',       emoji: '🎾', color: 'hsl(var(--sport-tennis))' },
  bowling:      { nameAr: 'البولينج',     nameEn: 'Bowling',      emoji: '🎳', color: 'hsl(var(--sport-bowling))' },
  cricket:      { nameAr: 'الكريكت',      nameEn: 'Cricket',      emoji: '🏏', color: 'hsl(var(--sport-cricket))' },
  table_tennis: { nameAr: 'تنس الطاولة',  nameEn: 'Table Tennis', emoji: '🏓', color: 'hsl(var(--sport-table-tennis))' },
  esports_fifa: { nameAr: 'إي سبورتس - فيفا', nameEn: 'eSports — FIFA', emoji: '🎮', color: 'hsl(var(--sport-esports-fifa))' },
  esports_tekken: { nameAr: 'إي سبورتس - تيكن', nameEn: 'eSports — Tekken', emoji: '🎮', color: 'hsl(var(--sport-esports-fifa))' },
};

export function sportFamilyKey(key: string): string {
  return key === 'esports_fifa' || key === 'esports_tekken' ? 'esports' : key;
}

export function metaFor(key: string | null | undefined) {
  if (!key) return null;
  return SPORT_META[key as SportKey] ?? null;
}
