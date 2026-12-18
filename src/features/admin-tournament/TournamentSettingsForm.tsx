import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Lock, Play, Save, Shuffle, Unlock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { createFixtureCommands } from "@/features/tournament/api/fixtureCommands";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { TournamentError } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";
import { bilingual } from "@/lib/format";
import { isoToLocal, localToIso } from "@/lib/appTime";

export function TournamentSettingsForm({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t, lang } = useLanguage();
  const queryClient = useQueryClient();
  const tournament = workspace.tournament;
  const [conflict, setConflict] = useState<string | null>(null);
  const [captainIds, setCaptainIds] = useState<string[]>([]);
  const [form, setForm] = useState(() => ({
    name_ar: tournament.name_ar ?? "", name_en: tournament.name_en ?? "",
    starts_on: tournament.starts_on ?? "", ends_on: tournament.ends_on ?? "",
    registration_deadline: isoToLocal(tournament.registration_deadline),
    default_venue: tournament.default_venue ?? "", default_venue_address: tournament.default_venue_address ?? "",
    max_teams: tournament.max_teams != null ? String(tournament.max_teams) : "",
    team_size: tournament.team_size != null ? String(tournament.team_size) : "",
    squad_min: tournament.squad_min != null ? String(tournament.squad_min) : "",
    squad_max: tournament.squad_max != null ? String(tournament.squad_max) : "",
  }));
  useEffect(() => {
    setForm({
      name_ar: tournament.name_ar ?? "", name_en: tournament.name_en ?? "",
      starts_on: tournament.starts_on ?? "", ends_on: tournament.ends_on ?? "",
      registration_deadline: isoToLocal(tournament.registration_deadline),
      default_venue: tournament.default_venue ?? "", default_venue_address: tournament.default_venue_address ?? "",
      max_teams: tournament.max_teams != null ? String(tournament.max_teams) : "",
      team_size: tournament.team_size != null ? String(tournament.team_size) : "",
      squad_min: tournament.squad_min != null ? String(tournament.squad_min) : "",
      squad_max: tournament.squad_max != null ? String(tournament.squad_max) : "",
    });
  }, [tournament.id]);


  const fixtureCommands = useMemo(() => createFixtureCommands(supabase), []);
  const registrationCommands = useMemo(() => createRegistrationCommands(supabase), []);
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(tournament.id) }),
    queryClient.invalidateQueries({ queryKey: ["admin-tournaments-index"] }),
  ]);
  const mutationError = (error: unknown) => {
    if (error instanceof TournamentError && error.code === "STALE_VERSION") {
      setConflict(t("تغيرت بيانات البطولة. تم تحديث العرض واحتفظنا بمدخلاتك للمراجعة.", "The tournament changed. We refreshed the server state and kept your input for review."));
      void refresh();
    } else toast.error(t("تعذر تنفيذ العملية", "Operation failed"));
  };

  const settingsMutation = useMutation({
    retry: false,
    mutationFn: () => fixtureCommands.updateTournamentSettings({
      tournamentId: tournament.id, expectedVersion: tournament.version,
      patch: {
        name_ar: form.name_ar, name_en: form.name_en, starts_on: form.starts_on || null,
        ends_on: form.ends_on || null, default_venue: form.default_venue || null,
        default_venue_address: form.default_venue_address || null,
        max_teams: form.max_teams.trim() === "" ? null : Number(form.max_teams),
        team_size: form.team_size.trim() === "" ? null : Number(form.team_size),
        squad_min: form.squad_min.trim() === "" ? null : Number(form.squad_min),
        squad_max: form.squad_max.trim() === "" ? null : Number(form.squad_max),
      },

    }),
    onSuccess: () => { setConflict(null); toast.success(t("تم حفظ الإعدادات", "Settings saved")); void refresh(); },
    onError: mutationError,
  });
  const registrationMutation = useMutation({
    retry: false,
    mutationFn: () => registrationCommands.adminSetRegistrationState({
      tournamentId: tournament.id, expectedVersion: tournament.version,
      registrationOpen: !tournament.registration_open,
      registrationDeadline: form.registration_deadline ? localToIso(form.registration_deadline) : null,
    }),
    onSuccess: () => { toast.success(t("تم تحديث التسجيل", "Registration updated")); void refresh(); },
    onError: mutationError,
  });
  const lockMutation = useMutation({
    retry: false,
    mutationFn: () => registrationCommands.adminLockRosters({ tournamentId: tournament.id, expectedVersion: tournament.version, locked: !tournament.roster_locked }),
    onSuccess: () => { toast.success(t("تم تحديث قفل القوائم", "Roster lock updated")); void refresh(); },
    onError: mutationError,
  });
  const formationPreview = useMutation({ retry: false, mutationFn: () => registrationCommands.adminPreviewFreeAgentFormation({ tournamentId: tournament.id, captainUserIds: captainIds }), onError: mutationError });
  const formationMutation = useMutation({ retry: false, mutationFn: () => registrationCommands.adminFormFreeAgentTeams({ tournamentId: tournament.id, expectedVersion: tournament.version, captainUserIds: captainIds, randomSeed: `${tournament.id}:${Date.now()}` }), onSuccess: (result) => { toast.success(t(`تم إنشاء ${result.teams_created} فرق وتوزيع ${result.players_assigned} لاعب`, `${result.teams_created} teams created and ${result.players_assigned} players assigned`)); setCaptainIds([]); void refresh(); }, onError: mutationError });
  const startMutation = useMutation({
    retry: false,
    mutationFn: () => registrationCommands.adminStartTournament({ tournamentId: tournament.id, expectedVersion: tournament.version }),
    onSuccess: () => { toast.success(t("بدأت البطولة", "Tournament started")); void refresh(); },
    onError: mutationError,
  });
  const pending = settingsMutation.isPending || registrationMutation.isPending || lockMutation.isPending || formationMutation.isPending || startMutation.isPending;
  const freeAgents = workspace.participants.filter((participant) => participant.is_free_agent && !participant.team_id);

  return (
    <section aria-labelledby="settings-title" className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("الإعدادات", "Settings")}</p>
        <h3 id="settings-title" className="text-base font-bold">{t("بيانات البطولة والتسجيل", "Tournament and registration")}</h3>
      </div>
      {conflict && <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{conflict}</div>}
      <div className="grid gap-3 md:grid-cols-2">
        <Field id="name-ar" label={t("الاسم بالعربية", "Arabic name")} value={form.name_ar} onChange={(value) => setForm((current) => ({ ...current, name_ar: value }))} />
        <Field id="name-en" label={t("الاسم بالإنجليزية", "English name")} value={form.name_en} onChange={(value) => setForm((current) => ({ ...current, name_en: value }))} />
        <Field id="starts-on" type="date" label={t("تاريخ البداية", "Start date")} value={form.starts_on} onChange={(value) => setForm((current) => ({ ...current, starts_on: value }))} />
        <Field id="ends-on" type="date" label={t("تاريخ النهاية", "End date")} value={form.ends_on} onChange={(value) => setForm((current) => ({ ...current, ends_on: value }))} />
        <Field id="registration-deadline" type="datetime-local" label={t("موعد إغلاق التسجيل — بالتوقيت المحلي", "Registration deadline — local time")} value={form.registration_deadline} onChange={(value) => setForm((current) => ({ ...current, registration_deadline: value }))} />
        <Field id="default-venue" label={t("الملعب الافتراضي", "Default venue")} value={form.default_venue} onChange={(value) => setForm((current) => ({ ...current, default_venue: value }))} />
        <div className="md:col-span-2"><Field id="default-address" label={t("عنوان الملعب", "Venue address")} value={form.default_venue_address} onChange={(value) => setForm((current) => ({ ...current, default_venue_address: value }))} /></div>
      </div>
      <div className="space-y-3 rounded-md border bg-muted/30 p-3">
        <div>
          <h4 className="text-sm font-bold">{t("سعة البطولة", "Tournament capacity")}</h4>
          <p className="text-xs text-muted-foreground">
            {t(
              `عدّل الحد الأقصى للفرق أو المشاركين وحجم كل فريق. المسجلون حالياً: ${workspace.teams.length} فريق/مشارك · ${workspace.participants.length} شخص. اترك الحقل فارغاً لإزالة الحد.`,
              `Adjust the maximum entrants and squad size. Currently registered: ${workspace.teams.length} entries · ${workspace.participants.length} people. Leave a field empty to remove the limit.`,
            )}
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="max-teams" type="number" label={tournament.registration_policy === "individual" ? t("الحد الأقصى للمشاركين", "Maximum participants") : t("الحد الأقصى للفرق", "Maximum teams")} value={form.max_teams} onChange={(value) => setForm((current) => ({ ...current, max_teams: value }))} />
          <Field id="team-size" type="number" label={t("عدد أفراد الفريق الأساسي", "Team size")} value={form.team_size} onChange={(value) => setForm((current) => ({ ...current, team_size: value }))} />
          <Field id="squad-min" type="number" label={t("الحد الأدنى لأفراد القائمة", "Minimum squad size")} value={form.squad_min} onChange={(value) => setForm((current) => ({ ...current, squad_min: value }))} />
          <Field id="squad-max" type="number" label={t("الحد الأعلى لأفراد القائمة", "Maximum squad size")} value={form.squad_max} onChange={(value) => setForm((current) => ({ ...current, squad_max: value }))} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => settingsMutation.mutate()} disabled={pending || !workspace.capabilities.can_update_settings}><Save className="h-4 w-4" />{t("حفظ", "Save")}</Button>
        <Button variant="outline" onClick={() => registrationMutation.mutate()} disabled={pending || tournament.status !== "upcoming"}><CalendarClock className="h-4 w-4" />{tournament.registration_open ? t("إغلاق التسجيل", "Close registration") : t("فتح التسجيل", "Open registration")}</Button>
        <Button variant="outline" onClick={() => lockMutation.mutate()} disabled={pending || tournament.status !== "upcoming"}>{tournament.roster_locked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}{tournament.roster_locked ? t("فتح القوائم", "Unlock rosters") : t("قفل القوائم", "Lock rosters")}</Button>
        <AlertDialog>
          <AlertDialogTrigger asChild><Button disabled={pending || !workspace.capabilities.can_start}><Play className="h-4 w-4" />{t("بدء البطولة", "Start tournament")}</Button></AlertDialogTrigger>
          <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t("بدء البطولة الآن؟", "Start the tournament now?")}</AlertDialogTitle><AlertDialogDescription>{t("سيتم إغلاق التسجيل وقفل القوائم. لا يمكن التراجع إلى حالة قادمة.", "Registration will close and rosters will lock. The tournament cannot return to upcoming.")}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{t("إلغاء", "Cancel")}</AlertDialogCancel><AlertDialogAction onClick={() => startMutation.mutate()}>{t("بدء", "Start")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
        </AlertDialog>
      </div>
      {tournament.registration_policy === "team_or_free_agent" && freeAgents.length > 0 && !tournament.registration_open && !tournament.roster_locked && <div className="space-y-3 rounded-md border bg-muted/30 p-3"><div><h4 className="text-sm font-bold">{t("تكوين الفرق من اللاعبين الأحرار", "Form teams from free players")}</h4><p className="text-xs text-muted-foreground">{t("اختر قائداً لكل فريق. يتحقق الخادم من العدد ويوزع اللاعبين بالتساوي.", "Select one captain per team. The server validates capacity and balances every player.")}</p></div><div className="grid gap-2 sm:grid-cols-2">{freeAgents.map((player) => <label key={player.id} className="flex items-center gap-2 rounded-lg border bg-background p-2 text-xs"><input type="checkbox" checked={captainIds.includes(player.user_id)} onChange={(event) => setCaptainIds((current) => event.target.checked ? [...current, player.user_id] : current.filter((id) => id !== player.user_id))} /><span>{bilingual(player.full_name_ar, player.full_name_en, lang, t("غير مسمّى", "Unnamed"))}</span></label>)}</div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={captainIds.length === 0 || formationPreview.isPending} onClick={() => formationPreview.mutate()}><Shuffle className="h-4 w-4" />{t("معاينة التوزيع", "Preview formation")}</Button><Button size="sm" disabled={!formationPreview.data?.valid || formationMutation.isPending} onClick={() => formationMutation.mutate()}>{t("تأكيد تكوين الفرق", "Confirm team formation")}</Button></div>{formationPreview.data && <div className="space-y-1 text-xs"><p className={`font-semibold ${formationPreview.data.valid ?"text-emerald-700" : "text-destructive"}`}>{formationPreview.data.valid ? t(`جاهز: ${formationPreview.data.team_count} فرق`, `Ready: ${formationPreview.data.team_count} teams`) : t(`العدد غير قابل للتوزيع. المتبقي: ${formationPreview.data.remainder}`, `Players cannot be divided exactly. Remainder: ${formationPreview.data.remainder}`)}</p><p className="font-medium">{t(`اللاعبون المؤهلون: ${formationPreview.data.eligible_players} · الفرق: ${formationPreview.data.team_count} · اللاعبون في كل فريق: ${formationPreview.data.players_per_team} · المتبقي: ${formationPreview.data.remainder}`, `Eligible players: ${formationPreview.data.eligible_players} · Teams: ${formationPreview.data.team_count} · Players per team: ${formationPreview.data.players_per_team} · Remainder: ${formationPreview.data.remainder}`)}</p><p className="text-muted-foreground">{t(`ينشئ التوزيع مجموعات من ${formationPreview.data.players_per_team} لاعبًا. ويظل كل فريق بحاجة إلى ${formationPreview.data.staff_required_per_team.coach === 1 ? "مدرب واحد" : `${formationPreview.data.staff_required_per_team.coach} مدربين`} و${formationPreview.data.staff_required_per_team.manager === 1 ? "مدير واحد" : `${formationPreview.data.staff_required_per_team.manager} مديرين`} قبل قفل القوائم وبدء البطولة.`, `Formation creates groups of ${formationPreview.data.players_per_team} players. Each team still requires ${formationPreview.data.staff_required_per_team.coach === 1 ? "one coach" : `${formationPreview.data.staff_required_per_team.coach} coaches`} and ${formationPreview.data.staff_required_per_team.manager === 1 ? "one manager" : `${formationPreview.data.staff_required_per_team.manager} managers`} before roster lock and tournament start.`)}</p></div>}</div>}
      {tournament.registration_policy === "team_or_free_agent" && <p className="text-xs text-muted-foreground">{t(`لاعبون أحرار دون فريق: ${workspace.unassigned_free_agents} · دعوات معلقة: ${workspace.pending_invites}`, `Unassigned free agents: ${workspace.unassigned_free_agents} · Pending invites: ${workspace.pending_invites}`)}</p>}
    </section>
  );
}

function Field({ id, label, value, onChange, type = "text" }: { id: string; label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}
