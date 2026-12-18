import React from 'react';
import { positionLabel, skillLabel } from '@/lib/positions';
import { Lang } from '@/lib/format';
import { Award } from 'lucide-react';

interface Props {
  profile: {
    position?: string | null;
    secondary_position?: string | null;
    skill_level?: number | null;
    years_playing?: number | null;
    bio?: string | null;
    looking_for_team?: boolean | null;
  };
  sportKey: string;
  sportName: string;
  lang: Lang;
  endorsements?: number;
}

const PlayerSportProfileCard: React.FC<Props> = ({ profile, sportKey, sportName, lang, endorsements = 0 }) => {
  const skill = profile.skill_level || 0;
  return (
    <div className="bg-card rounded-md border border-border shadow-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-bold text-sm" dir="auto">{sportName}</p>
        {sportKey === 'football' && profile.looking_for_team && (
          <span className="text-[10px] font-black uppercase tracking-wide text-primary bg-primary/10 rounded-full px-2 py-0.5">
            {lang === 'ar' ? 'متاح' : 'Available'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {profile.position && (
          <span className="text-xs font-bold bg-primary text-primary-foreground rounded-full px-2.5 py-0.5">
            {positionLabel(sportKey, profile.position, lang)}
          </span>
        )}
        {profile.secondary_position && (
          <span className="text-[11px] font-semibold bg-primary/15 text-primary rounded-full px-2 py-0.5">
            {positionLabel(sportKey, profile.secondary_position, lang)}
          </span>
        )}
        <span className="text-xs text-muted-foreground">
          {'●'.repeat(skill)}<span className="opacity-30">{'●'.repeat(5 - skill)}</span> · {skillLabel(skill, lang)}
        </span>
        {profile.years_playing ? (
          <span className="text-[11px] text-muted-foreground">· {profile.years_playing} {lang === 'ar' ? 'سنة' : 'yrs'}</span>
        ) : null}
        {endorsements > 0 && (
          <span className="text-[11px] font-bold text-amber-500 flex items-center gap-1"><Award className="w-3 h-3" /> {endorsements}</span>
        )}
      </div>
      {profile.bio && <p className="text-xs text-muted-foreground" dir="auto">{profile.bio}</p>}
    </div>
  );
};

export default PlayerSportProfileCard;
