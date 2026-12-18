import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Trophy, Medal, Star, Target, Award as AwardIcon, Shield, Users, Megaphone, ClipboardList } from 'lucide-react';

const styleByType: Record<string, { icon: React.ReactNode; tone: string; ring: string }> = {
  first_place: { icon: <Trophy className="w-4 h-4" />,   tone: ' from-yellow-300 to-amber-500 text-white',       ring: 'ring-amber-300/40' },
  champion:    { icon: <Trophy className="w-4 h-4" />,   tone: ' from-yellow-300 to-amber-500 text-white',       ring: 'ring-amber-300/40' },
  second_place:{ icon: <Medal className="w-4 h-4" />,    tone: ' from-slate-200 to-slate-400 text-slate-800',    ring: 'ring-slate-300/40' },
  runner_up:   { icon: <Medal className="w-4 h-4" />,    tone: ' from-slate-200 to-slate-400 text-slate-800',    ring: 'ring-slate-300/40' },
  third_place: { icon: <Medal className="w-4 h-4" />,    tone: ' from-amber-500 to-amber-700 text-amber-50',    ring: 'ring-amber-500/40' },
  mvp:         { icon: <Star className="w-4 h-4" />,     tone: ' /80  text-primary-foreground', ring: 'ring-primary/30' },
  best_player: { icon: <Star className="w-4 h-4" />,     tone: ' /80  text-primary-foreground', ring: 'ring-primary/30' },
  top_scorer:  { icon: <Target className="w-4 h-4" />,   tone: ' from-orange-400  text-white',      ring: 'ring-orange-300/40' },
  best_gk:     { icon: <Shield className="w-4 h-4" />,   tone: ' from-sky-400 to-sky-600 text-white',            ring: 'ring-sky-300/40' },
  best_coach:  { icon: <ClipboardList className="w-4 h-4" />, tone: ' from-indigo-400 to-indigo-600 text-white', ring: 'ring-indigo-300/40' },
  best_fan:    { icon: <Megaphone className="w-4 h-4" />,tone: ' from-pink-400 to-rose-500 text-white',          ring: 'ring-pink-300/40' },
  ideal_team:  { icon: <Users className="w-4 h-4" />,    tone: '  /70 text-white',       ring: 'ring-fawz-teal/30' },
  fair_play:   { icon: <Star className="w-4 h-4" />,     tone: ' from-emerald-400 to-emerald-600 text-white',    ring: 'ring-emerald-300/40' },
};

export const AWARD_LABELS: Record<string, { ar: string; en: string }> = {
  first_place:  { ar: 'المركز الأول', en: '1st Place' },
  second_place: { ar: 'المركز الثاني', en: '2nd Place' },
  third_place:  { ar: 'المركز الثالث', en: '3rd Place' },
  champion:     { ar: 'البطل', en: 'Champion' },
  runner_up:    { ar: 'الوصيف', en: 'Runner-up' },
  mvp:          { ar: 'أفضل لاعب في البطولة', en: 'MVP' },
  best_player:  { ar: 'أفضل لاعب', en: 'Best Player' },
  top_scorer:   { ar: 'الهداف', en: 'Top Scorer' },
  best_gk:      { ar: 'أفضل حارس', en: 'Best Goalkeeper' },
  best_coach:   { ar: 'أفضل مدرب', en: 'Best Coach' },
  best_fan:     { ar: 'أفضل جمهور', en: 'Best Fans' },
  ideal_team:   { ar: 'الفريق المثالي', en: 'Team of the Tournament' },
  fair_play:    { ar: 'اللعب النظيف', en: 'Fair Play' },
};

interface Props {
  awards: any[];
}

const AwardsStrip: React.FC<Props> = ({ awards }) => {
  const { t, lang } = useLanguage();
  if (!awards?.length) return null;

  return (
    <div className="bg-card rounded-md p-4 border border-border shadow-card">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <AwardIcon className="w-4 h-4 text-primary" />
          {t('التكريمات', 'Awards & Honors')}
        </h3>
        <span className="text-[10px] text-muted-foreground tabular-nums">
          {awards.length} {t('تكريم', awards.length === 1 ? 'award' : 'awards')}
        </span>
      </div>

      <ul className="divide-y divide-border/60">
        {awards.map((a: any) => {
          const style = styleByType[a.award_type] || {
            icon: <Trophy className="w-4 h-4" />,
            tone: 'bg-muted text-muted-foreground',
            ring: 'ring-border/40',
          };
          const fallback = AWARD_LABELS[a.award_type];
          const label = (lang === 'ar' ? (a.label_ar || a.label_en) : (a.label_en || a.label_ar))
            || (fallback ? (lang === 'ar' ? fallback.ar : fallback.en) : a.award_type);
          const winner = a.team?.name;
          return (
            <li key={a.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className={`w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0 shadow-sm ring-1 ${style.ring} ${style.tone}`}>
                {style.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground/80">
                  {label}
                </p>
                <p className="text-sm font-bold truncate leading-tight" dir="auto">
                  {winner || t('لم يُحدد', 'To be announced')}
                </p>
                {a.note && (
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5" dir="auto">
                    {a.note}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default AwardsStrip;
