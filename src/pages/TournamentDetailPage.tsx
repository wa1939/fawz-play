import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import { ChevronLeft, Users, Info, Play, ListOrdered, GitBranch, UserPlus, Share2, CalendarClock, MapPin, Crown } from 'lucide-react';
import { metaFor } from '@/lib/sports';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fmtDate, bilingual, unescapeText } from '@/lib/format';
import { Skeleton } from '@/components/Skeleton';
import { toast } from 'sonner';
import PrizePodium from '@/components/tournament/PrizePodium';
import BracketView from '@/components/tournament/BracketView';
import MatchRow from '@/components/tournament/MatchRow';
import RegisterPanel from '@/components/tournament/RegisterPanel';
import DivisionRequiredBanner from '@/components/DivisionRequiredBanner';
import FreeAgentMarketplace from '@/components/player/FreeAgentMarketplace';
import TeamDetailSheet from '@/components/tournament/TeamDetailSheet';
import MatchDetailSheet from '@/components/tournament/MatchDetailSheet';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { fetchTournamentAwards, fetchTournamentDetails, fetchTournamentMatches, fetchTournamentParticipants, fetchTournamentTeams, type QueryClient } from '@/features/tournament/api/queries';
import { fetchStandings } from '@/features/tournament/api/standingsQueries';
import { useBowlingHeats } from '@/features/tournament/api/bowlingHeats';
import { BowlingHeatsView } from '@/features/tournament/presentation/BowlingHeatsView';
import { tournamentKeys } from '@/features/tournament/api/queryKeys';
import { useTournamentRealtime } from '@/hooks/useTournamentRealtime';
import { presentMatchStatus } from '@/features/tournament/presentation/matchStatus';
import { qualificationLabel } from '@/features/tournament/presentation/competitionLabels';
import { DivisionBadge } from '@/features/tournament/presentation/DivisionBadge';
import { useAuth } from '@/contexts/AuthContext';
import { fetchRegistrationState, fetchTournamentRoster } from '@/features/tournament/api/registrationQueries';

function useCountdown(target?: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const i = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(i);
  }, [target]);
  if (!target) return null;
  const diff = new Date(target).getTime() - now;
  if (isNaN(diff) || diff <= 0) return { expired: true, label: '' };
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  return { expired: false, d, h, m };
}

/** Elimination labels only apply when the tournament actually collapses to a
 *  single final match. Round-robin / group stage tournaments have several
 *  matches at the max round — in that shape use neutral "Matchday" labels. */
function roundLabel(
  round: number,
  maxRound: number,
  finalMatchCount: number,
  lang: 'ar' | 'en',
) {
  const isElimination = finalMatchCount === 1;
  if (!isElimination) {
    return lang === 'ar' ? `الجولة ${round}` : `Matchday ${round}`;
  }
  const rev = maxRound - round; // 0 = final
  if (rev === 0) return lang === 'ar' ? 'النهائي' : 'Final';
  if (rev === 1) return lang === 'ar' ? 'نصف النهائي' : 'Semifinal';
  if (rev === 2) return lang === 'ar' ? 'ربع النهائي' : 'Quarterfinal';
  return lang === 'ar' ? `الجولة ${round}` : `Round ${round}`;
}

const StandingsTable: React.FC<{ rows: any[]; lang: 'ar' | 'en'; t: (ar: string, en: string) => string }> = ({ rows, lang, t }) => (
  <div className="overflow-x-auto rounded-md border bg-card shadow-card">
    <table className="w-full min-w-[440px] text-sm">
      <thead className="bg-muted/50">
        <tr className="text-[11px] text-muted-foreground">
          <th className="p-2 text-start">#</th>
          <th className="p-2 text-start">{t('الفريق', 'Team')}</th>
          <th className="p-2">P</th><th className="p-2">W</th><th className="p-2">D</th>
          <th className="p-2">L</th><th className="p-2">+/-</th><th className="p-2">PTS</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.teamId} className={`border-t text-center ${row.rank === 1 ? 'bg-primary/5' : ''}`}>
            <td className="p-2 text-start font-semibold">{row.rank}</td>
            <td className="p-2 text-start">
              <p className="font-semibold" dir="auto">{row.team.name}</p>
              {row.qualificationBand && <p className="text-[10px] text-primary">{qualificationLabel(row.qualificationBand, lang)}</p>}
            </td>
            <td className="p-2">{row.played}</td>
            <td className="p-2">{row.won}</td>
            <td className="p-2">{row.drawn}</td>
            <td className="p-2">{row.lost}</td>
            <td className="p-2">{row.difference > 0 ? `+${row.difference}` : row.difference}</td>
            <td className="p-2 font-black">{row.competitionPoints}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const TournamentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t, dir, lang } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [selectedTeam, setSelectedTeam] = useState<any | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<any | null>(null);
  const [matchFilter, setMatchFilter] = useState<'all' | 'live' | 'today' | 'upcoming' | 'completed'>('all');
  const tabsBarRef = React.useRef<HTMLDivElement | null>(null);

  const { data: tournament, isLoading, error: tournamentError, refetch: refetchTournament } = useQuery({
    queryKey: id ? tournamentKeys.tournament(id) : ['tournaments', 'missing'],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: () => fetchTournamentDetails(supabase as unknown as QueryClient, id!),
  });
  const { data: registrationState } = useQuery({
    queryKey: id ? tournamentKeys.registration(id) : ['tournaments', 'missing', 'registration'],
    enabled: !!id && !!user,
    queryFn: () => fetchRegistrationState(supabase, id!),
  });

  const { data: teams, isLoading: teamsLoading } = useQuery({
    queryKey: id ? tournamentKeys.teams(id) : ['tournaments', 'missing', 'teams'],
    enabled: !!id,
    staleTime: 15_000,
    queryFn: () => fetchTournamentTeams(supabase as unknown as QueryClient, id!),
  });

  const { data: participants } = useQuery({
    queryKey: id ? tournamentKeys.participants(id) : ['tournaments', 'missing', 'participants'],
    enabled: !!id && Boolean(tournament) && tournament.sport?.key !== 'football',
    staleTime: 15_000,
    queryFn: () => fetchTournamentParticipants(supabase as unknown as QueryClient, id!),
  });

  const {
    data: footballRoster,
    isLoading: footballRosterLoading,
    error: footballRosterError,
    refetch: refetchFootballRoster,
  } = useQuery({
    queryKey: id ? tournamentKeys.roster(id) : ['tournaments', 'missing', 'roster'],
    enabled: !!id && tournament?.sport?.key === 'football',
    staleTime: 15_000,
    queryFn: () => fetchTournamentRoster(supabase, id!),
  });

  const captainIds = useMemo(
    () => Array.from(new Set((teams || []).map((t: any) => t.captain_user_id).filter(Boolean))),
    [teams]
  );
  const { data: captainProfiles } = useQuery({
    queryKey: ['captain_profiles', captainIds.join(',')],
    enabled: captainIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from('profiles_public')
        .select('id, full_name_ar, full_name_en, avatar_url, kunya').in('id', captainIds);

      return data || [];
    },
  });

  // Match list omits heavy match_stats JSONB; MatchDetailPage pulls it on demand.
  const { data: matches, isLoading: matchesLoading, error: matchesError } = useQuery({
    queryKey: id ? tournamentKeys.matches(id) : ['tournaments', 'missing', 'matches'],
    enabled: !!id,
    staleTime: 5_000,
    queryFn: () => fetchTournamentMatches(supabase as unknown as QueryClient, id!),
  });
  const standingsQuery = useQuery({ queryKey: id ? tournamentKeys.standings(id) : ['tournaments', 'missing', 'standings'], enabled: !!id, queryFn: () => fetchStandings(supabase, id!) });

  // Group-stage sports (padel, volleyball) split their fixtures and tables per group.
  const { data: groups } = useQuery({
    queryKey: ['tournament_groups', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from('tournament_groups')
        .select('id, name, sort_order').eq('tournament_id', id).order('sort_order');
      return (data || []) as { id: string; name: string; sort_order: number }[];
    },
  });

  const { data: awards } = useQuery({
    queryKey: ['tournament_awards', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: () => fetchTournamentAwards(supabase as unknown as QueryClient, id!),
  });

  useTournamentRealtime({ tournamentId: id });

  const countdown = useCountdown(tournament?.registration_deadline);
  const canViewMarket = tournament?.sport?.key === 'football' && (registrationState?.allowedActions.includes('view_market') ?? false);

  useEffect(() => {
    if (tab === 'agents' && !canViewMarket) setTab('overview');
  }, [canViewMarket, tab]);

  // Auto-scroll the active tab into view when it changes so the label stays visible.
  useEffect(() => {
    const bar = tabsBarRef.current;
    if (!bar) return;
    const active = bar.querySelector<HTMLElement>('[data-state="active"]');
    if (active) active.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [tab]);

  const matchesByRound = useMemo(() => {
    const byRound: Record<number, any[]> = {};
    (matches || []).forEach((m: any) => { (byRound[m.round] ||= []).push(m); });
    return byRound;
  }, [matches]);

  /** Fixture sections: one block per group for group-stage sports, then rounds
   *  for everything that is not tied to a group (knockout / league rounds). */
  const matchSections = useMemo(() => {
    const groupList = groups || [];
    const groupOf = new Map(groupList.map((g) => [g.id, g]));
    const sections: { key: string; label: string; list: any[] }[] = [];
    const grouped = new Map<string, any[]>();
    const ungrouped: any[] = [];
    (matches || []).forEach((m: any) => {
      if (m.group_id && groupOf.has(m.group_id)) {
        const bucket = grouped.get(m.group_id) || [];
        bucket.push(m);
        grouped.set(m.group_id, bucket);
      } else ungrouped.push(m);
    });
    groupList.forEach((group) => {
      const list = grouped.get(group.id);
      if (!list?.length) return;
      sections.push({
        key: `group-${group.id}`,
        label: lang === 'ar' ? `مجموعة ${group.name}` : `Group ${group.name}`,
        list: list.sort((a, b) => a.match_order - b.match_order),
      });
    });
    const rounds: Record<number, any[]> = {};
    ungrouped.forEach((m) => { (rounds[m.round] ||= []).push(m); });
    const roundNumbers = Object.keys(rounds).map(Number).sort((a, b) => a - b);
    const lastRound = roundNumbers[roundNumbers.length - 1];
    const finalCount = lastRound ? rounds[lastRound].length : 0;
    roundNumbers.forEach((round) => {
      sections.push({
        key: `round-${round}`,
        label: roundLabel(round, lastRound ?? round, finalCount, lang),
        list: rounds[round].sort((a, b) => a.match_order - b.match_order),
      });
    });
    return sections;
  }, [matches, groups, lang]);

  const membersByTeam = useMemo(() => {
    const map: Record<string, any[]> = {};
    const rows = tournament?.sport?.key === 'football' ? (footballRoster || []) : (participants || []);
    rows.forEach((p: any) => {
      if (!p.team_id) return;
      if (tournament?.sport?.key === 'football' && p.team_role !== 'starter' && p.team_role !== 'substitute') return;
      (map[p.team_id] ||= []).push(p);
    });
    return map;
  }, [footballRoster, participants, tournament?.sport?.key]);

  const bowlingHeatsQuery = useBowlingHeats(id);
  const bowlingTeamNames = useMemo(
    () => new Map<string, string>(((teams || []) as any[]).map((team: any) => [team.id as string, team.name as string])),
    [teams]
  );



  const share = async () => {
    if (!tournament) return;
    const url = window.location.href;
    const title = bilingual(tournament.name_ar, tournament.name_en, lang, 'Tournament');
    if (navigator.share) {
      try { await navigator.share({ title, text: title, url }); return; } catch { /* cancelled */ }
    }
    try { await navigator.clipboard.writeText(url); toast.success(t('تم نسخ الرابط', 'Link copied')); }
    catch { toast.error(t('تعذر النسخ', 'Copy failed')); }
  };

  if (tournamentError) return <div role="alert" className="min-h-screen bg-background p-8 text-center" dir={dir}><p className="font-bold">{t('تعذر تحميل البطولة', 'Could not load tournament')}</p><button className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-bold text-primary-foreground" onClick={() => refetchTournament()}>{t('إعادة المحاولة', 'Try again')}</button></div>;

  if (isLoading || !tournament) {
    return (
      <div className="min-h-screen bg-background pb-24" dir={dir}>
        <div className="bg-ink pb-6 px-4 safe-top pt-2">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="mt-3 flex gap-3">
            <Skeleton className="w-14 h-14 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-3/4" />
              <div className="flex gap-2"><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-20" /></div>
            </div>
          </div>
        </div>
        <div className="px-4 mt-4 space-y-3">
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-24 w-full rounded-md" />
          <Skeleton className="h-32 w-full rounded-md" />
        </div>
      </div>
    );
  }

  const meta = metaFor(tournament.sport?.key);
  const liveMatches = (matches || []).filter((m: any) => m.status === 'live');
  const scheduledMatches = (matches || []).filter((m: any) => presentMatchStatus(m.status, lang, { scheduledAt: m.scheduled_at }).isUpcoming);
  const completedMatches = (matches || []).filter((m: any) => m.status === 'completed');
  const totalMatches = matches?.length || 0;
  const progressPct = totalMatches > 0 ? Math.round((completedMatches.length / totalMatches) * 100) : 0;
  const maxRound = matches?.length ? Math.max(...matches.map((m: any) => m.round)) : 0;




  const standings = (standingsQuery.data || []).map((row) => ({
    ...row,
    team: (teams || []).find((team: any) => team.id === row.teamId),
  })).filter((row) => row.team);
  const knockoutStages = new Set(['play_in', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final']);
  const bracketMatches = (matches || []).filter((match) => knockoutStages.has(match.stage));

  const finalRoundMatchCount = maxRound
    ? (matches || []).filter((m: any) => m.round === maxRound).length
    : 0;

  const status = tournament.status;
  const statusChip = status === 'in_progress'
    ? <span className="inline-flex items-center gap-1 text-[10px] font-bold text-status-live-fg bg-status-live px-2 py-0.5 rounded-full"><span className="live-dot" />{t('جارية', 'LIVE')}</span>
    : status === 'completed'
      ? <span className="text-[10px] font-bold text-status-final bg-white/20 px-2 py-0.5 rounded-full">{t('انتهت', 'Completed')}</span>
      : <span className="text-[10px] font-bold text-paper/90 bg-white/15 px-2 py-0.5 rounded-full">{t('قادمة', 'Upcoming')}</span>;

  const compName = bilingual(tournament.name_ar || meta?.nameAr, tournament.name_en || meta?.nameEn, lang, 'Tournament');
  const sportName = meta ? bilingual(meta.nameAr, meta.nameEn, lang) : '';

  const registrationChip = tournament.registration_open ? (
    countdown && !countdown.expired ? (
      <span className="bg-amber-400/95 text-amber-950 px-2 py-0.5 rounded-full font-bold text-[11px]">
        {t('يغلق التسجيل خلال', 'Closes in')} {countdown.d ? `${countdown.d}${lang === 'ar' ? 'ي ' : 'd '}` : ''}{countdown.h}{lang === 'ar' ? 'س ' : 'h '}{countdown.m}{lang === 'ar' ? 'د' : 'm'}
      </span>
    ) : countdown?.expired ? (
      <span className="bg-white/20 text-paper px-2 py-0.5 rounded-full font-bold text-[11px]">{t('انتهت فترة التسجيل', 'Reg closed')}</span>
    ) : (
      <span className="bg-primary/90 text-primary-foreground px-2 py-0.5 rounded-full font-bold text-[11px]">{t('التسجيل مفتوح', 'Reg open')}</span>
    )
  ) : null;


  const hasBowlingHeats = (bowlingHeatsQuery.data?.length ?? 0) > 0;

  const teamsCount = teams?.length || 0;
  const teamsMax = tournament.max_teams;
  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <section className="relative overflow-hidden bg-ink text-paper pb-5">
        <div className="relative z-10 px-4 safe-top pt-2">
          <div className="flex items-center justify-between">
            <button onClick={() => navigate(-1)} className="p-2 -ms-2 rounded-full text-paper/90 hover:bg-white/10 transition"
              aria-label={t('رجوع', 'Back')}>
              <ChevronLeft className={`w-5 h-5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
            </button>
            <button onClick={share} className="p-2 -me-2 rounded-full text-paper/90 hover:bg-white/10 transition"
              aria-label={t('مشاركة', 'Share')}>
              <Share2 className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-2 flex items-start gap-3">
            <div className="text-5xl leading-none drop-shadow-md">{meta?.emoji || '🏆'}</div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] uppercase tracking-widest text-paper/70 font-bold">{sportName}</p>
              <h1 className="text-xl sm:text-2xl font-black leading-tight line-clamp-2" dir="auto">{compName}</h1>
              <div className="flex items-center gap-1.5 mt-2 flex-wrap text-[11px]">
                <DivisionBadge division={tournament.gender_division} lang={lang} className="border-white/30 bg-white/10 text-paper" />
                {statusChip}
                {tournament.starts_on && (
                  <span className="inline-flex items-center gap-1 text-paper/85 bg-white/10 px-2 py-0.5 rounded-full" dir="auto">
                    <CalendarClock className="w-3 h-3" />
                    {fmtDate(tournament.starts_on, lang)}{tournament.ends_on && tournament.ends_on !== tournament.starts_on ? ` – ${fmtDate(tournament.ends_on, lang)}` : ''}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-paper/85 bg-white/10 px-2 py-0.5 rounded-full">
                  <Users className="w-3 h-3" />{teamsCount}{teamsMax ? `/${teamsMax}` : ''} {t('فريق', 'teams')}
                </span>
                {registrationChip}
              </div>
              {totalMatches > 0 && status !== 'upcoming' && completedMatches.length > 0 && (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] text-paper/80 mb-1">
                    <span className="font-semibold">{t('التقدّم', 'Progress')}</span>
                    <span className="tabular-nums">{completedMatches.length}/{totalMatches} · {progressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div className="h-full bg-white transition-all" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="px-4 mt-4">
        <ErrorBoundary>
        <Tabs value={tab} onValueChange={setTab} dir={dir}>
          <div ref={tabsBarRef} className="-mx-4 px-4 overflow-x-auto rail-scroll sticky top-0 z-10 bg-background/95 backdrop-blur py-2">
            <TabsList className="inline-flex w-max gap-0 overflow-x-auto border border-ink bg-paper p-0" dir={dir}>
              <TabsTrigger value="overview" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><Info className="w-3.5 h-3.5" />{t('نظرة', 'Overview')}</TabsTrigger>
              <TabsTrigger value="matches" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><Play className="w-3.5 h-3.5" />{t('المباريات', 'Matches')}{totalMatches > 0 && <span className="text-[9px] opacity-70 tabular-nums">{totalMatches}</span>}</TabsTrigger>
              <TabsTrigger value="bracket" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><GitBranch className="w-3.5 h-3.5" />{t('المسار', 'Bracket')}</TabsTrigger>
              <TabsTrigger value="standings" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><ListOrdered className="w-3.5 h-3.5" />{t('الترتيب', 'Standings')}</TabsTrigger>
              <TabsTrigger value="teams" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><Users className="w-3.5 h-3.5" />{t('الفرق', 'Teams')}{teamsCount > 0 && <span className="text-[9px] opacity-70 tabular-nums">{teamsCount}</span>}</TabsTrigger>
              {canViewMarket && <TabsTrigger value="agents" className="gap-1.5 rounded-none px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] data-[state=active]:bg-court data-[state=active]:text-ink md:px-4"><UserPlus className="w-3.5 h-3.5" />{t('لاعبون أحرار', 'Free agents')}</TabsTrigger>}
            </TabsList>
          </div>
          {matchesError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">{t('تعذر تحديث المباريات', 'Could not refresh matches')}</div>}

          <TabsContent value="overview" className="space-y-4 mt-4">
            <DivisionRequiredBanner />
            <RegisterPanel tournament={tournament} />


            {liveMatches.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold px-1 flex items-center gap-1.5"><span className="live-dot" />{t('مباشر الآن', 'Live now')}</h3>
                {liveMatches.slice(0, 2).map((m: any) => <MatchRow key={m.id} m={m} onSelect={setSelectedMatch} />)}
              </div>
            )}

            <PrizePodium awards={awards || []} />

            {(tournament.description_ar || tournament.description_en) && (
              <div className="bg-card rounded-md p-4 border border-border shadow-card">
                <h3 className="text-sm font-bold mb-2">{t('عن البطولة', 'About')}</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed" dir="auto">
                  {unescapeText(bilingual(tournament.description_ar, tournament.description_en, lang))}
                </p>
              </div>
            )}
            {(tournament.rules_ar || tournament.rules_en) && (
              <div className="bg-card rounded-md p-4 border border-border shadow-card">
                <h3 className="text-sm font-bold mb-2">{t('نظام البطولة', 'Format & Rules')}</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed" dir="auto">
                  {unescapeText(bilingual(tournament.rules_ar, tournament.rules_en, lang))}
                </p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="matches" className="space-y-5 mt-4">
            {hasBowlingHeats ? (
              <BowlingHeatsView tournamentId={id!} teamNames={bowlingTeamNames} />
            ) : matchesLoading ? (
              <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-md" />)}</div>
            ) : totalMatches === 0 ? (
              <div className="text-center py-16 space-y-2">
                <p className="text-5xl">📅</p>
                <p className="text-sm font-bold">{t('لم يتم جدولة أي مباراة بعد', 'No matches scheduled yet')}</p>
                <p className="text-xs text-muted-foreground">{t('ستظهر هنا فور جدولة أول مباراة', 'Matches will appear here once scheduled')}</p>
              </div>
            ) : (() => {
              // Filter chips let users cut through long schedules on match day.
              const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
              const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
              const isToday = (m: any) => {
                if (!m.scheduled_at) return false;
                const d = new Date(m.scheduled_at).getTime();
                return d >= startOfDay.getTime() && d <= endOfDay.getTime();
              };
              const counts = {
                all: totalMatches,
                live: liveMatches.length,
                today: (matches || []).filter(isToday).length,
                upcoming: scheduledMatches.length,
                completed: completedMatches.length,
              };
              const filters: { key: typeof matchFilter; label: string; count: number }[] = [
                { key: 'all', label: t('الكل', 'All'), count: counts.all },
                { key: 'live', label: t('مباشر', 'Live'), count: counts.live },
                { key: 'today', label: t('اليوم', 'Today'), count: counts.today },
                { key: 'upcoming', label: t('قادمة', 'Upcoming'), count: counts.upcoming },
                { key: 'completed', label: t('منتهية', 'Done'), count: counts.completed },
              ];
              const passes = (m: any) =>
                matchFilter === 'all' ? true
                : matchFilter === 'live' ? !!m.is_live
                : matchFilter === 'today' ? isToday(m)
                : matchFilter === 'upcoming' ? (m.status !== 'completed' && !m.is_live)
                : m.status === 'completed';
              const visibleSections = matchSections
                .map((section) => ({ ...section, list: section.list.filter(passes) }))
                .filter((section) => section.list.length > 0);
              return (
                <>
                  <div className="-mx-4 px-4 overflow-x-auto rail-scroll flex gap-1.5 pb-1">
                    {filters.map((f) => (
                      <button
                        key={f.key}
                        onClick={() => setMatchFilter(f.key)}
                        disabled={f.count === 0 && f.key !== 'all'}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition ${
                          matchFilter === f.key
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-foreground/80 disabled:opacity-40'
                        }`}
                      >
                        {f.label} <span className="tabular-nums opacity-70">{f.count}</span>
                      </button>
                    ))}
                  </div>
                  {visibleSections.length === 0 ? (
                    <div className="text-center py-12 space-y-1">
                      <p className="text-3xl">🔍</p>
                      <p className="text-xs text-muted-foreground">{t('لا توجد مباريات ضمن هذا التصفية', 'No matches in this filter')}</p>
                    </div>
                  ) : visibleSections.map(({ key, label, list }) => (
                    <div key={key} className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <h3 className="text-xs font-bold uppercase tracking-wide">{label}</h3>
                        <span className="text-[10px] text-muted-foreground tabular-nums">{list.filter((m: any) => m.status === 'completed').length}/{list.length}</span>
                      </div>
                      {list.map((m: any) => <MatchRow key={m.id} m={m} onSelect={setSelectedMatch} />)}
                    </div>
                  ))}
                </>
              );
            })()}
          </TabsContent>


          <TabsContent value="bracket" className="mt-4">
            {matchesLoading ? (
              <Skeleton className="h-64 w-full rounded-md" />
            ) : bracketMatches.length > 0 ? (
              <BracketView tournamentId={id!} matches={bracketMatches} />
            ) : (
              <div className="text-center py-16 space-y-2">
                <p className="text-5xl">🗂️</p>
                <p className="text-sm font-bold">{t('لا يوجد جدول بعد', 'No bracket yet')}</p>
                <p className="text-xs text-muted-foreground">{t('سيُنشأ الجدول تلقائياً بعد إغلاق التسجيل', 'Bracket generates once registration closes')}</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="standings" className="mt-4">
            {teamsLoading || standingsQuery.isLoading ? (
              <Skeleton className="h-48 w-full rounded-md" />
            ) : standingsQuery.error ? <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">{t('تعذر تحميل الترتيب. حاول مرة أخرى.', 'Could not load standings. Please try again.')}</div>
            : standings.length > 0 ? (
              <div className="space-y-2">
                {standings.some((row) => row.tieStatus === 'requires_lot') && <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold text-amber-800 dark:text-amber-200">{t('يوجد تعادل يحتاج قرار الإدارة', 'Requires admin resolution')}</div>}
                {(() => {
                  const groupList = (groups || []).filter((group) => standings.some((row) => row.groupId === group.id));
                  const blocks = groupList.length
                    ? groupList.map((group) => ({
                        key: group.id,
                        title: lang === 'ar' ? `مجموعة ${group.name}` : `Group ${group.name}`,
                        rows: standings.filter((row) => row.groupId === group.id),
                      }))
                    : [{ key: 'all', title: '', rows: standings }];
                  return blocks.map((block) => (
                    <div key={block.key} className="space-y-1.5">
                      {block.title && <h3 className="px-1 text-xs font-bold uppercase tracking-wide">{block.title}</h3>}
                      <StandingsTable rows={block.rows} lang={lang} t={t} />
                    </div>
                  ));
                })()}
              </div>
            ) : (
              <div className="text-center py-16 space-y-2">
                <p className="text-5xl">📊</p>
                <p className="text-sm font-bold">{t('الترتيب سيظهر بعد أول النتائج', 'Standings appear after first results')}</p>
              </div>
            )}
          </TabsContent>


          <TabsContent value="teams" className="mt-4 space-y-3">
            {tournament.sport?.key === 'football' && footballRosterError && (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-center">
                <p className="text-sm font-bold">{t('تعذر تحميل قوائم الفرق', 'Could not load team rosters')}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t('تحقق من الاتصال ثم حاول مرة أخرى.', 'Check your connection, then try again.')}</p>
                <button type="button" className="mt-3 rounded-md border border-border bg-background px-3 py-2 text-xs font-bold" onClick={() => refetchFootballRoster()}>{t('إعادة المحاولة', 'Try again')}</button>
              </div>
            )}
            {teamsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-md" />)}</div>
            ) : teams && teams.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {teams.map((team: any) => {
                  const members = membersByTeam[team.id] || [];
                  const captain = (captainProfiles || []).find((p: any) => p.id === team.captain_user_id);
                  const capName = captain ? bilingual(captain.full_name_ar, captain.full_name_en, lang, captain.kunya) : null;
                  const targetSize = tournament.sport?.key === 'football' ? 14 : tournament.team_size;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => setSelectedTeam(team)}
                      className="bg-card rounded-md p-3 border border-border shadow-card text-start hover:border-primary/50 active:scale-[0.99] transition"
                      aria-label={t(`عرض تفاصيل فريق ${team.name}`, `View team ${team.name}`)}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {team.crest_url ? <img src={team.crest_url} alt="" className="w-full h-full object-cover" />
                            : <span className="text-lg font-black text-primary">{team.name?.[0] || 'T'}</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold truncate" dir="auto">{team.name}</p>
                          {capName && (
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate" dir="auto">
                              <Crown className="w-3 h-3 text-amber-500" />{capName}
                            </p>
                          )}
                        </div>
                        <div className="text-end flex-shrink-0">
                          <p className="text-[11px] font-bold tabular-nums">
                            {tournament.sport?.key === 'football' && footballRosterError
                              ? t('القائمة غير متاحة', 'Roster unavailable')
                              : tournament.sport?.key === 'football' && footballRosterLoading
                              ? t('جارٍ تحميل القائمة', 'Loading roster')
                              : <>{members.length}{targetSize ? `/${targetSize}` : ''}</>}
                          </p>
                          <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{t('لاعبين', 'players')}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-16 space-y-2">
                <p className="text-5xl">👥</p>
                <p className="text-sm font-bold">{t('لا توجد فرق بعد', 'No teams yet')}</p>
                {tournament.registration_open && (
                  <p className="text-xs text-muted-foreground">{t('كن أول من يُنشئ فريقاً!', 'Be the first to build a team!')}</p>
                )}
              </div>
            )}
          </TabsContent>

          {canViewMarket && <TabsContent value="agents" className="mt-4">
            <FreeAgentMarketplace tournamentId={id!} sport={tournament.sport} />
          </TabsContent>}
        </Tabs>
        </ErrorBoundary>
      </div>

      <TeamDetailSheet
        open={!!selectedTeam}
        onOpenChange={(v) => { if (!v) setSelectedTeam(null); }}
        team={selectedTeam}
        sportKey={tournament.sport?.key}
        footballRoster={tournament.sport?.key === 'football' && selectedTeam
          ? (footballRoster || []).filter((member) => member.team_id === selectedTeam.id)
          : undefined}
        footballRosterLoading={footballRosterLoading}
        footballRosterError={footballRosterError}
        onFootballRosterRetry={() => refetchFootballRoster()}
      />

      <MatchDetailSheet
        open={!!selectedMatch}
        onOpenChange={(v) => { if (!v) setSelectedMatch(null); }}
        match={selectedMatch}
      />

      <BottomNav />
    </div>
  );
};

export default TournamentDetailPage;
