import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ListChecks, Radio, Save, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { createTournamentCommands } from "@/features/tournament/api/commands";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { AdminMatchWorkspace, MatchResultPayload, MatchStatus } from "@/features/tournament/api/contracts";
import { isoToLocal, localToIso } from "@/lib/appTime";

type AdminMatch = AdminMatchWorkspace["matches"][number];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="text-xs">{label}</span>{children}</label>;
}

function useMatchMutation(tournamentId: string, fn: () => Promise<unknown>, success: string) {
  const queryClient = useQueryClient();
  const { lang } = useLanguage();
  return useMutation({
    retry: false,
    mutationFn: fn,
    onSuccess: () => {
      toast.success(success);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: ["admin-tournaments-index"] }),
      ]);
    },
    onError: (error) => toast.error(getTournamentErrorMessage(error, lang)),
  });
}

export function MatchLogisticsForm({ match }: { match: AdminMatch }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const [scheduledAt, setScheduledAt] = useState(isoToLocal(match.scheduled_at));
  const [venue, setVenue] = useState(match.venue ?? "");
  const [address, setAddress] = useState(match.venue_address ?? "");
  const [lat, setLat] = useState(match.venue_lat?.toString() ?? "");
  const [lng, setLng] = useState(match.venue_lng?.toString() ?? "");
  const [notes, setNotes] = useState(match.notes ?? "");
  const coordinatesValid = Boolean(lat) === Boolean(lng) && (!lat || (Number.isFinite(Number(lat)) && Math.abs(Number(lat)) <= 90 && Number.isFinite(Number(lng)) && Math.abs(Number(lng)) <= 180));
  const mutation = useMatchMutation(match.tournament_id, () => commands.updateMatchLogistics({
    matchId: match.id, expectedVersion: match.version,
    scheduledAt: scheduledAt ? localToIso(scheduledAt) : null,
    venue: venue.trim() || null, venueAddress: address.trim() || null,
    venueLat: lat ? Number(lat) : null, venueLng: lng ? Number(lng) : null,
    notes: notes.trim() || null,
  }), t("تم حفظ مكان وموعد المباراة", "Match logistics saved"));
  return <section className="space-y-3" aria-label="Match logistics">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4" />{t("الموعد والمكان", "Schedule & venue")}</h4>
    <div className="grid gap-3 md:grid-cols-2">
      <Field label={t("التاريخ والوقت (بالتوقيت المحلي)", "Date & time (local time)")}><Input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></Field>
      <Field label={t("الملعب", "Venue")}><Input value={venue} onChange={(event) => setVenue(event.target.value)} /></Field>
      <Field label={t("العنوان", "Address")}><Input value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2"><Field label={t("خط العرض", "Latitude")}><Input inputMode="decimal" value={lat} onChange={(event) => setLat(event.target.value)} /></Field><Field label={t("خط الطول", "Longitude")}><Input inputMode="decimal" value={lng} onChange={(event) => setLng(event.target.value)} /></Field></div>
    </div>
    {!coordinatesValid && <p className="text-xs text-destructive">{t("أدخل خط العرض والطول معاً", "Enter both latitude and longitude")}</p>}
    <Field label={t("ملاحظات داخلية", "Internal notes")}><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
    <Button size="sm" disabled={!coordinatesValid || mutation.isPending} onClick={() => mutation.mutate()}><Save className="me-2 h-4 w-4" />{t("حفظ", "Save")}</Button>
  </section>;
}

const STATUS_COPY: Record<MatchStatus, [string, string]> = {
  draft: ["مسودة", "Draft"], scheduled: ["مجدولة", "Scheduled"], live: ["مباشر", "Live"],
  completed: ["مكتملة", "Completed"], postponed: ["مؤجلة", "Postponed"], cancelled: ["ملغاة", "Cancelled"],
};

export function MatchStatusControl({ match }: { match: AdminMatch }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const [reason, setReason] = useState("");
  const [minute, setMinute] = useState(match.minute?.toString() ?? "");
  const [period, setPeriod] = useState(match.current_period ?? "");
  const [target, setTarget] = useState<MatchStatus | null>(null);
  const mutation = useMatchMutation(match.tournament_id, () => {
    if (!target) throw new Error("Select status");
    return commands.transitionMatch({
    matchId: match.id, expectedVersion: match.version, toStatus: target,
    reason: reason.trim() || null, currentMinute: minute ? Number(minute) : null, currentPeriod: period.trim() || null,
  }); }, t("تم تحديث حالة المباراة", "Match status updated"));
  const requiresReason = target === "postponed" || target === "cancelled";
  return <section className="space-y-3" aria-label="Match status">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><Radio className="h-4 w-4" />{t("حالة المباراة", "Match status")}</h4>
    <div className="flex flex-wrap gap-2">{match.allowed_transitions.map((status) => <Button key={status} size="sm" variant={target === status ? "default" : "outline"} onClick={() => setTarget(status)}>{t(...STATUS_COPY[status])}</Button>)}</div>
    {target && <div className="grid gap-2 md:grid-cols-3">
      <Input placeholder={t("السبب عند التأجيل أو الإلغاء", "Reason for postpone/cancel")} value={reason} onChange={(event) => setReason(event.target.value)} />
      <Input type="number" min="0" placeholder={t("الدقيقة", "Minute")} value={minute} onChange={(event) => setMinute(event.target.value)} />
      <Input placeholder={t("الفترة", "Period")} value={period} onChange={(event) => setPeriod(event.target.value)} />
    </div>}
    {target && <Button size="sm" disabled={mutation.isPending || (requiresReason && !reason.trim())} onClick={() => mutation.mutate()}>{t("تأكيد الحالة", "Confirm status")}</Button>}
    {!match.allowed_transitions.length && <p className="text-xs text-muted-foreground">{t("لا توجد انتقالات متاحة من الخادم", "No server-approved transitions available")}</p>}
  </section>;
}

export function MatchResultEditor({ match }: { match: AdminMatch }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const existing = match.result_payload;
  const [home, setHome] = useState(existing?.kind === "aggregate" ? String(existing.home) : "");
  const [away, setAway] = useState(existing?.kind === "aggregate" ? String(existing.away) : "");
  const [penaltyHome, setPenaltyHome] = useState("");
  const [penaltyAway, setPenaltyAway] = useState("");
  const initialSets = existing?.kind === "sets" ? existing.sets.map((set) => `${set.home}-${set.away}`).join(", ") : "";
  const [sets, setSets] = useState(initialSets);
  const [reason, setReason] = useState("");
  const [rollbackReason, setRollbackReason] = useState("");
  const [walkoverWinner, setWalkoverWinner] = useState<"home" | "away" | null>(null);
  const walkoverPayload = (winner: "home" | "away"): MatchResultPayload => match.result_descriptor.kind === "aggregate"
    ? { schema_version: 1, kind: "aggregate", home: 0, away: 0, decider: { kind: "walkover", winner } }
    : { schema_version: 1, kind: "sets", sets: [winner === "home" ? { home: 1, away: 0 } : { home: 0, away: 1 }], walkover: winner };
  const walkover = useMatchMutation(match.tournament_id, () => {
    if (!walkoverWinner) throw new Error("Select opponent");
    const input = { matchId: match.id, expectedVersion: match.version, result: walkoverPayload(walkoverWinner), reason: reason.trim() || "Disqualification: incomplete roster at kickoff" };
    return match.result_payload ? commands.correctMatchResult(input) : commands.submitMatchResult(input);
  }, t("تم اعتماد الإقصاء والفوز بالانسحاب", "Disqualification recorded"));
  const payload = (): MatchResultPayload => {
    if (match.result_descriptor.kind === "aggregate") {
      const tied = home === away;
      return { schema_version: 1, kind: "aggregate", home: Number(home), away: Number(away),
        ...(tied && !match.result_descriptor.allows_draw ? { decider: { kind: "penalties" as const, home: Number(penaltyHome), away: Number(penaltyAway) } } : {}) };
    }
    return { schema_version: 1, kind: "sets", sets: sets.split(",").map((value) => {
      const [setHome, setAway] = value.trim().split("-").map(Number);
      return { home: setHome, away: setAway };
    }) };
  };
  const valid = match.result_descriptor.kind === "aggregate"
    ? home !== "" && away !== "" && Number(home) >= 0 && Number(away) >= 0 && (match.result_descriptor.allows_draw || home !== away || (match.result_descriptor.allows_penalties && penaltyHome !== "" && penaltyAway !== "" && penaltyHome !== penaltyAway))
    : /^\s*\d+\s*-\s*\d+(\s*,\s*\d+\s*-\s*\d+)*\s*$/.test(sets) && sets.split(",").every((value) => { const [a, b] = value.trim().split("-").map(Number); return a !== b; });
  const submit = useMatchMutation(match.tournament_id, () => match.result_payload
    ? commands.correctMatchResult({ matchId: match.id, expectedVersion: match.version, result: payload(), reason })
    : commands.submitMatchResult({ matchId: match.id, expectedVersion: match.version, result: payload() }), t("تم حفظ النتيجة", "Result saved"));
  const rollback = useMatchMutation(match.tournament_id, () => commands.rollbackMatchResult({ matchId: match.id, expectedVersion: match.version, reason: rollbackReason }), t("تم التراجع عن النتيجة", "Result rolled back"));
  return <section className="space-y-3" aria-label="Match result">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4" />{t("النتيجة الرسمية", "Official result")}</h4>
    {match.result_descriptor.kind === "aggregate" ? <div className="grid grid-cols-2 gap-2"><Field label={t("الفريق الأول", "Home")}><Input type="number" min="0" value={home} onChange={(event) => setHome(event.target.value)} /></Field><Field label={t("الفريق الثاني", "Away")}><Input type="number" min="0" value={away} onChange={(event) => setAway(event.target.value)} /></Field></div>
      : <Field label={t("الأشواط (مثال: 25-20, 22-25, 15-12)", "Sets (example: 25-20, 22-25, 15-12)")}><Input value={sets} onChange={(event) => setSets(event.target.value)} /></Field>}
    {match.result_descriptor.kind === "aggregate" && home !== "" && home === away && !match.result_descriptor.allows_draw && match.result_descriptor.allows_penalties && <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"><p className="mb-2 text-xs font-medium">{t("نتيجة ركلات الترجيح مطلوبة", "Penalty shootout score required")}</p><div className="grid grid-cols-2 gap-2"><Input aria-label="Home penalties" type="number" min="0" value={penaltyHome} onChange={(event) => setPenaltyHome(event.target.value)} /><Input aria-label="Away penalties" type="number" min="0" value={penaltyAway} onChange={(event) => setPenaltyAway(event.target.value)} /></div></div>}
    {match.result_payload && <Input placeholder={t("سبب التصحيح", "Correction reason")} value={reason} onChange={(event) => setReason(event.target.value)} />}
    {match.result_descriptor.allows_walkover && (match.result_descriptor.can_submit || match.result_descriptor.can_correct) && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
      <Input aria-label={t("سبب الإقصاء", "Disqualification reason")} placeholder={t("سبب الإقصاء", "Disqualification reason")} value={reason} onChange={e => setReason(e.target.value)} /><p className="mb-2 text-xs font-medium">{t("إقصاء فريق (فريق ناقص أو لم يحضر)", "Disqualify a team (incomplete or absent)")}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={walkoverWinner === "away" ? "destructive" : "outline"} onClick={() => setWalkoverWinner("away")}>{t("إقصاء الفريق الأول", "Disqualify home")}</Button>
        <Button size="sm" variant={walkoverWinner === "home" ? "destructive" : "outline"} onClick={() => setWalkoverWinner("home")}>{t("إقصاء الفريق الثاني", "Disqualify away")}</Button>
        {walkoverWinner && <Button size="sm" variant="destructive" disabled={walkover.isPending} onClick={() => walkover.mutate()}>{t("تأكيد الإقصاء وفوز الخصم بالانسحاب", "Confirm disqualification (opponent wins)")}</Button>}
      </div>
    </div>}
    <div className="flex flex-wrap gap-2">
      {(match.result_descriptor.can_submit || match.result_descriptor.can_correct) && <Button size="sm" disabled={!valid || submit.isPending || Boolean(match.result_payload && !reason.trim())} onClick={() => submit.mutate()}>{match.result_payload ? t("تصحيح النتيجة", "Correct result") : t("اعتماد النتيجة", "Submit result")}</Button>}
      {match.result_descriptor.can_rollback && <><Input className="max-w-xs" placeholder={t("سبب التراجع", "Rollback reason")} value={rollbackReason} onChange={(event) => setRollbackReason(event.target.value)} /><Button size="sm" variant="destructive" disabled={!rollbackReason.trim() || rollback.isPending} onClick={() => rollback.mutate()}>{t("تراجع", "Rollback")}</Button></>}
    </div>
  </section>;
}

export function MatchLineupEditor({ match, workspace }: { match: AdminMatch; workspace: AdminMatchWorkspace }) {
  const { t, lang } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const teamIds = [match.participant_a_id, match.participant_b_id].filter(Boolean) as string[];
  const [teamId, setTeamId] = useState(teamIds[0] ?? "");
  const players = workspace.participants.filter((participant) => participant.team_id === teamId && (participant.team_role === "starter" || participant.team_role === "substitute"));
  const [selectedByTeam, setSelectedByTeam] = useState<Record<string, string[]>>({});
  const selected = selectedByTeam[teamId] ?? [];
  const requiredPlayers = workspace.tournament.team_size;
  const lineup = match.lineups.find((item) => item.team_id === teamId);
  const mutation = useMatchMutation(match.tournament_id, () => commands.publishMatchLineup({
    matchId: match.id, teamId, expectedVersion: typeof lineup?.version === "number" ? lineup.version : 0,
    entries: selected.map((participantId) => ({ participant_id: participantId, role: "starter", position: null, shirt_number: null })),
  }), t("تم نشر التشكيلة", "Lineup published"));
  return <section className="space-y-3" aria-label="Match lineup">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="h-4 w-4" />{t("التشكيلة", "Lineup")}</h4>
    <select aria-label={t("فريق التشكيلة", "Lineup team")} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={teamId} onChange={(event) => setTeamId(event.target.value)}><option value="">{t("اختر الفريق", "Select team")}</option>{teamIds.map((id) => <option key={id} value={id}>{workspace.teams.find((team) => team.id === id)?.name ?? id}</option>)}</select>
    <p className="text-xs text-muted-foreground">{t(`المحددون ${selected.length}/${requiredPlayers ?? "—"} لاعبين`, `Selected ${selected.length}/${requiredPlayers ?? "—"} players`)}</p>
    <div className="grid gap-2 sm:grid-cols-2">{players.map((player) => <label key={player.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={selected.includes(player.id)} onChange={() => setSelectedByTeam((current) => { const teamSelection = current[teamId] ?? []; return { ...current, [teamId]: teamSelection.includes(player.id) ? teamSelection.filter((id) => id !== player.id) : [...teamSelection, player.id] }; })} />{bilingual(player.full_name_ar, player.full_name_en, lang, t("غير مسمّى", "Unnamed"))}</label>)}</div>
    <Button size="sm" disabled={!match.operations.can_publish_lineup || !teamId || requiredPlayers == null || selected.length !== requiredPlayers || mutation.isPending} onClick={() => mutation.mutate()}>{t("نشر التشكيلة", "Publish lineup")}</Button>
    {!match.operations.can_publish_lineup && <p className="text-xs text-muted-foreground">{t("التشكيلة مقفلة حسب حالة المباراة", "Lineup is locked for this match status")}</p>}
  </section>;
}

export function MatchEventEditor({ match, workspace }: { match: AdminMatch; workspace: AdminMatchWorkspace }) {
  const { t, lang } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const [eventType, setEventType] = useState("goal");
  const [minute, setMinute] = useState("");
  const [teamId, setTeamId] = useState(match.participant_a_id ?? "");
  const [userId, setUserId] = useState("");
  const participants = teamId ? workspace.participants.filter((participant) => participant.team_id === teamId && (participant.team_role === "starter" || participant.team_role === "substitute")) : [];
  const add = useMatchMutation(match.tournament_id, () => commands.upsertMatchEvent({ matchId: match.id, expectedVersion: match.version, eventId: null, event: { event_type: eventType, minute: minute ? Number(minute) : null, team_id: teamId || null, user_id: teamId && userId ? userId : null, note: null } }), t("تمت إضافة الحدث", "Event added"));
  const remove = (eventId: string) => commands.deleteMatchEvent({ matchId: match.id, expectedVersion: match.version, eventId });
  const queryClient = useQueryClient();
  return <section className="space-y-3" aria-label="Match events">
    <h4 className="text-sm font-semibold">{t("أحداث المباراة", "Match events")}</h4>
    <div className="grid gap-2 md:grid-cols-4"><Input value={eventType} onChange={(event) => setEventType(event.target.value)} placeholder="goal / card" /><Input type="number" min="0" value={minute} onChange={(event) => setMinute(event.target.value)} placeholder={t("الدقيقة", "Minute")} /><select aria-label={t("فريق الحدث", "Event team")} className="rounded-md border bg-background px-2 text-sm" value={teamId} onChange={(event) => { setTeamId(event.target.value); setUserId(""); }}><option value="">—</option>{[match.participant_a_id, match.participant_b_id].filter(Boolean).map((id) => <option key={id!} value={id!}>{workspace.teams.find((team) => team.id === id)?.name}</option>)}</select><select aria-label={t("لاعب الحدث", "Event player")} className="rounded-md border bg-background px-2 text-sm" value={userId} onChange={(event) => setUserId(event.target.value)}><option value="">{t("بدون لاعب", "No player")}</option>{participants.map((player) => <option key={player.id} value={player.user_id}>{bilingual(player.full_name_ar, player.full_name_en, lang, t("غير مسمّى", "Unnamed"))}</option>)}</select></div>
    <Button size="sm" disabled={!match.operations.can_edit_events || !eventType.trim() || add.isPending} onClick={() => add.mutate()}>{t("إضافة حدث", "Add event")}</Button>
    {!match.operations.can_edit_events && <p className="text-xs text-muted-foreground">{t("الأحداث متاحة فقط للمباريات المجدولة أو المباشرة", "Events are available only for scheduled or live matches")}</p>}
    <div className="space-y-1">{match.events.map((event, index) => <div key={String(event.id ?? index)} className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2 text-xs"><span>{String(event.minute ?? "—")}' · {String(event.event_type ?? "event")}</span>{typeof event.id === "string" && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={async () => { try { await remove(event.id as string); await queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(match.tournament_id) }); } catch { toast.error(t("تعذر حذف الحدث", "Could not delete event")); } }}><Trash2 className="h-3.5 w-3.5" /></Button>}</div>)}</div>
  </section>;
}

export function MatchOperationsPanel({ match, workspace }: { match: AdminMatch; workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const remove = useMatchMutation(match.tournament_id, () => commands.deleteUnplayedMatch({ matchId: match.id, expectedVersion: match.version }), t("تم حذف المباراة", "Match deleted"));
  const slotLabel = (teamId: string | null, sourceMatchId: string | null) => {
    const team = workspace.teams.find((item) => item.id === teamId);
    if (team) return team.name;
    const source = sourceMatchId ? workspace.matches.find((item) => item.id === sourceMatchId) : undefined;
    if (source) return t(`الفائز من مباراة ${source.match_order} (جولة ${source.round})`, `Winner of match ${source.match_order} (round ${source.round})`);
    return t("بانتظار التأهل", "Awaiting qualifier");
  };
  const teamA = slotLabel(match.participant_a_id, match.source_a_match_id);
  const teamB = slotLabel(match.participant_b_id, match.source_b_match_id);
  return <div className="space-y-5 rounded-md border bg-card p-4">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{match.stage} · R{match.round} · #{match.match_order}</p><h3 className="mt-1 text-base font-bold">{teamA} <span className="text-muted-foreground">vs</span> {teamB}</h3><p className="mt-1 text-xs text-muted-foreground">{t(...STATUS_COPY[match.status])} · v{match.version}</p></div>{match.dependencies.can_delete && <Button size="sm" variant="ghost" className="text-destructive" disabled={remove.isPending} onClick={() => remove.mutate()}><Trash2 className="me-2 h-4 w-4" />{t("حذف", "Delete")}</Button>}</div>
    <MatchLogisticsForm match={match} />
    <MatchStatusControl match={match} />
    <MatchResultEditor match={match} />
    <MatchLineupEditor match={match} workspace={workspace} />
    <MatchEventEditor match={match} workspace={workspace} />
  </div>;
}
