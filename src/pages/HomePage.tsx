import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, Radio, CalendarClock, MapPin } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import SpeedBars from '@/components/SpeedBars';
import { metaFor } from '@/lib/sports';
import { bilingual } from '@/lib/format';
import { fetchMatchFeed, fetchMyTeamIds, fetchTournaments, type QueryClient } from '@/features/tournament/api/queries';
import { tournamentKeys } from '@/features/tournament/api/queryKeys';
import { presentMatchStatus } from '@/features/tournament/presentation/matchStatus';
import { MatchStatusBadge } from '@/features/tournament/presentation/MatchStatusBadge';
import { useTournamentRealtime } from '@/hooks/useTournamentRealtime';
import { AsyncContent } from '@/features/tournament/presentation/AsyncContent';
import { downloadMatchICS } from '@/lib/calendar';
import { openInMaps } from '@/lib/maps';
import { tournamentStatusLabel } from '@/features/tournament/presentation/competitionLabels';

type Lang = Parameters<typeof bilingual>[2];
type Feed = NonNullable<Awaited<ReturnType<typeof fetchMatchFeed>>>;
type FeedMatch = Feed[number];

type StatusFilter = 'live' | 'today' | 'upcoming' | 'results';

const localeOf = (lang: string) => (lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US');
const dayKey = (value: string | null | undefined) => (value ? new Date(value).toDateString() : '');
const sameDay = (a: string | null | undefined, b: Date) => {
  if (!a) return false;
  const d = new Date(a);
  return d.getFullYear() === b.getFullYear() && d.getMonth() === b.getMonth() && d.getDate() === b.getDate();
};

const Marker: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/55 ${className}`}>{children}</span>
);

/** One scoreboard line: kickoff marker, names in tabular type, score, status. */
const ScoreLine: React.FC<{ m: FeedMatch; lang: Lang; onOpen: (m: FeedMatch) => void; mine: boolean }> = ({ m, lang, onOpen, mine }) => {
  const aName = bilingual(m.team_a?.name, m.team_a?.name, lang) || '—';
  const bName = bilingual(m.team_b?.name, m.team_b?.name, lang) || '—';
  const sport = metaFor(m.sport?.key ?? m.tournament?.sport?.key ?? '');
  const when = m.scheduled_at ? new Date(m.scheduled_at) : null;
  const time = when ? new Intl.DateTimeFormat(localeOf(lang), { hour: '2-digit', minute: '2-digit' }).format(when) : '';
  const live = m.is_live || m.status === 'live';
  const aWon = m.winner_id && m.winner_id === m.team_a?.id;
  const bWon = m.winner_id && m.winner_id === m.team_b?.id;
  return (
    <button
      type="button"
      onClick={() => onOpen(m)}
      className="grid w-full grid-cols-[3.25rem_1fr_auto_1fr_3.25rem] items-center gap-2 border-b border-line py-3 text-start transition-colors hover:bg-paper md:grid-cols-[4.5rem_1fr_auto_1fr_4.5rem_9rem] md:gap-4 md:py-3.5"
    >
      <span className={`font-mono text-xs tabular ${live ? 'bg-status-live px-1.5 py-0.5 text-status-live-fg' : 'text-ink/60'}`}>
        {live ? `${m.minute ?? ''}'` : time}
      </span>
      <span className={`truncate text-sm ${aWon ? 'font-bold' : 'font-medium'} text-ink`} dir="auto">{aName}</span>
      <span className="font-mono text-lg font-black tabular tracking-tight text-ink">
        {m.score_a ?? '–'}<span className="text-ink/35">:</span>{m.score_b ?? '–'}
      </span>
      <span className={`truncate text-sm ${bWon ? 'font-bold' : 'font-medium'} text-ink`} dir="auto">{bName}</span>
      <span className="hidden items-center justify-end gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink/55 md:flex">
        {mine && <span className="bg-court px-1.5 py-0.5 text-ink">{lang === 'ar' ? 'فريقي' : 'mine'}</span>}
        {sport?.emoji}
      </span>
    </button>
  );
};

const HomePage: React.FC = () => {
  const { t, dir, lang } = useLanguage();
  const navigate = useNavigate();
  const { user, isAdmin, profile } = useAuth();
  const Chevron = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const matchFeed = useQuery({ queryKey: tournamentKeys.matchFeed, queryFn: () => fetchMatchFeed(supabase as unknown as QueryClient) });
  const { data: myTeamIds } = useQuery({
    queryKey: ['my-team-ids', user!.id],
    queryFn: () => fetchMyTeamIds(supabase as unknown as QueryClient, user!.id),
    enabled: !!user,
  });
  const { data: tournaments } = useQuery({ queryKey: tournamentKeys.tournaments({ surface: 'home' }), queryFn: () => fetchTournaments(supabase as unknown as QueryClient) });
  useTournamentRealtime();
  const { data: unreadCount } = useQuery({
    queryKey: ['unread-notifications', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data: notifs } = await supabase.from('notifications').select('id').order('created_at', { ascending: false }).limit(50);
      const { data: reads } = await supabase.from('notification_reads').select('notification_id').eq('user_id', user!.id);
      const readIds = new Set((reads || []).map(r => r.notification_id));
      return (notifs || []).filter(n => !readIds.has(n.id)).length;
    },
  });

  const now = new Date();
  const all = matchFeed.data || [];
  const isMine = (m: FeedMatch) => (myTeamIds || []).includes(m.participant_a_id || '') || (myTeamIds || []).includes(m.participant_b_id || '') || (myTeamIds || []).includes(m.team_a?.id || '') || (myTeamIds || []).includes(m.team_b?.id || '');
  const live = useMemo(() => all.filter((m) => m.status === 'live'), [all]);
  const upcoming = useMemo(() => all
    .filter((m) => presentMatchStatus(m.status, lang, { scheduledAt: m.scheduled_at, now }).isUpcoming)
    .sort((a, b) => new Date(a.scheduled_at || 0).getTime() - new Date(b.scheduled_at || 0).getTime()), [all, lang]);
  const results = useMemo(() => all
    .filter((m) => m.status === 'completed')
    .sort((a, b) => new Date(b.completed_at as string || b.scheduled_at || 0).getTime() - new Date(a.completed_at as string || a.scheduled_at || 0).getTime()), [all]);
  const today = useMemo(() => [...live, ...upcoming.filter((m) => sameDay(m.scheduled_at, now)), ...results.filter((m) => sameDay((m as FeedMatch & { completed_at?: string }).completed_at || m.scheduled_at, now))], [live, upcoming, results]);

  // An explicit choice wins and is kept; until then the desk follows the data: live → today → upcoming → results.
  const [statusChoice, setStatus] = useState<StatusFilter | null>(null);
  const derivedStatus: StatusFilter = live.length ? 'live' : today.length ? 'today' : upcoming.length ? 'upcoming' : 'results';
  const status: StatusFilter = statusChoice ?? (matchFeed.isLoading ? 'live' : derivedStatus);
  const [day, setDay] = useState<string>('all');
  const days = useMemo(() => {
    const seen: string[] = [];
    for (const m of upcoming) { const k = dayKey(m.scheduled_at); if (k && !seen.includes(k)) seen.push(k); }
    return seen.slice(0, 6);
  }, [upcoming]);
  const dayLabel = (key: string) => {
    const d = new Date(key);
    const label = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
    if (sameDay(d.toISOString(), now)) return t('اليوم', 'Today');
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    if (sameDay(d.toISOString(), tomorrow)) return t('غداً', 'Tomorrow');
    return label;
  };
  const rows = useMemo(() => {
    const base = status === 'live' ? live : status === 'upcoming' ? upcoming : status === 'results' ? results : today;
    if (status !== 'upcoming' || day === 'all') return base.slice(0, status === 'today' ? 40 : 24);
    return base.filter((m) => dayKey(m.scheduled_at) === day);
  }, [status, day, live, upcoming, results, today]);

  const myNextMatch = useMemo(() => live.find(isMine) || upcoming.find(isMine), [upcoming, live, myTeamIds]);
  const nextWhen = myNextMatch?.scheduled_at ? new Date(myNextMatch.scheduled_at) : null;
  const nextVenue = myNextMatch as null | (FeedMatch & { venue?: string | null; venue_address?: string | null; venue_lat?: number | null; venue_lng?: number | null });
  const myTournament = myNextMatch?.tournament_id || (tournaments || [])[0]?.id || null;
  const openMatch = (m: FeedMatch) => navigate(`/tournaments/${m.tournament_id}/match/${m.id}`);
  const openTournament = (id: string | null) => { if (id) navigate(`/tournaments/${id}`); };

  const nm = bilingual(profile?.full_name_ar, profile?.full_name_en, lang);
  const firstName = nm ? nm.split(' ')[0] : '';
  const h = now.getHours();
  const greet = lang === 'ar' ? (h < 12 ? 'صباح الخير' : 'مساء الخير') : (h < 12 ? 'Good morning' : 'Good afternoon');
  const filters: Array<{ key: StatusFilter; ar: string; en: string; count: number }> = [
    { key: 'live', ar: 'مباشر', en: 'Live', count: live.length },
    { key: 'today', ar: 'اليوم', en: 'Today', count: today.length },
    { key: 'upcoming', ar: 'القادمة', en: 'Upcoming', count: upcoming.length },
    { key: 'results', ar: 'النتائج', en: 'Results', count: results.length },
  ];

  return (
    <div className="min-h-screen bg-ice pb-24 text-ink md:pb-10" dir={dir}>
      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <header className="flex items-center justify-between py-5 md:hidden">
          <SpeedBars className="h-7 w-7 text-ink" />
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button type="button" onClick={() => navigate('/notifications')} aria-label={t('الإشعارات', 'Notifications')} className="relative grid h-10 w-10 place-items-center border border-ink bg-paper">
              <Bell className="h-5 w-5" aria-hidden="true" />
              {(unreadCount || 0) > 0 && <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center bg-court px-1 font-mono text-[11px] font-bold text-ink">{unreadCount}</span>}
            </button>
          </div>
        </header>

        <section className="grid gap-6 py-4 md:grid-cols-12 md:py-8">
          <div className="md:col-span-7">
            <Marker>{greet}{firstName ? ` · ${firstName}` : ''}</Marker>
            <h1 className="mt-2 text-4xl font-black leading-[1.02] tracking-[-0.04em] md:text-6xl">
              {live.length ? t('مباشر الآن على المكتب', 'Live on the desk now') : t('المكتب جاهز للمباراة القادمة', 'The desk is set for the next match')}
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink/65 md:text-base">
              {t('تابع النتائج المباشرة، أو افتح مباراتك القادمة وتعرّف على المنافس.',
                 'Follow live scores, find your next match, or check the draw.')}
            </p>
          </div>
          <div className="md:col-span-5 md:border-s md:border-line md:ps-8">
            <Marker>{t('الانتقال السريع', 'Quick jump')}</Marker>
            <div className="mt-2 grid gap-2">
              <button
                type="button"
                disabled={!myNextMatch}
                onClick={() => myNextMatch && openMatch(myNextMatch)}
                className="flex min-h-16 items-center justify-between gap-4 border border-ink bg-paper px-4 py-3 text-start transition-colors hover:bg-court disabled:opacity-50"
              >
                <span>
                  <span className="block text-sm font-bold">{t('مباراتي القادمة', 'My next match')}</span>
                  <span className="block truncate text-xs text-ink/60">
                    {myNextMatch ? `${bilingual(myNextMatch.team_a?.name, myNextMatch.team_a?.name, lang)} : ${bilingual(myNextMatch.team_b?.name, myNextMatch.team_b?.name, lang)}` : t('لا شيء مجدولاً بعد', 'Nothing scheduled yet')}
                  </span>
                </span>
                {myNextMatch?.is_live ? <Radio className="h-5 w-5 text-status-live" aria-hidden="true" /> : <Chevron className="h-5 w-5" aria-hidden="true" />}
              </button>
              {myNextMatch && (
                <div className="flex gap-2">
                  {nextWhen && (
                    <button type="button" onClick={() => downloadMatchICS({ id: myNextMatch.id, tournamentId: myNextMatch.tournament_id, title: `${myNextMatch.team_a?.name || 'A'} vs ${myNextMatch.team_b?.name || 'B'}`, start: nextWhen, venue: nextVenue?.venue || undefined, address: nextVenue?.venue_address || undefined, lat: nextVenue?.venue_lat, lng: nextVenue?.venue_lng, description: bilingual(myNextMatch.sport?.name_ar, myNextMatch.sport?.name_en, lang) })} className="flex h-10 flex-1 items-center justify-center gap-2 border border-ink bg-paper text-xs font-bold transition-colors hover:bg-court">
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />{t('التقويم', 'Calendar')}
                    </button>
                  )}
                  {(nextVenue?.venue || nextVenue?.venue_address || nextVenue?.venue_lat) && (
                    <button type="button" onClick={() => openInMaps({ address: nextVenue?.venue_address, lat: nextVenue?.venue_lat, lng: nextVenue?.venue_lng, label: nextVenue?.venue })} className="flex h-10 flex-1 items-center justify-center gap-2 border border-ink bg-paper text-xs font-bold transition-colors hover:bg-court">
                      <MapPin className="h-4 w-4" aria-hidden="true" />{t('الخرائط', 'Maps')}
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                disabled={!myTournament}
                onClick={() => openTournament(myTournament)}
                className="flex min-h-16 items-center justify-between gap-4 border border-ink bg-ink px-4 py-3 text-start text-paper transition-colors hover:bg-pine disabled:opacity-50"
              >
                <span>
                  <span className="block text-sm font-bold">{t('مسابقتي', 'My competition')}</span>
                  <span className="block truncate text-xs text-paper/65">
                    {myNextMatch ? bilingual(myNextMatch.tournament?.name_ar, myNextMatch.tournament?.name_en, lang) : (tournaments || []).length ? t('افتح قائمة المسابقات', 'Open competitions') : t('لا مسابقات بعد', 'No competitions yet')}
                  </span>
                </span>
                {isAdmin ? (
                  <span onClick={(e) => { e.stopPropagation(); navigate('/admin'); }} role="link" tabIndex={0} className="font-mono text-[11px] uppercase tracking-[0.16em] text-court">{t('الإدارة', 'Admin')}</span>
                ) : <LayoutGrid className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </section>

        <section className="border-t border-ink">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <Marker>{t('لوحة النتائج', 'Scoreboard')}</Marker>
            <div role="tablist" aria-label={t('تصفية حسب الحالة', 'Filter by status')} className="flex flex-wrap gap-1">
              {filters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={status === f.key}
                  onClick={() => { setStatus(f.key); setDay('all'); }}
                  className={`flex h-9 items-center gap-2 border px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors ${
                    status === f.key ? 'border-ink bg-court text-ink' : 'border-line bg-paper text-ink/60 hover:border-ink hover:text-ink'
                  }`}
                >
                  {t(f.ar, f.en)}
                  <span className="tabular">{f.count}</span>
                </button>
              ))}
            </div>
          </div>
          {status === 'upcoming' && days.length > 0 && (
            <div role="group" aria-label={t('تصفية حسب اليوم', 'Filter by day')} className="flex gap-2 overflow-x-auto pb-3">
              <button type="button" onClick={() => setDay('all')} aria-pressed={day === 'all'} className={`flex h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] uppercase tracking-[0.14em] ${day === 'all' ? 'bg-ink text-paper' : 'bg-paper text-ink/60 border border-line'}`}>
                <CalendarDays className="h-4 w-4" aria-hidden="true" />{t('كل الأيام', 'All days')}
              </button>
              {days.map((d) => (
                <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={day === d} className={`flex h-9 shrink-0 items-center px-3 font-mono text-[11px] uppercase tracking-[0.14em] ${day === d ? 'bg-ink text-paper' : 'bg-paper text-ink/60 border border-line'}`}>
                  {dayLabel(d)}
                </button>
              ))}
            </div>
          )}

          {matchFeed.isLoading ? (
            <div className="space-y-3 py-6" aria-busy="true">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 bg-paper" />)}
            </div>
          ) : matchFeed.isError ? (
            <AsyncContent loading={false} error={matchFeed.error} data={undefined} onRetry={() => matchFeed.refetch()}>{() => null}</AsyncContent>
          ) : rows.length === 0 ? (
            <div className="grid place-items-center py-14 text-center">
              <SpeedBars className="h-8 w-8 text-ink/30" />
              <p className="mt-3 text-sm font-semibold">{t('لا مباريات في هذه الخانة', 'Nothing in this slot')}</p>
              <p className="mt-1 text-xs text-ink/55">{t('غيّر التصفية أو تحقق لاحقاً', 'Change the filter or check back later')}</p>
            </div>
          ) : (
            <div className="divide-y-0 border-t border-line">
              {rows.map((m) => (
                <div key={m.id} className="relative">
                  <ScoreLine m={m} lang={lang} onOpen={openMatch} mine={isMine(m)} />
                  {m.is_live && <span className="absolute inset-y-3 start-0 w-1 bg-status-live" aria-hidden="true" />}
                </div>
              ))}
            </div>
          )}
        </section>

        {(tournaments || []).length > 0 && (
          <section className="mt-8 border-t border-ink">
            <div className="flex items-center justify-between py-3">
              <Marker>{t('المسابقات', 'Tournaments')}</Marker>
              <button type="button" onClick={() => navigate('/tournaments')} className="flex h-9 items-center gap-1 border border-ink px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors hover:bg-court">
                {t('عرض الكل', 'View all')}<Chevron className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {(tournaments || []).slice(0, 4).map((tour) => (
              <button key={tour.id} type="button" onClick={() => navigate(`/tournaments/${tour.id}`)} className="flex w-full items-center justify-between gap-4 border-t border-line py-3 text-start transition-colors hover:bg-paper">
                <span className="min-w-0 truncate text-sm font-bold" dir="auto">{bilingual(tour.name_ar, tour.name_en, lang)}</span>
                <span className={`shrink-0 px-2 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] ${tour.registration_open ? 'bg-court text-ink' : 'bg-ice text-ink/70'}`}>
                  {tour.registration_open ? t('التسجيل مفتوح', 'Registration open') : tournamentStatusLabel(tour.status, lang)}
                </span>
              </button>
            ))}
          </section>
        )}
      </div>
      <BottomNav />
    </div>
  );
};

export default HomePage;
