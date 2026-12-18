import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dices, Plus, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { createFixtureCommands } from "@/features/tournament/api/fixtureCommands";
import { createTournamentCommands } from "@/features/tournament/api/commands";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { AdminMatchWorkspace, TournamentStage } from "@/features/tournament/api/contracts";
import { localToIso } from "@/lib/appTime";

function useWorkspaceMutation(tournamentId: string, fn: () => Promise<unknown>, success: string) {
  const queryClient = useQueryClient();
  const { lang } = useLanguage();
  return useMutation({ retry: false, mutationFn: fn, onSuccess: () => { toast.success(success); void Promise.all([queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(tournamentId) }), queryClient.invalidateQueries({ queryKey: ["admin-tournaments-index"] })]); }, onError: (error) => toast.error(getTournamentErrorMessage(error, lang)) });
}

export function TeamPotAssignmentPanel({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createFixtureCommands(supabase), []);
  const [pots, setPots] = useState<Record<string, number>>(() => Object.fromEntries(workspace.teams.map((team) => [team.id, team.pot ?? 1])));
  const mutation = useWorkspaceMutation(workspace.tournament.id, () => commands.setTeamPots({ tournamentId: workspace.tournament.id, expectedVersion: workspace.tournament.version, assignments: workspace.teams.map((team) => ({ team_id: team.id, pot: pots[team.id] })) }), t("تم حفظ الأوعية", "Pots saved"));
  if (!workspace.capabilities.pots) return null;
  return <section className="space-y-3 rounded-md border p-4"><h3 className="font-semibold">{t("توزيع الأوعية", "Pot assignment")}</h3><div className="grid gap-2 sm:grid-cols-2">{workspace.teams.map((team) => <label key={team.id} className="flex items-center gap-2 text-sm"><span className="flex-1 truncate">{team.name}</span><Input className="w-20" type="number" min="1" max="18" value={pots[team.id]} onChange={(event) => setPots((current) => ({ ...current, [team.id]: Number(event.target.value) }))} /></label>)}</div><Button size="sm" disabled={mutation.isPending || !workspace.teams.length} onClick={() => mutation.mutate()}><Save className="me-2 h-4 w-4" />{t("حفظ الأوعية", "Save pots")}</Button></section>;
}

export function GroupAssignmentPanel({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createFixtureCommands(supabase), []);
  const [groupCount, setGroupCount] = useState(Math.max(2, workspace.groups.length || 2));
  const [assignments, setAssignments] = useState<Record<string, number>>(() => Object.fromEntries(workspace.teams.map((team, index) => [team.id, workspace.groups.findIndex(group => group.team_ids.includes(team.id)) >= 0 ? workspace.groups.findIndex(group => group.team_ids.includes(team.id)) : index % groupCount])));
  const groups = Array.from({ length: groupCount }, (_, index) => ({ name: workspace.groups[index]?.name ?? `Group ${String.fromCharCode(65 + index)}`, team_ids: workspace.teams.filter((team) => assignments[team.id] === index).map((team) => team.id) }));
  const mutation = useWorkspaceMutation(workspace.tournament.id, () => commands.setGroups({ tournamentId: workspace.tournament.id, expectedVersion: workspace.tournament.version, groups }), t("تم حفظ المجموعات", "Groups saved"));
  if (!workspace.capabilities.groups) return null;
  return <section className="space-y-3 rounded-md border p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold">{t("توزيع المجموعات", "Group assignment")}</h3><Input className="w-24" type="number" min="2" max="64" value={groupCount} onChange={(event) => setGroupCount(Number(event.target.value))} aria-label="Group count" /></div><div className="grid gap-2 sm:grid-cols-2">{workspace.teams.map((team) => <label key={team.id} className="flex items-center gap-2 text-sm"><span className="flex-1 truncate">{team.name}</span><select className="rounded-md border bg-background px-2 py-1" value={assignments[team.id]} onChange={(event) => setAssignments((current) => ({ ...current, [team.id]: Number(event.target.value) }))}>{groups.map((group, index) => <option key={group.name} value={index}>{group.name}</option>)}</select></label>)}</div><Button size="sm" disabled={mutation.isPending || groups.some((group) => !group.team_ids.length) || workspace.teams.some(team => assignments[team.id] >= groupCount)} onClick={() => mutation.mutate()}><Save className="me-2 h-4 w-4" />{t("حفظ المجموعات", "Save groups")}</Button></section>;
}

export function ManualMatchDialog({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const [teamA, setTeamA] = useState(""); const [teamB, setTeamB] = useState("");
  const [stage, setStage] = useState("manual"); const [round, setRound] = useState(1);
  const mutation = useWorkspaceMutation(workspace.tournament.id, () => commands.createMatch({ tournamentId: workspace.tournament.id, expectedTournamentVersion: workspace.tournament.version, groupId: null, stage, round, matchOrder: workspace.matches.length + 1, participantAId: teamA || null, participantBId: teamB || null }), t("تم إنشاء المباراة", "Match created"));
  if (!workspace.capabilities.manual_fixtures) return null;
  return <section className="space-y-3 rounded-md border p-4"><h3 className="font-semibold">{t("إضافة مباراة يدوياً", "Add manual match")}</h3><div className="grid gap-2 md:grid-cols-4"><select className="rounded-md border bg-background px-2 py-2 text-sm" value={teamA} onChange={(event) => setTeamA(event.target.value)}><option value="">{t("الفريق الأول", "Home team")}</option>{workspace.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select><select className="rounded-md border bg-background px-2 py-2 text-sm" value={teamB} onChange={(event) => setTeamB(event.target.value)}><option value="">{t("الفريق الثاني", "Away team")}</option>{workspace.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select><Input value={stage} onChange={(event) => setStage(event.target.value)} placeholder="Stage" /><Input type="number" min="1" value={round} onChange={(event) => setRound(Number(event.target.value))} /></div><Button size="sm" disabled={!teamA || !teamB || teamA === teamB || mutation.isPending} onClick={() => mutation.mutate()}><Plus className="me-2 h-4 w-4" />{t("إضافة المباراة", "Add match")}</Button></section>;
}

export function BatchSchedulePanel({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createTournamentCommands(supabase), []);
  const [start, setStart] = useState(""); const [minutesBetween, setMinutesBetween] = useState(90);
  const [venue, setVenue] = useState(workspace.tournament.default_venue ?? ""); const [address, setAddress] = useState(workspace.tournament.default_venue_address ?? "");
  const schedulable = workspace.matches.filter((match) => match.status === "draft" || match.status === "scheduled" || match.status === "postponed");
  const mutation = useWorkspaceMutation(workspace.tournament.id, () => {
    const first = new Date(localToIso(start));
    return commands.batchUpdateMatchLogistics({ tournamentId: workspace.tournament.id, updates: schedulable.map((match, index) => ({ match_id: match.id, expected_version: match.version, scheduled_at: new Date(first.getTime() + index * minutesBetween * 60_000).toISOString(), venue: venue.trim() || null, venue_address: address.trim() || null, venue_lat: null, venue_lng: null, notes: match.notes })) });
  }, t("تمت جدولة المباريات دفعة واحدة", "Matches scheduled atomically"));
  if (!schedulable.length) return null;
  return <section className="space-y-3 rounded-md border p-4"><h3 className="font-semibold">{t("جدولة جماعية", "Batch scheduling")}</h3><p className="text-xs text-muted-foreground">{t("يطبق الخادم كل المواعيد أو لا يطبق أياً منها عند وجود تعارض.", "The server applies every schedule update, or none if a conflict exists.")}</p><div className="grid gap-2 md:grid-cols-4"><Input type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} /><Input type="number" min="15" value={minutesBetween} onChange={(event) => setMinutesBetween(Number(event.target.value))} placeholder={t("دقائق بين المباريات", "Minutes apart")} /><Input value={venue} onChange={(event) => setVenue(event.target.value)} placeholder={t("الملعب", "Venue")} /><Input value={address} onChange={(event) => setAddress(event.target.value)} placeholder={t("العنوان", "Address")} /></div><Button size="sm" disabled={!start || !venue.trim() || minutesBetween < 15 || mutation.isPending} onClick={() => mutation.mutate()}>{t(`جدولة ${schedulable.length} مباراة`, `Schedule ${schedulable.length} matches`)}</Button></section>;
}

function DrawPreview({ workspace, draw }: { workspace: AdminMatchWorkspace; draw: AdminMatchWorkspace["fixture_draws"][number] }) {
  const { t } = useLanguage();
  const names = useMemo(() => new Map(workspace.teams.map((team) => [team.id, team.name])), [workspace.teams]);
  const rounds = draw.fixture_manifest.rounds;
  const isKnockout = useMemo(() => rounds.some((round) => round.matches.some((match) => match.source_a_key || match.source_b_key)), [rounds]);
  const roundLabel = useMemo(() => {
    const labels = new Map<number, string>();
    rounds.forEach((round, index) => {
      if (!isKnockout) {
        labels.set(round.round, `${t("الجولة", "Round")} ${round.round}`);
        return;
      }
      const fromEnd = rounds.length - 1 - index;
      const named = fromEnd === 0
        ? t("النهائي", "Final")
        : fromEnd === 1
          ? t("نصف النهائي", "Semifinal")
          : fromEnd === 2
            ? t("ربع النهائي", "Quarterfinal")
            : t(`دور الـ${round.matches.length * 2}`, `Round of ${round.matches.length * 2}`);
      labels.set(round.round, index === 0 && rounds.length > 4 && fromEnd > 3 ? t("الدور التمهيدي", "Preliminary round") : named);
    });
    return labels;
  }, [rounds, isKnockout, t]);
  const keyLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const round of rounds) {
      for (const match of round.matches) labels.set(match.fixture_key, `${roundLabel.get(round.round) ?? round.round} · ${match.order}`);
    }
    return labels;
  }, [rounds, roundLabel]);
  const summary = useMemo(() => {
    const first = rounds[0]?.matches ?? [];
    const firstRoundEntrants = first.reduce((count, match) => count + (match.home_team_id ? 1 : 0) + (match.away_team_id ? 1 : 0), 0);
    let byes = 0;
    rounds.slice(1).forEach((round) => {
      round.matches.forEach((match) => {
        if (match.home_team_id) byes += 1;
        if (match.away_team_id) byes += 1;
      });
    });
    return { firstRoundEntrants, byes, total: firstRoundEntrants + byes };
  }, [rounds]);
  const side = (teamId?: string | null, sourceKey?: string | null) => {
    if (teamId) return names.get(teamId) ?? t("فريق", "Team");
    if (sourceKey) return `${t("الفائز من", "Winner of")} ${keyLabels.get(sourceKey) ?? sourceKey}`;
    return t("مقعد فارغ (تأهل مباشر)", "Bye");
  };
  return <div className="space-y-3">
    {isKnockout && summary.total > 0 && <p className="text-xs text-muted-foreground">
      {t(`${summary.total} مشارك · ${summary.firstRoundEntrants} يلعبون الدور الأول · ${summary.byes} متأهل مباشرة (باي) لأن العدد ليس 2 أو 4 أو 8 أو 16`, `${summary.total} entrants · ${summary.firstRoundEntrants} play the first round · ${summary.byes} get a bye because the count is not a power of two`)}
    </p>}
    {rounds.map((round, index) => <div key={round.round} className="rounded-lg border bg-muted/30 p-3">
      <p className="mb-2 text-xs font-semibold">{roundLabel.get(round.round)} · {round.matches.length} {t("مباراة", "matches")}</p>
      <ol className="space-y-1 text-sm">
        {round.matches.map((match) => {
          const directEntry = index > 0 && (match.home_team_id || match.away_team_id);
          return <li key={match.fixture_key} className="flex items-center gap-2">
            <span className="w-24 shrink-0 truncate text-xs text-muted-foreground">{keyLabels.get(match.fixture_key)}</span>
            <span className="flex-1 truncate">{side(match.home_team_id, match.source_a_key)}{index > 0 && match.home_team_id ? <span className="ms-1 text-[10px] text-muted-foreground">({t("باي", "bye")})</span> : null}</span>
            <span className="text-xs text-muted-foreground">{t("ضد", "vs")}</span>
            <span className="flex-1 truncate text-end">{index > 0 && match.away_team_id ? <span className="me-1 text-[10px] text-muted-foreground">({t("باي", "bye")})</span> : null}{side(match.away_team_id, match.source_b_key)}</span>
            {directEntry ? null : null}
          </li>;
        })}
      </ol>
    </div>)}
  </div>;
}


export function FixtureControls({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const commands = useMemo(() => createFixtureCommands(supabase), []);
  const isKnockout = workspace.tournament.rules_code === "generic_knockout";
  const isGroupSport = workspace.tournament.rules_code === "padel_groups_knockout" || workspace.tournament.rules_code === "volleyball_groups_knockout";
  const canAutoDraw = workspace.capabilities.automatic_draw || isKnockout;
  const defaultStage: TournamentStage = isKnockout ? "play_in" : workspace.tournament.rules_code === "football_balanced_league_playoffs" ? "league" : "group";
  const [stage, setStage] = useState<TournamentStage>(defaultStage);
  const [seed, setSeed] = useState(() => `draw-${new Date().toISOString().slice(0, 10)}`);
  const [showPreview, setShowPreview] = useState(true);
  const preview = useWorkspaceMutation(workspace.tournament.id, () => commands.previewFixtures({ tournamentId: workspace.tournament.id, stage, randomSeed: seed, idempotencyKey: crypto.randomUUID(), manualManifest: null }), t("تم إنشاء معاينة القرعة", "Fixture preview created"));
  const latestDraft = [...workspace.fixture_draws].sort((a, b) => b.revision - a.revision).find((draw) => draw.status === "draft");
  const publish = useWorkspaceMutation(workspace.tournament.id, async () => {
    if (!latestDraft) throw new Error("No draft");
    const count = await commands.publishFixtureDraw({ fixtureDrawId: latestDraft.id, expectedTournamentVersion: workspace.tournament.version });
    if (!count) throw new Error("Stale preview");
  }, t("تم نشر الجدول", "Fixtures published"));

  return <div className="space-y-4">
    <TeamPotAssignmentPanel workspace={workspace} />
    <GroupAssignmentPanel workspace={workspace} />
    {canAutoDraw && <section className="space-y-3 rounded-md border p-4"><h3 className="font-semibold">{t("إنشاء ونشر الجدول تلقائياً", "Generate & publish fixtures")}</h3><p className="text-xs text-muted-foreground">{t("الخطوة 1: معاينة القرعة (لا تظهر للمشاركين). الخطوة 2: نشر المعاينة لتصبح مباريات رسمية.", "Step 1: preview the draw (hidden from players). Step 2: publish it to create the official matches.")}</p>{isGroupSport && <p className="text-xs text-muted-foreground">{t("أدوار الإقصاء تُسحب من ترتيب المجموعات، فتصبح متاحة بعد اكتمال نتائج كل مباريات المجموعات.", "The knockout draw is seeded from the group tables, so it becomes available once every group match has a result.")}</p>}<div className="grid gap-2 md:grid-cols-[180px_1fr]">{!isKnockout && (isGroupSport
      ? <select className="rounded-md border bg-background px-2 py-2 text-sm" value={stage} onChange={(event) => setStage(event.target.value as TournamentStage)}><option value="group">{t("دور المجموعات", "Group stage")}</option><option value="quarterfinal">{t("أدوار الإقصاء (بعد المجموعات)", "Knockout (after groups)")}</option></select>
      : <select className="rounded-md border bg-background px-2 py-2 text-sm" value={stage} onChange={(event) => setStage(event.target.value as TournamentStage)}><option value="league">League</option><option value="group">Group</option><option value="play_in">Play-in</option><option value="round_of_16">Round of 16</option><option value="quarterfinal">Quarterfinal</option><option value="semifinal">Semifinal</option><option value="final">Final</option></select>)}<Input value={seed} onChange={(event) => setSeed(event.target.value)} placeholder={t("رمز القرعة العشوائي", "Random seed")} /></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!seed.trim() || preview.isPending} onClick={() => { if (!latestDraft || window.confirm(t("إنشاء معاينة جديدة؟ مواعيد المعاينة السابقة لن تنتقل تلقائياً.", "Create a new preview? Existing draft schedules will not transfer automatically."))) preview.mutate(); }}><Dices className="me-2 h-4 w-4" />{t("معاينة القرعة", "Preview draw")}</Button><Button size="sm" disabled={!latestDraft || publish.isPending} onClick={() => { if (window.confirm(t("نشر المعاينة ومواعيدها المحفوظة؟ ستظهر للمشاركين. راجع المواعيد الناقصة في تبويب المباريات أولاً.", "Publish this preview and its saved schedule to participants? Review incomplete schedules in Matches first."))) publish.mutate(); }}><Send className="me-2 h-4 w-4" />{t("نشر آخر معاينة", "Publish latest preview")}</Button></div>{latestDraft && <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><p className="text-xs text-muted-foreground">{t("معاينة جاهزة", "Draft ready")} #{latestDraft.revision} · {latestDraft.fixture_manifest.rounds.reduce((count, roundItem) => count + roundItem.matches.length, 0)} {t("مباراة", "matches")}</p><Button size="sm" variant="ghost" onClick={() => setShowPreview((current) => !current)}>{showPreview ? t("إخفاء المعاينة", "Hide preview") : t("استعراض المعاينة", "View preview")}</Button></div>{showPreview && <DrawPreview workspace={workspace} draw={latestDraft} />}</div>}</section>}

    <ManualMatchDialog workspace={workspace} />
    <BatchSchedulePanel workspace={workspace} />
  </div>;
}
