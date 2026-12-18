import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { fmtTime, fmtTimeWindow } from '@/lib/format';
import { presentMatchStatus } from '@/features/tournament/presentation/matchStatus';
import { MatchStatusBadge } from '@/features/tournament/presentation/MatchStatusBadge';
import { metaFor } from '@/lib/sports';
import { MapPin, Star } from 'lucide-react';
import { sportColor } from './SportAccent';
import { DivisionBadge } from '@/features/tournament/presentation/DivisionBadge';

interface Props {
  m: any;
  showSport?: boolean;
  /** Override default navigation — used by the tournament page to open a preview sheet
   *  instead of leaving the page. */
  onSelect?: (m: any) => void;
}

const MatchRow: React.FC<Props> = ({ m, showSport = false, onSelect }) => {
  const nav = useNavigate();
  const { t, lang, dir } = useLanguage();
  const sport = metaFor(m.sport?.key);
  const status = presentMatchStatus(m.status, lang, { scheduledAt: m.scheduled_at, minute: m.minute, period: m.current_period });
  const stats = m.match_stats || {};
  const mvp = stats.mvp_name;
  const isLive = status.tone === 'live';
  const winA = m.winner_id && m.winner_id === m.team_a?.id;
  const winB = m.winner_id && m.winner_id === m.team_b?.id;

  const nameA = m.team_a?.name || '—';
  const nameB = m.team_b?.name || '—';
  const scoreText = `${m.score_a ?? '–'}:${m.score_b ?? '–'}`;
  const ariaLabel = `${nameA} ${scoreText} ${nameB} — ${status.label}`;

  return (
    <button
      onClick={() => onSelect ? onSelect(m) : nav(`/tournaments/${m.tournament_id}/match/${m.id}`)}
      aria-label={ariaLabel}
      className={`relative w-full bg-card rounded-md ps-4 pe-3 py-3 border shadow-card text-start hover:shadow-elevated transition-shadow overflow-hidden ${ isLive ? 'border-status-live/40' : 'border-border' }`}
      style={{ boxShadow: isLive ? `inset ${dir === 'rtl' ? '-4px' : '4px'} 0 0 0 hsl(var(--status-live))` : `inset ${dir === 'rtl' ? '-4px' : '4px'} 0 0 0 ${sportColor(m.sport?.key)}` }}
    >
      <div className="flex items-center justify-between mb-1.5 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1" dir="auto">
          {showSport && sport && <span>{sport.emoji} {t(sport.nameAr, sport.nameEn)} •</span>}
          {t('الجولة', 'R')}{m.round}
          {m.scheduled_at && <span className="ms-1">• {fmtTimeWindow(m.scheduled_at, (m as { scheduled_end_at?: string | null }).scheduled_end_at, lang)}</span>}
        </span>
        <MatchStatusBadge status={m.status} lang={lang} scheduledAt={m.scheduled_at} minute={m.minute} period={m.current_period} />
      </div>
      {m.tournament?.gender_division && <div className="mb-2"><DivisionBadge division={m.tournament.gender_division} lang={lang} /></div>}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="min-w-0">
          <p className={`text-sm truncate ${winA ? 'font-black text-primary' : 'font-semibold'}`} dir="auto">
            {winA && '🏆 '}{m.team_a?.name || '—'}
          </p>
        </div>
        <div className={`text-lg font-black tabular-nums whitespace-nowrap ${isLive ? 'text-status-live' : ''}`}>
          {m.score_a ?? '–'} <span className="text-muted-foreground mx-1">:</span> {m.score_b ?? '–'}
        </div>
        <div className="min-w-0 text-end">
          <p className={`text-sm truncate ${winB ? 'font-black text-primary' : 'font-semibold'}`} dir="auto">
            {m.team_b?.name || '—'}{winB && ' 🏆'}
          </p>
        </div>
      </div>
      {(mvp || m.venue || stats.top_scorer_now) && (
        <div className="mt-1.5 flex items-center gap-3 text-[10px] text-muted-foreground flex-wrap">
          {mvp && (
            <span className="flex items-center gap-1" dir="auto">
              <Star className="w-3 h-3 text-yellow-500" />
              <span className="font-semibold text-foreground/80">{mvp}</span>
              {typeof stats.mvp_rating === 'number' && <span className="text-primary font-bold tabular-nums">{stats.mvp_rating.toFixed(1)}</span>}
            </span>
          )}
          {isLive && stats.top_scorer_now && (
            <span className="text-status-live font-semibold" dir="auto">🔥 {stats.top_scorer_now}</span>
          )}
          {m.venue && <span className="flex items-center gap-1 truncate"><MapPin className="w-3 h-3" />{m.venue}</span>}
        </div>
      )}
    </button>
  );
};

export default MatchRow;
