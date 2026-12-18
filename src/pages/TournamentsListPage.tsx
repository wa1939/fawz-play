import React, { useMemo, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import DivisionRequiredBanner from '@/components/DivisionRequiredBanner';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { metaFor, sportFamilyKey } from '@/lib/sports';
import { bilingual, fmtDate } from '@/lib/format';
import MatchRow from '@/components/tournament/MatchRow';
import { fetchMatchFeed, fetchTournaments, type QueryClient } from '@/features/tournament/api/queries';
import { tournamentKeys } from '@/features/tournament/api/queryKeys';
import { useTournamentRealtime } from '@/hooks/useTournamentRealtime';
import { AsyncContent } from '@/features/tournament/presentation/AsyncContent';
import { DivisionBadge } from '@/features/tournament/presentation/DivisionBadge';

type Filter = 'all' | 'open' | 'live' | 'completed';
type Tournament = NonNullable<Awaited<ReturnType<typeof fetchTournaments>>>[number];

const Marker: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/55 ${className}`}>{children}</span>
);

/** Competitions as a printed programme: numbered rows, ruled columns, tabular counts. */
const TournamentsListPage: React.FC = () => {
  const { t, dir, lang } = useLanguage();
  const navigate = useNavigate();
  const Chevron = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const [filter, setFilter] = useState<Filter>('all');
  const [division, setDivision] = useState<'all' | 'male' | 'female'>('all');
  const [tab, setTab] = useState<'tournaments' | 'schedule'>('tournaments');

  const tournamentQuery = useQuery({ queryKey: tournamentKeys.tournaments({ surface: 'list' }), queryFn: () => fetchTournaments(supabase as unknown as QueryClient) });
  const tournaments = tournamentQuery.data;
  const { data: overview } = useQuery({
    queryKey: ['tournaments-overview'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tournaments_overview').select('id, team_count, live_match_count');
      if (error) throw error;
      const map: Record<string, { team_count: number; live_match_count: number }> = {};
      (data || []).forEach((r: { id: string; team_count: number | string; live_match_count: number | string }) => { map[r.id] = { team_count: Number(r.team_count) || 0, live_match_count: Number(r.live_match_count) || 0 }; });
      return map;
    },
  });
  const teamCounts = useMemo(() => Object.fromEntries(Object.entries(overview || {}).map(([k, v]) => [k, v.team_count])), [overview]);
  const liveCounts = useMemo(() => Object.fromEntries(Object.entries(overview || {}).map(([k, v]) => [k, v.live_match_count])), [overview]);
  const scheduleQuery = useQuery({ queryKey: tournamentKeys.matchFeed, queryFn: () => fetchMatchFeed(supabase as unknown as QueryClient) });
  const scheduleMatches = (scheduleQuery.data || []).filter((match) => match.scheduled_at);
  useTournamentRealtime();

  const filtered = (tournaments || []).filter((tour: Tournament & Record<string, unknown>) => {
    if (division !== 'all' && tour.gender_division !== division) return false;
    if (filter === 'open') return Boolean(tour.registration_open);
    if (filter === 'live') return tour.status === 'in_progress';
    if (filter === 'completed') return tour.status === 'completed';
    return true;
  });
  const counts = {
    all: tournaments?.length || 0,
    open: (tournaments || []).filter((x) => x.registration_open).length,
    live: (tournaments || []).filter((x) => x.status === 'in_progress').length,
    completed: (tournaments || []).filter((x) => x.status === 'completed').length,
  };
  const filters: { key: Filter; ar: string; en: string; count: number }[] = [
    { key: 'all', ar: 'الكل', en: 'All', count: counts.all },
    { key: 'open', ar: 'التسجيل مفتوح', en: 'Open', count: counts.open },
    { key: 'live', ar: 'جارية', en: 'Live', count: counts.live },
    { key: 'completed', ar: 'منتهية', en: 'Finished', count: counts.completed },
  ];
  const families = filtered.reduce<Array<{ key: string; tournaments: Tournament[] }>>((acc, tour) => {
    const key = sportFamilyKey((tour as Tournament & { sport?: { key?: string } }).sport?.key ?? '');
    const family = acc.find((item) => item.key === key);
    if (family) family.tournaments.push(tour); else acc.push({ key, tournaments: [tour] });
    return acc;
  }, []);
  const days = useMemo(() => {
    const groups = new Map<string, typeof scheduleMatches>();
    for (const m of scheduleMatches) { const k = new Date(m.scheduled_at as string).toDateString(); groups.set(k, [...(groups.get(k) || []), m]); }
    return [...groups.entries()].sort((a, b) => new Date(a[0]).getTime() - new Date(b[0]).getTime());
  }, [scheduleMatches]);

  const openMatch = (m: { id: string; tournament_id: string }) => navigate(`/tournaments/${m.tournament_id}/match/${m.id}`);

  return (
    <div className="min-h-screen bg-ice pb-24 text-ink md:pb-10" dir={dir}>
      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <header className="py-5 md:py-8">
          <Marker>{t('البرنامج', 'Programme')}</Marker>
          <h1 className="mt-2 text-4xl font-black leading-[1.02] tracking-[-0.04em] md:text-6xl">{t('المسابقات', 'Competitions')}</h1>
          <p className="mt-3 max-w-xl text-sm text-ink/65">{t('كل مسابقة بصفٍّ واحد: الحالة، التقسيم، عدد الفرق، والمباريات المباشرة.', 'Every competition on one line: status, division, teams and live matches.')}</p>
        </header>
        <DivisionRequiredBanner />

        <div role="tablist" aria-label={t('العرض', 'View')} className="flex w-max border border-ink">
          {([['tournaments', 'المسابقات', 'Competitions'], ['schedule', 'الجدول', 'Schedule']] as const).map(([key, ar, en]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`h-11 px-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] ${tab === key ? 'bg-ink text-paper' : 'bg-paper text-ink/60'}`}>{t(ar, en)}</button>
          ))}
        </div>

        {tab === 'tournaments' ? (
          <>
            <div className="mt-5 flex flex-wrap gap-1" role="group" aria-label={t('تصفية حسب الحالة', 'Filter by status')}>
              {filters.map((f) => (
                <button key={f.key} type="button" onClick={() => setFilter(f.key)} aria-pressed={filter === f.key} className={`flex h-9 items-center gap-2 border px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] ${filter === f.key ? 'border-ink bg-court text-ink' : 'border-line bg-paper text-ink/60 hover:border-ink'}`}>
                  {t(f.ar, f.en)}<span className="tabular">{f.count}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-1" role="group" aria-label={t('تصفية حسب التقسيم', 'Filter by division')}>
              {([['all', 'الكل', 'All'], ['male', 'رجال', 'Men'], ['female', 'سيدات', 'Women']] as const).map(([key, ar, en]) => (
                <button key={key} type="button" onClick={() => setDivision(key)} aria-pressed={division === key} className={`h-8 px-3 font-mono text-[11px] uppercase tracking-[0.14em] ${division === key ? 'bg-ink text-paper' : 'bg-paper text-ink/55 border border-line'}`}>{t(ar, en)}</button>
              ))}
            </div>

            {tournamentQuery.isLoading ? (
              <div className="mt-6 space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 bg-paper" />)}</div>
            ) : tournamentQuery.isError ? (
              <div className="mt-6"><AsyncContent loading={false} error={tournamentQuery.error} data={undefined} onRetry={() => tournamentQuery.refetch()}>{() => null}</AsyncContent></div>
            ) : filtered.length === 0 ? (
              <div className="mt-6 grid place-items-center border border-line bg-paper py-14 text-center"><p className="text-sm font-semibold">{t('لا مسابقات تطابق التصفية', 'No competitions match this filter')}</p></div>
            ) : (
              <div className="mt-6 border-t border-ink">
                {families.map((family) => <section key={family.key} aria-label={family.key}>
                {family.key === 'esports' && <h2 className="bg-ink px-3 py-2 text-base font-bold text-court">{t('الرياضات الإلكترونية', 'eSports')}</h2>}
                <ol>{family.tournaments.map((tour) => {
                  const meta = metaFor((tour as Tournament & { sport?: { key?: string } }).sport?.key);
                  const name = bilingual(tour.name_ar, tour.name_en, lang);
                  const liveCount = liveCounts?.[tour.id] || 0;
                  const status = tour.status === 'in_progress' || liveCount > 0 ? t('مباشر', 'Live') : tour.status === 'completed' ? t('منتهية', 'Finished') : tour.registration_open ? t('التسجيل مفتوح', 'Open') : t('قادمة', 'Upcoming');
                  return (
                    <li key={tour.id} className="border-b border-line">
                      <button type="button" onClick={() => navigate(`/tournaments/${tour.id}`)} className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 py-4 text-start transition-colors hover:bg-paper md:grid-cols-[3rem_1fr_10rem_7rem_7rem_7rem_2rem] md:gap-4 md:py-5">
                        <span className="font-mono text-xs tabular text-ink/45">{String(filtered.indexOf(tour) + 1).padStart(2, '0')}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-base font-bold leading-tight md:text-lg">{name}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink/55">
                            <span>{meta.emoji} {t(meta.nameAr, meta.nameEn)}</span>
                            <span aria-hidden="true">·</span>
                            <DivisionBadge division={tour.gender_division} lang={lang} />
                          </span>
                        </span>
                        <span className={`inline-block justify-self-start px-2 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] md:inline-block ${liveCount > 0 ? 'bg-status-live text-status-live-fg' : 'bg-ice text-ink/70'}`}>{status}</span>
                        <span className="hidden md:block"><span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink/45">{t('فرق', 'Teams')}</span><span className="font-mono text-xl font-black tabular">{teamCounts?.[tour.id] ?? '–'}</span></span>
                        <span className="hidden md:block"><span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink/45">{t('مباشر', 'Live')}</span><span className="font-mono text-xl font-black tabular">{liveCount}</span></span>
                        <span className="hidden md:block"><span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink/45">{t('البداية', 'Starts')}</span><span className="text-sm font-semibold">{tour.starts_on ? fmtDate(tour.starts_on, lang) : t('لاحقاً', 'TBD')}</span></span>
                        <span className="hidden justify-self-end md:block"><Chevron className="h-5 w-5 text-ink/50" aria-hidden="true" /></span>
                      </button>
                    </li>
                  );
                })}</ol></section>)}
              </div>
            )}
          </>
        ) : (
          <div className="mt-6">
            {scheduleQuery.isLoading ? <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-14 bg-paper" />)}</div> : scheduleQuery.error ? (<AsyncContent loading={false} error={scheduleQuery.error} data={undefined} onRetry={() => scheduleQuery.refetch()}>{() => null}</AsyncContent>) : days.length === 0 ? (
              <div className="grid place-items-center border border-line bg-paper py-14 text-center"><p className="text-sm font-semibold">{t('لا مباريات مجدولة', 'No scheduled matches')}</p></div>
            ) : days.map(([key, list]) => (
              <section key={key} className="border-t border-ink py-3">
                <div className="flex items-baseline justify-between py-2">
                  <Marker>{new Date(key).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { weekday: 'long' })}</Marker>
                  <Marker>{fmtDate(key, lang)}</Marker>
                </div>
                {list.map((m) => <MatchRow key={m.id} m={m} onSelect={openMatch} />)}
              </section>
            ))}
          </div>
        )}
      </div>
      <BottomNav />
    </div>
  );
};

export default TournamentsListPage;
