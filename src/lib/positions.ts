// Sport-specific positions and metadata for player profiles.

export type PositionOption = { code: string; ar: string; en: string };

export const FOOTBALL_POSITION_CODES = [
  'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST',
] as const;

export type FootballPositionCode = (typeof FOOTBALL_POSITION_CODES)[number];

const FOOTBALL_POSITION_LABELS: Record<FootballPositionCode, Omit<PositionOption, 'code'>> = {
  GK: { ar: 'حارس', en: 'Goalkeeper' },
  CB: { ar: 'قلب دفاع', en: 'Center-back' },
  LB: { ar: 'ظهير أيسر', en: 'Left-back' },
  RB: { ar: 'ظهير أيمن', en: 'Right-back' },
  CDM: { ar: 'مدافع مرتكز', en: 'Defensive mid' },
  CM: { ar: 'وسط', en: 'Center mid' },
  CAM: { ar: 'صانع ألعاب', en: 'Attacking mid' },
  LW: { ar: 'جناح أيسر', en: 'Left wing' },
  RW: { ar: 'جناح أيمن', en: 'Right wing' },
  ST: { ar: 'مهاجم', en: 'Striker' },
};

export const POSITIONS: Record<string, PositionOption[]> = {
  football: FOOTBALL_POSITION_CODES.map((code) => ({ code, ...FOOTBALL_POSITION_LABELS[code] })),
  padel: [
    { code: 'RIGHT', ar: 'الجهة اليمنى', en: 'Right side' },
    { code: 'LEFT',  ar: 'الجهة اليسرى', en: 'Left side' },
    { code: 'BOTH',  ar: 'مرن', en: 'Either' },
  ],
  volleyball: [
    { code: 'SETTER',  ar: 'معد', en: 'Setter' },
    { code: 'OUTSIDE', ar: 'ضارب أطراف', en: 'Outside hitter' },
    { code: 'OPP',     ar: 'ضارب معاكس', en: 'Opposite' },
    { code: 'MIDDLE',  ar: 'وسط', en: 'Middle blocker' },
    { code: 'LIBERO',  ar: 'ليبيرو', en: 'Libero' },
  ],
  tennis: [
    { code: 'SINGLES', ar: 'فردي', en: 'Singles' },
    { code: 'DOUBLES', ar: 'زوجي', en: 'Doubles' },
    { code: 'BOTH',    ar: 'الاثنين', en: 'Either' },
  ],
  bowling: [
    { code: 'RH', ar: 'يد يمنى', en: 'Right-handed' },
    { code: 'LH', ar: 'يد يسرى', en: 'Left-handed' },
  ],
  cricket: [
    { code: 'BAT',  ar: 'ضارب', en: 'Batter' },
    { code: 'BOWL', ar: 'رامي', en: 'Bowler' },
    { code: 'AR',   ar: 'كل الأدوار', en: 'All-rounder' },
    { code: 'WK',   ar: 'حارس مرمى', en: 'Wicketkeeper' },
  ],
  table_tennis: [
    { code: 'SINGLES', ar: 'فردي', en: 'Singles' },
    { code: 'DOUBLES', ar: 'زوجي', en: 'Doubles' },
    { code: 'BOTH',    ar: 'الاثنين', en: 'Either' },
  ],
  esports_fifa: [
    { code: 'SOLO',   ar: 'فردي (1 ضد 1)', en: 'Solo (1v1)' },
    { code: 'DUO',    ar: 'زوجي (2 ضد 2)', en: 'Duo (2v2)' },
    { code: 'CO_OP',  ar: 'تعاوني', en: 'Co-op' },
  ],
};

export const SKILL_LEVELS: { level: number; ar: string; en: string }[] = [
  { level: 1, ar: 'مبتدئ', en: 'Beginner' },
  { level: 2, ar: 'هاوٍ', en: 'Casual' },
  { level: 3, ar: 'متوسط', en: 'Intermediate' },
  { level: 4, ar: 'متقدم', en: 'Advanced' },
  { level: 5, ar: 'محترف', en: 'Expert' },
];

export function positionLabel(sportKey: string | null | undefined, code: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!sportKey || !code) return '';
  const list = POSITIONS[sportKey] || [];
  const found = list.find((p) => p.code === code);
  if (!found) return code;
  return lang === 'ar' ? found.ar : found.en;
}

export function skillLabel(level: number, lang: 'ar' | 'en'): string {
  const s = SKILL_LEVELS.find((x) => x.level === level);
  if (!s) return String(level);
  return lang === 'ar' ? s.ar : s.en;
}

export const AVAILABILITY_OPTIONS = [
  { code: 'weekdays', ar: 'أيام الأسبوع', en: 'Weekdays' },
  { code: 'weekends', ar: 'عطلة نهاية الأسبوع', en: 'Weekends' },
  { code: 'evenings', ar: 'المساء', en: 'Evenings' },
  { code: 'mornings', ar: 'الصباح', en: 'Mornings' },
];
