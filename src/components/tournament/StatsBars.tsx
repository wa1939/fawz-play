import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface Row {
  key: string;
  labelAr: string;
  labelEn: string;
  a: number | string;
  b: number | string;
  unit?: string;
  bar?: boolean; // draw two-sided bar
}

const rowsBySport: Record<string, (s: any) => Row[]> = {
  football: (s) => [
    { key: 'possession', labelAr: 'الاستحواذ', labelEn: 'Possession', a: s.possession?.[0] ?? '-', b: s.possession?.[1] ?? '-', unit: '%', bar: true },
    { key: 'shots', labelAr: 'التسديدات', labelEn: 'Shots', a: s.shots?.[0] ?? 0, b: s.shots?.[1] ?? 0, bar: true },
    { key: 'shots_on_target', labelAr: 'على المرمى', labelEn: 'On target', a: s.shots_on_target?.[0] ?? 0, b: s.shots_on_target?.[1] ?? 0, bar: true },
    { key: 'passes', labelAr: 'التمريرات', labelEn: 'Passes', a: s.passes?.[0] ?? 0, b: s.passes?.[1] ?? 0, bar: true },
    { key: 'pass_accuracy', labelAr: 'دقة التمرير', labelEn: 'Pass accuracy', a: s.pass_accuracy?.[0] ?? '-', b: s.pass_accuracy?.[1] ?? '-', unit: '%' },
    { key: 'fouls', labelAr: 'الأخطاء', labelEn: 'Fouls', a: s.fouls?.[0] ?? 0, b: s.fouls?.[1] ?? 0 },
    { key: 'corners', labelAr: 'الركنيات', labelEn: 'Corners', a: s.corners?.[0] ?? 0, b: s.corners?.[1] ?? 0 },
    { key: 'yellow_cards', labelAr: 'بطاقات صفراء', labelEn: 'Yellow cards', a: s.yellow_cards?.[0] ?? 0, b: s.yellow_cards?.[1] ?? 0 },
    { key: 'red_cards', labelAr: 'بطاقات حمراء', labelEn: 'Red cards', a: s.red_cards?.[0] ?? 0, b: s.red_cards?.[1] ?? 0 },
    { key: 'offsides', labelAr: 'تسللات', labelEn: 'Offsides', a: s.offsides?.[0] ?? 0, b: s.offsides?.[1] ?? 0 },
  ],
  padel: (s) => [
    { key: 'aces', labelAr: 'إرسال ساحق', labelEn: 'Aces', a: s.aces?.[0] ?? 0, b: s.aces?.[1] ?? 0, bar: true },
    { key: 'double_faults', labelAr: 'خطأ مزدوج', labelEn: 'Double faults', a: s.double_faults?.[0] ?? 0, b: s.double_faults?.[1] ?? 0 },
    { key: 'first_serve_pct', labelAr: 'دقة الإرسال الأول', labelEn: '1st serve %', a: s.first_serve_pct?.[0] ?? '-', b: s.first_serve_pct?.[1] ?? '-', unit: '%', bar: true },
    { key: 'winners', labelAr: 'ضربات فائزة', labelEn: 'Winners', a: s.winners?.[0] ?? 0, b: s.winners?.[1] ?? 0, bar: true },
    { key: 'unforced_errors', labelAr: 'أخطاء غير مجبرة', labelEn: 'Unforced errors', a: s.unforced_errors?.[0] ?? 0, b: s.unforced_errors?.[1] ?? 0 },
    { key: 'break_points_won', labelAr: 'كسر إرسال', labelEn: 'Break points won', a: s.break_points_won?.[0] ?? 0, b: s.break_points_won?.[1] ?? 0 },
  ],
  tennis: (s) => rowsBySport.padel(s),
  volleyball: (s) => [
    { key: 'kills', labelAr: 'ضربات ساحقة', labelEn: 'Kills', a: s.kills?.[0] ?? 0, b: s.kills?.[1] ?? 0, bar: true },
    { key: 'blocks', labelAr: 'صدات', labelEn: 'Blocks', a: s.blocks?.[0] ?? 0, b: s.blocks?.[1] ?? 0, bar: true },
    { key: 'aces', labelAr: 'إرسال ساحق', labelEn: 'Aces', a: s.aces?.[0] ?? 0, b: s.aces?.[1] ?? 0 },
    { key: 'errors', labelAr: 'أخطاء', labelEn: 'Errors', a: s.errors?.[0] ?? 0, b: s.errors?.[1] ?? 0 },
    { key: 'digs', labelAr: 'تمريرات دفاعية', labelEn: 'Digs', a: s.digs?.[0] ?? 0, b: s.digs?.[1] ?? 0, bar: true },
  ],
  bowling: (s) => [
    { key: 'strikes', labelAr: 'ضربات كاملة', labelEn: 'Strikes', a: s.strikes?.[0] ?? 0, b: s.strikes?.[1] ?? 0, bar: true },
    { key: 'spares', labelAr: 'شبه كاملة', labelEn: 'Spares', a: s.spares?.[0] ?? 0, b: s.spares?.[1] ?? 0 },
    { key: 'high_game', labelAr: 'أعلى جولة', labelEn: 'High game', a: s.high_game?.[0] ?? '-', b: s.high_game?.[1] ?? '-' },
    { key: 'average', labelAr: 'المعدل', labelEn: 'Average', a: s.average?.[0] ?? '-', b: s.average?.[1] ?? '-' },
  ],
  cricket: (s) => {
    const inn = s.innings || [];
    const a = inn[0] || {};
    const b = inn[1] || {};
    return [
      { key: 'runs', labelAr: 'الجولات', labelEn: 'Runs', a: a.runs ?? '-', b: b.runs ?? '-', bar: true },
      { key: 'wickets', labelAr: 'ويكيت', labelEn: 'Wickets', a: a.wickets ?? '-', b: b.wickets ?? '-' },
      { key: 'overs', labelAr: 'أوفرات', labelEn: 'Overs', a: a.overs ?? '-', b: b.overs ?? '-' },
      { key: 'run_rate', labelAr: 'معدل الجري', labelEn: 'Run rate', a: a.run_rate ?? '-', b: b.run_rate ?? '-' },
      { key: 'fours', labelAr: 'رباعيات', labelEn: 'Fours (4s)', a: s.boundaries_4s?.[0] ?? 0, b: s.boundaries_4s?.[1] ?? 0 },
      { key: 'sixes', labelAr: 'سداسيات', labelEn: 'Sixes (6s)', a: s.boundaries_6s?.[0] ?? 0, b: s.boundaries_6s?.[1] ?? 0 },
      { key: 'extras', labelAr: 'إضافات', labelEn: 'Extras', a: s.extras?.[0] ?? 0, b: s.extras?.[1] ?? 0 },
    ];
  },
};

interface Props {
  sport: string;
  stats: Record<string, any>;
  nameA: string;
  nameB: string;
}

const StatsBars: React.FC<Props> = ({ sport, stats, nameA, nameB }) => {
  const { t } = useLanguage();
  const builder = rowsBySport[sport] || rowsBySport.football;
  const rows = builder(stats || {});
  if (!rows.length) return null;

  return (
    <div className="bg-card rounded-md border border-border shadow-card overflow-hidden">
      <div className="grid grid-cols-3 items-center px-4 py-3 border-b border-border bg-muted/40">
        <p className="text-xs font-bold truncate text-start" dir="auto">{nameA}</p>
        <p className="text-[10px] font-bold text-muted-foreground text-center uppercase tracking-wide">{t('الإحصائيات', 'Team stats')}</p>
        <p className="text-xs font-bold truncate text-end" dir="auto">{nameB}</p>
      </div>
      <div className="divide-y divide-border">
        {rows.map((row) => {
          const numA = Number(row.a);
          const numB = Number(row.b);
          const total = (isFinite(numA) ? numA : 0) + (isFinite(numB) ? numB : 0);
          const pctA = total > 0 && isFinite(numA) ? (numA / total) * 100 : 50;
          return (
            <div key={row.key} className="px-4 py-2.5">
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
                <span className="text-sm font-bold tabular-nums min-w-[2.5rem] text-start">{String(row.a)}{row.unit || ''}</span>
                <span className="text-[11px] text-muted-foreground text-center">{t(row.labelAr, row.labelEn)}</span>
                <span className="text-sm font-bold tabular-nums min-w-[2.5rem] text-end">{String(row.b)}{row.unit || ''}</span>
              </div>
              {row.bar && (
                <div className="mt-1.5 flex h-1.5 rounded-full overflow-hidden bg-muted">
                  <div className="bg-primary" style={{ width: `${pctA}%` }} />
                  <div className="bg-court" style={{ width: `${100 - pctA}%` }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default StatsBars;
