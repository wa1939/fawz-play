import { useEffect, useMemo, useRef, useState } from "react";
import { APP_TIMEZONE } from '@/config/app';
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, CheckCircle2, RefreshCw, Search, Shield, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import { createTournamentCommands } from "@/features/tournament/api/commands";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { DraftMatchScheduler } from "./DraftMatchScheduler";
import { FixtureControls } from "./FixtureControls";
import { MatchOperationsPanel } from "./MatchOperationsPanel";
import { TournamentReadinessPanel } from "./TournamentReadinessPanel";
import { TournamentSettingsForm } from "./TournamentSettingsForm";
import { RegistrationsPanel } from "./RegistrationsPanel";
import { BowlingHeatsPanel } from "./BowlingHeatsPanel";
import { useAdminMatchWorkspace } from "./useAdminMatchWorkspace";
import { RankedEventEditor, TiebreakResolution } from "./RankingControls";
import { DivisionBadge } from "@/features/tournament/presentation/DivisionBadge";
import { countRosterRoles } from "@/features/tournament/roster";

function WorkspaceSkeleton() {
  return <div className="space-y-3 p-4" aria-label="Loading tournament workspace"><div className="h-8 w-1/2 animate-pulse rounded bg-muted" /><div className="h-28 animate-pulse rounded-md bg-muted" /><div className="h-28 animate-pulse rounded-md bg-muted" /></div>;
}

export function AdminTournamentWorkspace({ tournamentId, sportName, sportKey }: { tournamentId: string; sportName?: string; sportKey?: string }) {
  const { t, lang } = useLanguage();
  const query = useAdminMatchWorkspace(tournamentId);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const matchPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedMatchId && window.innerWidth < 1280) matchPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedMatchId]);
  if (query.isPending) return <WorkspaceSkeleton />;
  if (query.isError || !query.data) return <div className="m-4 rounded-md border border-destructive/30 bg-destructive/5 p-4"><div className="flex items-center gap-2 font-semibold text-destructive"><AlertTriangle className="h-4 w-4" />{t("تعذر تحميل غرفة التحكم", "Could not load the control room")}</div><p className="mt-1 text-sm text-muted-foreground">{t("تحقق من صلاحية المشرف ثم أعد المحاولة.", "Check admin access, then retry.")}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => query.refetch()}><RefreshCw className="me-2 h-4 w-4" />{t("إعادة المحاولة", "Retry")}</Button></div>;
  const workspace = query.data;
  const teamName = (id: string | null) => workspace.teams.find((team) => team.id === id)?.name ?? "TBD";
  const slotLabel = (teamId: string | null, sourceMatchId: string | null) => {
    const team = workspace.teams.find((item) => item.id === teamId);
    if (team) return team.name;
    const source = sourceMatchId ? workspace.matches.find((item) => item.id === sourceMatchId) : undefined;
    if (source) return t(`الفائز من مباراة ${source.match_order} (جولة ${source.round})`, `Winner of match ${source.match_order} (round ${source.round})`);
    return t("بانتظار التأهل", "Awaiting qualifier");
  };
  const filteredMatches = workspace.matches.filter((match) => (statusFilter === "all" || match.status === statusFilter) && `${teamName(match.participant_a_id)} ${teamName(match.participant_b_id)} ${match.stage}`.toLowerCase().includes(search.toLowerCase()))
    .slice()
    .sort((a, b) => {
      if (a.scheduled_at && b.scheduled_at && a.scheduled_at !== b.scheduled_at) return a.scheduled_at < b.scheduled_at ? -1 : 1;
      if (Boolean(a.scheduled_at) !== Boolean(b.scheduled_at)) return a.scheduled_at ? -1 : 1;
      return a.round - b.round || a.match_order - b.match_order;
    });
  const selectedMatch = filteredMatches.find((match) => match.id === selectedMatchId) ?? filteredMatches[0];
  const showFreeAgents = workspace.tournament.registration_policy === "team_or_free_agent";
  const isFootball = sportKey === "football";
  const isBowling = sportKey === "bowling" || workspace.tournament.rules_code === "manual_ranked_event";
  return <div className="border-t bg-muted/10 p-3 md:p-5">
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border bg-card p-3"><Trophy className="h-4 w-4 text-primary" />{sportName && <><span className="font-semibold">{sportName}</span><span aria-hidden="true">·</span></>}<strong>{t(workspace.tournament.name_ar ?? "", workspace.tournament.name_en ?? "")}</strong><DivisionBadge division={workspace.tournament.gender_division} lang={lang} /><Badge variant="secondary">{workspace.tournament.registration_policy.replace(/_/g, " ")}</Badge></div>
    <div className={`mb-4 grid grid-cols-2 gap-2 ${showFreeAgents ?"sm:grid-cols-4" : "sm:grid-cols-3"}`}>
      <Stat label={t("الفرق", "Teams")} value={workspace.teams.length} icon={<Users className="h-4 w-4" />} />
      <Stat label={t("المباريات", "Matches")} value={workspace.matches.length} icon={<CalendarDays className="h-4 w-4" />} />
      {showFreeAgents && <Stat label={t("لاعبون أحرار", "Free agents")} value={workspace.unassigned_free_agents} icon={<Shield className="h-4 w-4" />} />}
      <Stat label={t("مشكلات مانعة", "Blockers")} value={workspace.readiness.filter((item) => item.severity === "blocker").length} icon={<AlertTriangle className="h-4 w-4" />} />
    </div>
    <Tabs defaultValue="overview" className="space-y-4">
      <TabsList className="h-auto w-full justify-start overflow-x-auto bg-background p-1"><TabsTrigger value="overview">{t("نظرة عامة", "Overview")}</TabsTrigger><TabsTrigger value="fixtures">{t("الجدول", "Fixtures")}</TabsTrigger><TabsTrigger value="matches">{t("المباريات", "Matches")}</TabsTrigger><TabsTrigger value="teams">{t("الفرق", "Teams")}</TabsTrigger><TabsTrigger value="registrations">{t("المسجلون", "Registrations")}</TabsTrigger><TabsTrigger value="standings">{t("الترتيب", "Standings")}</TabsTrigger>{isBowling && <TabsTrigger value="heats">{t("أشواط البولينج", "Bowling heats")}</TabsTrigger>}</TabsList>
      {isBowling && <TabsContent value="heats"><BowlingHeatsPanel workspace={workspace} /></TabsContent>}
      <TabsContent value="overview" className="space-y-4"><TournamentReadinessPanel items={workspace.readiness} /><TournamentSettingsForm workspace={workspace} /><FinalizationControl workspace={workspace} /></TabsContent>
      <TabsContent value="fixtures"><FixtureControls workspace={workspace} /></TabsContent>
      <TabsContent value="matches" className="space-y-4"><div className="sticky top-0 z-10 -mx-1 rounded-md bg-background/95 px-1 py-2 backdrop-blur"><div className="grid gap-2 sm:grid-cols-[1fr_180px]"><div className="relative"><Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="ps-9" placeholder={t("ابحث عن فريق أو مرحلة", "Search team or stage")} value={search} onChange={(event) => setSearch(event.target.value)} /></div><select aria-label={t("حالة المباراة", "Match status")} className="rounded-md border bg-background px-3 py-2 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">{t("كل الحالات", "All statuses")}</option>{["draft", "scheduled", "live", "completed", "postponed", "cancelled"].map((status) => <option key={status} value={status}>{status}</option>)}</select></div><p className="mt-2 text-xs text-muted-foreground">{t(`${filteredMatches.length} مباراة · اختر مباراة لتعديل موعدها ومكانها`, `${filteredMatches.length} matches · pick one to set its time and venue`)}</p></div><div className="grid gap-4 lg:grid-cols-[300px_1fr]"><div className="max-h-[60vh] space-y-2 overflow-y-auto pe-1 lg:max-h-[70vh]">{filteredMatches.map((match) => <button key={match.id} type="button" onClick={() => setSelectedMatchId(match.id)} className={`w-full rounded-md border p-3 text-start transition-colors ${selectedMatch?.id === match.id ?"border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}><div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{match.stage} · R{match.round}</span><Badge variant={match.status === "live" ? "destructive" : "secondary"}>{match.status}</Badge></div><p className="mt-2 truncate text-sm font-medium">{slotLabel(match.participant_a_id, match.source_a_match_id)} vs {slotLabel(match.participant_b_id, match.source_b_match_id)}</p><p className="mt-1 truncate text-xs text-muted-foreground">{match.scheduled_at ? new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE }).format(new Date(match.scheduled_at)) : t("بدون موعد", "No time set")}{match.venue ? ` · ${match.venue}` : ""}</p></button>)}{!filteredMatches.length && <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{t("لا توجد مباريات مطابقة", "No matching games")}</p>}</div><div ref={matchPanelRef} className="scroll-mt-4">{selectedMatch ? <MatchOperationsPanel key={`${selectedMatch.id}-${selectedMatch.version}`} match={selectedMatch} workspace={workspace} /> : <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">{t("اختر مباراة لإدارتها", "Select a match to manage")}</div>}</div></div><DraftMatchScheduler workspace={workspace} startCollapsed={workspace.matches.length > 0} /></TabsContent>
      <TabsContent value="teams"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{workspace.teams.map((team) => { const members = workspace.participants.filter((participant) => participant.team_id === team.id); const counts = countRosterRoles(members.map((member) => ({ team_role: member.team_role ?? null }))); return <article key={team.id} className="rounded-md border bg-card p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold">{team.name}</h3><p className="text-xs text-muted-foreground">{team.club_code ?? t("بدون إدارة", "No club")}</p></div><Badge variant={team.is_locked ? "secondary" : "outline"}>{team.is_locked ? t("مقفل", "Locked") : t("مفتوح", "Open")}</Badge></div>{isFootball ? <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold"><span>{t(`${counts.players}/14 لاعبًا`, `${counts.players}/14 players`)}</span><span>{t(`${counts.coaches}/1 مدرب`, `${counts.coaches}/1 coach`)}</span><span>{t(`${counts.managers}/1 مدير`, `${counts.managers}/1 manager`)}</span><span className="font-normal text-muted-foreground">Pot {team.pot ?? "—"}</span></div> : <p className="mt-4 text-sm">{counts.players} {t("لاعب", "players")} · Pot {team.pot ?? "—"}</p>}<div className="mt-2 space-y-1">{members.slice(0, 6).map((member) => <p key={member.id} className="truncate text-xs text-muted-foreground">{bilingual(member.full_name_ar, member.full_name_en, lang, t("غير مسمّى", "Unnamed"))}</p>)}</div></article>; })}</div></TabsContent>
      <TabsContent value="registrations"><RegistrationsPanel workspace={workspace} /></TabsContent>
      <TabsContent value="standings" className="space-y-4"><RankedEventEditor workspace={workspace} /><TiebreakResolution workspace={workspace} /><div className="overflow-x-auto rounded-md border bg-card"><table className="w-full min-w-[640px] text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="p-3 text-start">#</th><th className="p-3 text-start">{t("الفريق", "Team")}</th><th className="p-3">P</th><th className="p-3">W</th><th className="p-3">D</th><th className="p-3">L</th><th className="p-3">+/-</th><th className="p-3">PTS</th></tr></thead><tbody>{workspace.standings.map((row) => <tr key={`${row.group_id}-${row.team_id}`} className="border-t"><td className="p-3">{row.rank}</td><td className="p-3 font-medium">{teamName(row.team_id)}</td><td className="p-3 text-center">{row.played}</td><td className="p-3 text-center">{row.won}</td><td className="p-3 text-center">{row.drawn}</td><td className="p-3 text-center">{row.lost}</td><td className="p-3 text-center">{row.difference}</td><td className="p-3 text-center font-bold">{row.competition_points}</td></tr>)}</tbody></table>{!workspace.standings.length && !workspace.capabilities.ranked_event && <p className="p-8 text-center text-sm text-muted-foreground">{t("سيظهر الترتيب بعد نشر المباريات", "Standings will appear after fixtures are published")}</p>}</div></TabsContent>
    </Tabs>
  </div>;
}

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) { return <div className="rounded-md border bg-card p-3"><div className="flex items-center gap-2 text-xs text-muted-foreground">{icon}{label}</div><p className="mt-1 text-xl font-bold">{value}</p></div>; }

function FinalizationControl({ workspace }: { workspace: NonNullable<ReturnType<typeof useAdminMatchWorkspace>["data"]> }) {
  const { t } = useLanguage(); const queryClient = useQueryClient(); const commands = useMemo(() => createTournamentCommands(supabase), []); const [reason, setReason] = useState("");
  const mutation = useMutation({ retry: false, mutationFn: () => commands.finalizeTournament({ tournamentId: workspace.tournament.id, expectedVersion: workspace.tournament.version, reason }), onSuccess: () => { toast.success(t("تم إنهاء البطولة", "Tournament finalized")); void queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(workspace.tournament.id) }); }, onError: () => toast.error(t("تعذر إنهاء البطولة", "Could not finalize tournament")) });
  if (!workspace.capabilities.can_finalize) return null;
  return <section className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-4"><div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-emerald-600" />{t("إنهاء البطولة", "Finalize tournament")}</div><p className="mt-1 text-xs text-muted-foreground">{t("يتحقق الخادم من اكتمال النتائج قبل اعتماد البطولة.", "The server verifies all required results before finalization.")}</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("ملاحظة الاعتماد", "Finalization note")} /><Button disabled={!reason.trim() || mutation.isPending} onClick={() => mutation.mutate()}><Trophy className="me-2 h-4 w-4" />{t("اعتماد النتائج", "Finalize results")}</Button></div></section>;
}
