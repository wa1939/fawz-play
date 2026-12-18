import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { statusLabel } from '@/lib/format';

interface Props {
  tournamentId: string;
  matches: any[]; // { id, round, match_order, team_a, team_b, score_a, score_b, status, is_live, minute, current_period, winner_id }
}

const roundLabel = (r: number, maxRound: number, lang: 'ar' | 'en'): string => {
  const remaining = maxRound - r + 1;
  if (remaining === 1) return lang === 'ar' ? 'النهائي' : 'Final';
  if (remaining === 2) return lang === 'ar' ? 'نصف النهائي' : 'Semifinals';
  if (remaining === 3) return lang === 'ar' ? 'ربع النهائي' : 'Quarterfinals';
  const size = Math.pow(2, remaining);
  return lang === 'ar' ? `دور الـ ${size}` : `Round of ${size}`;
};

const BracketView: React.FC<Props> = ({ tournamentId, matches }) => {
  const nav = useNavigate();
  const { lang } = useLanguage();
  const byRound: Record<number, any[]> = {};
  matches.forEach((m) => {
    if (!byRound[m.round]) byRound[m.round] = [];
    byRound[m.round].push(m);
  });
  const rounds = Object.keys(byRound).map(Number).sort((a, b) => a - b);
  if (!rounds.length) return null;
  const maxRound = rounds[rounds.length - 1];

  return (
    <div className="rail-scroll overflow-x-auto -mx-4 px-4 pb-4">
      <div className="inline-flex gap-4 min-w-max" style={{ direction: 'ltr' }}>
        {rounds.map((r) => {
          const list = byRound[r].sort((a, b) => a.match_order - b.match_order);
          const gap = Math.pow(2, r - 1);
          return (
            <div key={r} className="flex flex-col" style={{ gap: `${gap * 0.75}rem`, justifyContent: 'space-around' }}>
              <p className="text-[10px] font-bold text-muted-foreground text-center uppercase tracking-wider mb-1">
                {roundLabel(r, maxRound, lang)}
              </p>
              {list.map((m) => {
                const winnerA = m.winner_id && m.team_a?.id === m.winner_id;
                const winnerB = m.winner_id && m.team_b?.id === m.winner_id;
                const status = statusLabel(m.status, m.is_live, m.minute, m.current_period, lang);
                return (
                  <button
                    key={m.id}
                    onClick={() => nav(`/tournaments/${tournamentId}/match/${m.id}`)}
                    className="w-52 bg-card rounded-lg border border-border shadow-card overflow-hidden text-start hover:shadow-elevated transition-shadow"
                  >
                    <div className={`flex items-center justify-between px-2.5 py-1.5 text-xs ${winnerA ? 'bg-primary/10 font-bold' : ''}`}>
                      <span className="truncate flex-1" dir="auto">{m.team_a?.name || '—'}</span>
                      <span className="tabular-nums font-black ms-2">{m.score_a ?? '–'}</span>
                    </div>
                    <div className="h-px bg-border" />
                    <div className={`flex items-center justify-between px-2.5 py-1.5 text-xs ${winnerB ? 'bg-primary/10 font-bold' : ''}`}>
                      <span className="truncate flex-1" dir="auto">{m.team_b?.name || '—'}</span>
                      <span className="tabular-nums font-black ms-2">{m.score_b ?? '–'}</span>
                    </div>
                    {status.tone === 'live' && (
                      <div className="px-2.5 py-1 text-[9px] font-bold text-status-live-fg bg-status-live text-center flex items-center justify-center gap-1">
                        <span className="live-dot" />{status.label}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default BracketView;
