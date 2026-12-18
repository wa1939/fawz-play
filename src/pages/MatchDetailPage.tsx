import React, { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronLeft, Clock, ListChecks, MapPin, Star, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { bilingual, fmtDateTime, fmtDateTimeWindow } from "@/lib/format";
import { fetchMatchDetails, type QueryClient } from "@/features/tournament/api/queries";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { AsyncContent } from "@/features/tournament/presentation/AsyncContent";
import { MatchStatusBadge } from "@/features/tournament/presentation/MatchStatusBadge";
import { MatchLineupView } from "@/features/tournament/presentation/MatchLineupView";
import { presentMatchStatus } from "@/features/tournament/presentation/matchStatus";
import { stageLabel } from "@/features/tournament/presentation/competitionLabels";
import { normalizeMatchStats } from "@/features/tournament/presentation/matchStats";
import { useTournamentRealtime } from "@/hooks/useTournamentRealtime";
import MatchLogistics from "@/components/tournament/MatchLogistics";
import AttendanceButtons from "@/components/tournament/AttendanceButtons";
import MomentumBar from "@/components/tournament/MomentumBar";
import MVPCard from "@/components/tournament/MVPCard";
import StatsBars from "@/components/tournament/StatsBars";
import { MatchAttendancePanel } from "@/features/attendance/MatchAttendancePanel";
import { DivisionBadge } from "@/features/tournament/presentation/DivisionBadge";

const eventIcon: Record<string, string> = { goal: "⚽️", yellow_card: "🟨", red_card: "🟥", substitution: "🔁", ace: "💥", wicket: "🎯", boundary_4: "4️⃣", boundary_6: "6️⃣", strike: "🎳", spare: "/", block: "🛡️", kill: "💪" };

const MatchDetailPage: React.FC = () => {
  const { id, matchId } = useParams<{ id: string; matchId: string }>();
  const { t, dir, lang } = useLanguage();
  const navigate = useNavigate();
  const [tab, setTab] = useState("summary");
  const query = useQuery({
    queryKey: matchId ? tournamentKeys.match(matchId) : ["matches", "missing"],
    enabled: !!matchId,
    queryFn: () => fetchMatchDetails(supabase as unknown as QueryClient, matchId!),
  });
  useTournamentRealtime({ tournamentId: id, matchId });

  return <AsyncContent loading={query.isLoading} error={query.error} data={query.data} onRetry={() => query.refetch()} loadingView={<div className="min-h-screen bg-background flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" /></div>} emptyView={<div className="p-8 text-center">{t("المباراة غير موجودة", "Match not found")}</div>}>
    {(m) => {
      const status = presentMatchStatus(m.status, lang, { scheduledAt: m.scheduled_at, minute: m.minute, period: m.current_period });
      const tournament = m.tournament;
      const sportKey = tournament?.sport?.key || m.sport?.key || "football";
      const nameA = m.team_a?.name || t("الفريق الأول", "Team A");
      const nameB = m.team_b?.name || t("الفريق الثاني", "Team B");
      const compName = bilingual(tournament?.name_ar, tournament?.name_en, lang, t("مباراة", "Match"));
      const stats = normalizeMatchStats(m.match_stats);
      const teams = [m.team_a, m.team_b].filter((team) => !!team?.id && !!team.name).map((team) => ({ id: team!.id!, name: team!.name! }));
      return <div className="min-h-screen bg-background pb-8" dir={dir}>
        <section className="relative bg-paper text-ink pb-6">
          <div className="relative z-10 px-4 safe-top pt-2">
            <button onClick={() => navigate(`/tournaments/${id ?? m.tournament_id}`)} aria-label={t("رجوع", "Back")} className="p-2 -ms-2 rounded-full text-ink/80 hover:text-ink"><ChevronLeft className={`w-5 h-5 ${dir ==="rtl" ? "rotate-180" : ""}`} /></button>
            <p className="text-[11px] text-ink/70 mt-3" dir="auto">{compName} • {stageLabel(m.stage, lang)} • {t("الجولة", "Round")} {m.round}</p>
            {tournament?.gender_division && <DivisionBadge division={tournament.gender_division} lang={lang} className="mt-2 border-line bg-ice text-ink" />}
            <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              {[{ team: m.team_a, name: nameA }, { team: m.team_b, name: nameB }].map(({ team, name }, index) => <React.Fragment key={index}>{index === 1 && <div className="text-center">
                <MatchStatusBadge status={m.status} lang={lang} scheduledAt={m.scheduled_at} minute={m.minute} period={m.current_period} />
                <div className="mt-2 text-4xl font-black tabular-nums leading-none">{m.score_a ?? "–"}<span className="text-ink/40 mx-2">:</span>{m.score_b ?? "–"}</div>
                {status.tone === "scheduled" && m.scheduled_at && <p className="text-[11px] text-ink/70 mt-1">{fmtDateTimeWindow(m.scheduled_at, (m as { scheduled_end_at?: string | null }).scheduled_end_at, lang)}</p>}
              </div>}<div className="text-center min-w-0"><div className="w-14 h-14 rounded-full bg-ice mx-auto mb-2 flex items-center justify-center text-2xl font-black overflow-hidden">{team?.crest_url ? <img src={team.crest_url} alt="" className="h-full w-full object-cover" /> : name[0]}</div><p className="text-sm font-bold truncate" dir="auto">{name}</p></div></React.Fragment>)}
            </div>
            <div className="mt-5 flex items-center justify-center gap-4 text-[11px] text-ink/70 flex-wrap">{m.scheduled_at && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{fmtDateTimeWindow(m.scheduled_at, (m as { scheduled_end_at?: string | null }).scheduled_end_at, lang)}</span>}{(m.venue || tournament?.default_venue) && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{m.venue || tournament?.default_venue}</span>}</div>
          </div>
        </section>
        <div className="px-4 mt-4">
          <Tabs value={tab} onValueChange={setTab}><TabsList className="w-full grid grid-cols-4"><TabsTrigger value="summary"><Star className="w-3.5 h-3.5 me-1" />{t("الملخص", "Summary")}</TabsTrigger><TabsTrigger value="lineup"><Users className="w-3.5 h-3.5 me-1" />{t("التشكيلة", "Lineup")}</TabsTrigger><TabsTrigger value="timeline"><ListChecks className="w-3.5 h-3.5 me-1" />{t("الأحداث", "Events")}</TabsTrigger><TabsTrigger value="stats"><BarChart3 className="w-3.5 h-3.5 me-1" />{t("إحصائيات", "Stats")}</TabsTrigger></TabsList>
            <TabsContent value="summary" className="mt-4 space-y-3">
              {!status.isResult && m.status !== "cancelled" && <div className="bg-card rounded-md p-4 border border-border shadow-card"><h3 className="text-xs font-bold mb-2 text-muted-foreground uppercase tracking-wide">{t("هل ستأتي للمشاهدة؟", "Will you come watch?")}</h3><AttendanceButtons matchId={m.id} /></div>}
              <MatchAttendancePanel tournamentId={id ?? m.tournament_id} matchId={m.id} />
              <MatchLogistics match={m as any} tournamentName={compName} defaults={{ venue: tournament?.default_venue, address: tournament?.default_venue_address, lat: tournament?.default_venue_lat, lng: tournament?.default_venue_lng }} />
              {status.isLive && <MomentumBar stats={stats} nameA={nameA} nameB={nameB} />}{typeof stats.mvp_name === "string" && <MVPCard stats={stats} />}
              {m.winner_id && <div className="bg-card rounded-md p-4 border border-primary/30 shadow-card flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">🏆</div><div><p className="text-[11px] text-muted-foreground">{t("الفائز", "Winner")}</p><p className="text-base font-bold" dir="auto">{m.winner_id === m.team_a?.id ? nameA : m.winner_id === m.team_b?.id ? nameB : t("لم يُحدد", "TBD")}</p></div></div>}
              {m.result_payload?.kind === "sets" && <div className="rounded-md border bg-card p-4"><h3 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{t("نتيجة الأشواط", "Set result")}</h3><ol className="space-y-1">{m.result_payload.sets.map((set, index) => <li key={index} className="flex justify-between text-sm"><span>{t("الشوط", "Set")} {index + 1}</span><strong>{set.home}–{set.away}</strong></li>)}</ol></div>}
              {m.notes && <div className="bg-muted/50 rounded-md p-3 text-xs text-muted-foreground whitespace-pre-line" dir="auto">{m.notes}</div>}
            </TabsContent>
            <TabsContent value="lineup" className="mt-4"><MatchLineupView lineups={m.lineups} teams={teams} lang={lang} /></TabsContent>
            <TabsContent value="timeline" className="mt-4 space-y-2">{m.events.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">{t("لا توجد أحداث بعد", "No events yet")}</p> : m.events.map((event) => <div key={event.id} className="bg-card rounded-md p-3 border border-border flex items-start gap-3"><div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-lg">{eventIcon[event.event_type] || "•"}</div><div className="flex-1 min-w-0"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold capitalize">{event.event_type.replace(/_/g, " ")}</p><span className="text-xs font-bold text-primary tabular-nums">{event.minute ?? "—"}'</span></div><p className="text-xs text-muted-foreground mt-0.5" dir="auto">{event.team?.name}{event.note && ` — ${event.note}`}</p></div></div>)}</TabsContent>
            <TabsContent value="stats" className="mt-4">{Object.keys(stats).length ? <StatsBars sport={sportKey} stats={stats} nameA={nameA} nameB={nameB} /> : <p className="text-sm text-muted-foreground text-center py-8">{t("الإحصائيات غير متوفرة بعد", "Stats not available yet")}</p>}</TabsContent>
          </Tabs>
        </div>
      </div>;
    }}
  </AsyncContent>;
};

export default MatchDetailPage;
