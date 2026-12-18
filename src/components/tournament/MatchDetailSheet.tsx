import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useLanguage } from '@/contexts/LanguageContext';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Clock, MapPin, ArrowRight, ListChecks } from 'lucide-react';
import { fmtDateTime, fmtDateTimeWindow, statusLabel } from '@/lib/format';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/Skeleton';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  match: any | null;
}

const eventIcon: Record<string, string> = {
  goal: '⚽️', yellow_card: '🟨', red_card: '🟥', substitution: '🔁',
  ace: '💥', wicket: '🎯', boundary_4: '4️⃣', boundary_6: '6️⃣',
  strike: '🎳', spare: '/', block: '🛡️', kill: '💪',
};

/** Lightweight bottom sheet preview for a match. Shows core teams+score+timeline
 *  without leaving the tournament page. Tap "الصفحة الكاملة" to open the
 *  full MatchDetailPage for stats, MVP, momentum, logistics, etc. */
const MatchDetailSheet: React.FC<Props> = ({ open, onOpenChange, match }) => {
  const { t, lang, dir } = useLanguage();
  const nav = useNavigate();
  const id = match?.id;

  // Refetch fresh state (score, live minute) — list rows can lag behind realtime bursts.
  const { data: fresh } = useQuery({
    queryKey: ['match_sheet', id],
    enabled: !!id && open,
    staleTime: 5_000,
    queryFn: async () => {
      const { data } = await supabase.from('tournament_matches')
        .select('id, tournament_id, round, status, is_live, minute, current_period, score_a, score_b, scheduled_at, scheduled_end_at, venue, winner_id')
        .eq('id', id).single();
      return data;
    },
  });
  const m = { ...(match || {}), ...(fresh || {}) };

  const { data: events, isLoading: eventsLoading } = useQuery({
    queryKey: ['match_events', id],
    enabled: !!id && open,
    staleTime: 5_000,
    queryFn: async () => {
      const { data } = await supabase.from('match_events')
        .select('id, minute, event_type, note, team:tournament_teams(name)')
        .eq('match_id', id!).order('minute', { ascending: false });
      return data || [];
    },
  });

  if (!match) return null;
  const status = statusLabel(m.status, m.is_live, m.minute, m.current_period, lang);
  const nameA = m.team_a?.name || t('الفريق الأول', 'Team A');
  const nameB = m.team_b?.name || t('الفريق الثاني', 'Team B');

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[85dvh] p-0 flex flex-col" dir={dir}>
        <SheetHeader className="px-4 pt-4 pb-3 border-b">
          <SheetTitle className="text-sm text-muted-foreground font-semibold flex items-center gap-2">
            {t('الجولة', 'Round')} {m.round}
            {status.tone === 'live' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-status-live-fg bg-status-live px-2 py-0.5 rounded-full">
                <span className="live-dot" />{status.label}
              </span>
            )}
          </SheetTitle>
          <SheetDescription className="sr-only">{nameA} vs {nameB}</SheetDescription>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="text-center min-w-0">
              <div className="w-12 h-12 rounded-full bg-primary/10 mx-auto mb-1.5 flex items-center justify-center text-lg font-black text-primary">{nameA?.[0] || 'A'}</div>
              <p className="text-xs font-bold truncate" dir="auto">{nameA}</p>
            </div>
            <div className="text-center">
              <div className={`text-3xl font-black tabular-nums leading-none ${status.tone === 'live' ? 'text-status-live' : ''}`}>
                {m.score_a ?? '–'}<span className="text-muted-foreground mx-1.5">:</span>{m.score_b ?? '–'}
              </div>
              {status.tone === 'final' && <p className="text-[10px] text-muted-foreground mt-1">{status.label}</p>}
              {status.tone === 'scheduled' && m.scheduled_at && <p className="text-[10px] text-muted-foreground mt-1">{fmtDateTimeWindow(m.scheduled_at, m.scheduled_end_at, lang)}</p>}
            </div>
            <div className="text-center min-w-0">
              <div className="w-12 h-12 rounded-full bg-primary/10 mx-auto mb-1.5 flex items-center justify-center text-lg font-black text-primary">{nameB?.[0] || 'B'}</div>
              <p className="text-xs font-bold truncate" dir="auto">{nameB}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-center gap-3 text-[11px] text-muted-foreground flex-wrap">
            {m.scheduled_at && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{fmtDateTimeWindow(m.scheduled_at, m.scheduled_end_at, lang)}</span>}
            {m.venue && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{m.venue}</span>}
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 safe-bottom">
          <h4 className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1 mb-1">
            <ListChecks className="w-3 h-3" />{t('الأحداث', 'Timeline')}
          </h4>
          {eventsLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-md" />)}</div>
          ) : (events || []).length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-6">{t('لا توجد أحداث بعد', 'No events yet')}</p>
          ) : (
            events!.map((e: any) => (
              <div key={e.id} className="bg-card rounded-md p-2.5 border border-border flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-base">
                  {eventIcon[e.event_type] || '•'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold capitalize" dir="auto">{e.event_type.replace(/_/g, ' ')}</p>
                    <span className="text-[11px] font-bold text-primary tabular-nums">{e.minute ?? '—'}'</span>
                  </div>
                  {(e.team?.name || e.note) && (
                    <p className="text-[10px] text-muted-foreground mt-0.5" dir="auto">
                      {e.team?.name && <span className="font-medium">{e.team.name}</span>}
                      {e.note && ` — ${e.note}`}
                    </p>
                  )}
                </div>
              </div>
            ))
          )}

          <button
            onClick={() => { onOpenChange(false); nav(`/tournaments/${m.tournament_id}/match/${m.id}`); }}
            className="w-full mt-3 py-3 rounded-md bg-primary/10 text-primary text-sm font-bold flex items-center justify-center gap-2 hover:bg-primary/20 transition"
          >
            {t('الصفحة الكاملة', 'Full match page')} <ArrowRight className={`w-4 h-4 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default MatchDetailSheet;
