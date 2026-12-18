import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useLanguage } from "@/contexts/LanguageContext";
import type { FootballRosterCandidate } from "@/features/tournament/api/contracts";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import {
  remainingFootballSlots,
  validateFootballRosterDraft,
  type FootballPosition,
  type FootballRosterRole,
} from "@/features/tournament/footballRosterDraft";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { FOOTBALL_POSITION_CODES, POSITIONS } from "@/lib/positions";
import FootballAthletePicker from "./FootballAthletePicker";

type FootballRosterBuilderProps = {
  tournament: {
    id: string;
    sport?: { key?: string } | null;
  };
  onCreated: () => Promise<unknown>;
  onCancel: () => void;
};

type SelectedAthlete = {
  candidate: FootballRosterCandidate;
  role: "player" | "coach" | "manager";
  position: FootballPosition | null;
};

type Step = 1 | 2 | 3;

const canonicalPositions = new Set<string>(FOOTBALL_POSITION_CODES);

const FootballRosterBuilder = ({ tournament, onCreated, onCancel }: FootballRosterBuilderProps) => {
  const { t, lang, dir } = useLanguage();
  const queryClient = useQueryClient();
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const [step, setStep] = useState<Step>(1);
  const [teamName, setTeamName] = useState("");
  const [creatorRole, setCreatorRole] = useState<FootballRosterRole>("player");
  const [creatorPosition, setCreatorPosition] = useState<FootballPosition | null>(null);
  const [selections, setSelections] = useState<SelectedAthlete[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingRole, setPendingRole] = useState<FootballRosterRole | null>(null);
  const teamNameRef = useRef<HTMLInputElement>(null);
  const creatorPositionRef = useRef<HTMLSelectElement>(null);
  const playerSearchAnchorRef = useRef<HTMLDivElement>(null);
  const staffSearchAnchorRef = useRef<HTMLDivElement>(null);
  const playerPositionRefs = useRef<Record<string, HTMLSelectElement | null>>({});

  const remaining = remainingFootballSlots(creatorRole);
  const players = selections.filter((selection) => selection.role === "player");
  const coach = selections.find((selection) => selection.role === "coach");
  const manager = selections.find((selection) => selection.role === "manager");
  const playerCount = players.length + (creatorRole === "player" ? 1 : 0);
  const coachCount = (coach ? 1 : 0) + (creatorRole === "coach" ? 1 : 0);
  const managerCount = (manager ? 1 : 0) + (creatorRole === "manager" ? 1 : 0);
  const goalkeeperReady = (creatorRole === "player" && creatorPosition === "GK")
    || players.some((selection) => selection.position === "GK");
  const selectedAthleteIds = useMemo(
    () => new Set(selections.map((selection) => selection.candidate.athlete_id)),
    [selections],
  );
  const draft = {
    teamName,
    creatorRole,
    creatorPosition,
    selections: selections.map((selection) => ({
      athleteId: selection.candidate.athlete_id,
      role: selection.role,
      position: selection.position,
    })),
  };
  const complete = validateFootballRosterDraft(draft).valid;
  const forwardIcon = dir === "rtl" ? ArrowLeft : ArrowRight;
  const backIcon = dir === "rtl" ? ArrowRight : ArrowLeft;
  const ForwardIcon = forwardIcon;
  const BackIcon = backIcon;

  const resetDraft = () => {
    setStep(1);
    setTeamName("");
    setCreatorRole("player");
    setCreatorPosition(null);
    setSelections([]);
    setError(null);
  };

  const applyCreatorRole = (role: FootballRosterRole) => {
    setCreatorRole(role);
    setCreatorPosition(null);
    setSelections([]);
    setError(null);
  };

  const requestCreatorRole = (role: FootballRosterRole) => {
    if (role === creatorRole || submitting) return;
    if (selections.length > 0) {
      setPendingRole(role);
      return;
    }
    applyCreatorRole(role);
  };

  const addSelection = (
    candidate: FootballRosterCandidate,
    role: SelectedAthlete["role"],
    position: FootballPosition | null,
  ) => {
    if (submitting || selectedAthleteIds.has(candidate.athlete_id)) return;
    if (role === "player" && players.length >= remaining.players) return;
    if (role === "coach" && (remaining.coaches === 0 || coach)) return;
    if (role === "manager" && (remaining.managers === 0 || manager)) return;
    setSelections((current) => [...current, { candidate, role, position: role === "player" ? position : null }]);
    setError(null);
  };

  const removeSelection = (athleteId: string) => {
    if (submitting) return;
    setSelections((current) => current.filter(({ candidate }) => candidate.athlete_id !== athleteId));
    setError(null);
  };

  const updatePlayerPosition = (athleteId: string, value: string) => {
    setSelections((current) => current.map((selection) => selection.candidate.athlete_id === athleteId
      ? { ...selection, position: canonicalPositions.has(value) ? value as FootballPosition : null }
      : selection));
    setError(null);
  };

  const nextFromTeam = () => {
    if (!teamName.trim()) {
      setError(t("أدخل اسم الفريق للمتابعة.", "Enter a team name to continue."));
      teamNameRef.current?.focus();
      return;
    }
    if (creatorRole === "player" && !creatorPosition) {
      setError(t("اختر مركزك كلاعب للمتابعة.", "Choose your Player position to continue."));
      creatorPositionRef.current?.focus();
      return;
    }
    setError(null);
    setStep(2);
  };

  const nextFromPlayers = () => {
    if (players.length !== remaining.players) {
      setError(t(`اختر ${remaining.players} لاعباً لإكمال هذه الخطوة.`, `Select ${remaining.players} players to complete this step.`));
      playerSearchAnchorRef.current?.querySelector("input")?.focus();
      return;
    }
    const invalidPlayer = players.find((selection) => !selection.position);
    if (invalidPlayer) {
      setError(t("اختر مركزاً لكل لاعب.", "Choose a position for every player."));
      playerPositionRefs.current[invalidPlayer.candidate.athlete_id]?.focus();
      return;
    }
    if (!goalkeeperReady) {
      setError(t("يجب أن تتضمن القائمة حارس مرمى واحداً على الأقل.", "The roster needs at least one goalkeeper."));
      playerPositionRefs.current[players[0]?.candidate.athlete_id]?.focus();
      return;
    }
    setError(null);
    setStep(3);
  };

  const submit = async () => {
    if (submitting) return;
    const validation = validateFootballRosterDraft(draft);
    if (!validation.valid) {
      setError(t("أكمل كل أماكن اللاعبين والطاقم قبل التسجيل.", "Complete every player and staff place before registering."));
      staffSearchAnchorRef.current?.querySelector("input")?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await commands.registerFootballTeam({
        tournamentId: tournament.id,
        teamName: teamName.trim(),
        creatorRole,
        creatorPosition,
        selections: draft.selections,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: tournamentKeys.registration(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.teams(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.participants(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.roster(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: ["tournaments", tournament.id, "football-roster-candidates"] }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.freeAgents(tournament.id) }),
      ]);
      toast.success(t("تم تسجيل الفريق وقائمته كاملة.", "Team and complete roster registered."));
      await onCreated();
      resetDraft();
      onCancel();
    } catch (caught) {
      setStep(3);
      toast.error(getTournamentErrorMessage(caught, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const memberName = (selection: SelectedAthlete) => bilingual(
    selection.candidate.full_name_ar,
    selection.candidate.full_name_en,
    lang,
    t("لاعب", "Athlete"),
  );

  const positionLabel = (position: FootballPosition | null) => {
    const option = POSITIONS.football.find(({ code }) => code === position);
    return option ? (lang === "ar" ? option.ar : option.en) : "";
  };

  const selectedMember = (selection: SelectedAthlete, allowPosition = false) => {
    const name = memberName(selection);
    return (
      <article key={selection.candidate.athlete_id} className="flex flex-col gap-2 border-b py-3 last:border-b-0 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold" dir="auto">{name}</p>
          {!selection.candidate.activated && (
            <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground/75">
              {t("الحساب لم يُفعّل بعد", "Account not activated yet")}
            </span>
          )}
        </div>
        {allowPosition ? (
          <select
            ref={(node) => { playerPositionRefs.current[selection.candidate.athlete_id] = node; }}
            aria-label={t(`مركز ${name}`, `Position for ${name}`)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-44"
            value={selection.position ?? ""}
            disabled={submitting}
            onChange={(event) => updatePlayerPosition(selection.candidate.athlete_id, event.target.value)}
          >
            <option value="">{t("اختر المركز", "Select position")}</option>
            {POSITIONS.football.map((option) => <option key={option.code} value={option.code}>{lang === "ar" ? option.ar : option.en}</option>)}
          </select>
        ) : selection.position ? <span className="text-xs font-semibold text-foreground/75">{positionLabel(selection.position)}</span> : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={submitting}
          aria-label={t(`إزالة ${name}`, `Remove ${name}`)}
          onClick={() => removeSelection(selection.candidate.athlete_id)}
        >
          <Trash2 className="text-destructive" aria-hidden="true" />
        </Button>
      </article>
    );
  };

  const reviewGroup = (label: string, entries: Array<SelectedAthlete | "creator">) => (
    <section className="border-t pt-3">
      <h4 className="text-sm font-bold">{label} · {entries.length}</h4>
      <div className="mt-1 divide-y">
        {entries.map((entry, index) => entry === "creator" ? (
          <div key={`creator-${label}`} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="font-bold">{t("أنت", "You")}</span>
            {creatorRole === "player" && <span className="text-xs font-semibold text-foreground/75">{positionLabel(creatorPosition)}</span>}
          </div>
        ) : (
          <div key={entry.candidate.athlete_id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold" dir="auto">{memberName(entry)}</p>
              {!entry.candidate.activated && <span className="text-xs text-foreground/70">{t("الحساب لم يُفعّل بعد", "Account not activated yet")}</span>}
            </div>
            {entry.position && <span className="shrink-0 text-xs text-foreground/75">{positionLabel(entry.position)}</span>}
          </div>
        ))}
      </div>
    </section>
  );

  const stepLabels = [t("الفريق والدور", "Team and role"), t("اللاعبون", "Players"), t("الطاقم والمراجعة", "Staff and review")];
  const playerReview: Array<SelectedAthlete | "creator"> = creatorRole === "player" ? ["creator", ...players] : players;
  const coachReview: Array<SelectedAthlete | "creator"> = creatorRole === "coach" ? ["creator"] : coach ? [coach] : [];
  const managerReview: Array<SelectedAthlete | "creator"> = creatorRole === "manager" ? ["creator"] : manager ? [manager] : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ol className="flex border-b bg-muted/35 px-4 py-3" aria-label={t("خطوات تسجيل الفريق", "Team registration steps")}>
        {stepLabels.map((label, index) => {
          const number = index + 1;
          const active = step === number;
          const done = step > number;
          return (
            <li key={label} aria-label={label} aria-current={active ? "step" : undefined} className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${active ?"border-[hsl(var(--fawz-gold))] bg-[hsl(var(--fawz-gold))] text-white" : done ? "border-emerald-700 bg-emerald-700 text-white" : "border-border bg-background text-foreground/65"}`}>
                {done ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : number}
              </span>
              <span className={`${active ?"text-foreground" : "text-foreground/65"} hidden truncate sm:inline`}>{label}</span>
            </li>
          );
        })}
      </ol>

      <div className="overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <div role="status" aria-live="polite" aria-atomic="true" className="flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-[hsl(var(--fawz-midnight))] px-4 py-3 text-sm font-semibold text-ink">
            <span>{t(`اللاعبون ${playerCount}/14`, `Players ${playerCount}/14`)}</span>
            <span>{t(`المدرب ${coachCount}/1`, `Coach ${coachCount}/1`)}</span>
            <span>{t(`المدير ${managerCount}/1`, `Manager ${managerCount}/1`)}</span>
            <span className={goalkeeperReady ? "text-emerald-300" : "text-amber-300"}>
              {goalkeeperReady ? t("حارس المرمى جاهز", "Goalkeeper ready") : t("حارس المرمى مطلوب", "Goalkeeper needed")}
            </span>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm font-semibold text-destructive">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <section className="space-y-5" aria-labelledby="football-team-step">
              <div>
                <h3 id="football-team-step" className="text-lg font-bold text-balance">{t("الفريق ودورك", "Team and your role")}</h3>
                <p className="mt-1 max-w-[65ch] text-sm text-foreground/75">{t("اختر دورك أولاً. ستشغل مكاناً واحداً من القائمة الكاملة.", "Choose your role first. You will occupy one place on the complete roster.")}</p>
              </div>
              <label className="block text-sm font-bold">
                <span className="mb-2 block">{t("اسم الفريق", "Team name")}</span>
                <Input
                  ref={teamNameRef}
                  aria-label={t("اسم الفريق", "Team name")}
                  placeholder={t("مثال: نجوم ذهبية", "Example: Golden Stars")}
                  maxLength={120}
                  value={teamName}
                  disabled={submitting}
                  onChange={(event) => { setTeamName(event.target.value); setError(null); }}
                />
              </label>

              <fieldset disabled={submitting}>
                <legend className="mb-2 text-sm font-bold">{t("دورك في الفريق", "Your role")}</legend>
                <RadioGroup value={creatorRole} onValueChange={(value) => requestCreatorRole(value as FootballRosterRole)} className="grid gap-2 sm:grid-cols-3">
                  {(["player", "coach", "manager"] as const).map((role) => {
                    const labels = role === "player" ? ["لاعب", "Player"] : role === "coach" ? ["مدرب", "Coach"] : ["مدير", "Manager"];
                    const selected = creatorRole === role;
                    return (
                      <label key={role} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 transition-colors duration-200 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 ${selected ?"border-[hsl(var(--fawz-gold))] bg-primary/5" : "bg-background hover:bg-muted/50"}`}>
                        <RadioGroupItem value={role} aria-label={t(labels[0], labels[1])} />
                        <span className="text-sm font-semibold">{t(labels[0], labels[1])}</span>
                      </label>
                    );
                  })}
                </RadioGroup>
              </fieldset>

              {creatorRole === "player" && (
                <label className="block text-sm font-bold">
                  <span className="mb-2 block">{t("مركزك", "Your position")}</span>
                  <select
                    ref={creatorPositionRef}
                    aria-label={t("مركزك", "Your position")}
                    value={creatorPosition ?? ""}
                    disabled={submitting}
                    onChange={(event) => { setCreatorPosition(event.target.value ? event.target.value as FootballPosition : null); setError(null); }}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">{t("اختر المركز", "Select position")}</option>
                    {POSITIONS.football.map((option) => <option key={option.code} value={option.code}>{lang === "ar" ? option.ar : option.en}</option>)}
                  </select>
                </label>
              )}

              <p className="rounded-md bg-muted/70 p-3 text-sm font-semibold text-foreground/80">
                {t(
                  `المتبقي: ${remaining.players} لاعب · مدرب ${remaining.coaches} · مدير ${remaining.managers}`,
                  `Players remaining ${remaining.players} · Coach ${remaining.coaches} · Manager ${remaining.managers}`,
                )}
              </p>
            </section>
          )}

          {step === 2 && (
            <section className="space-y-5" aria-labelledby="football-players-step">
              <div>
                <h3 id="football-players-step" className="text-lg font-bold text-balance">{t("اختر اللاعبين", "Choose players")}</h3>
                <p className="mt-1 max-w-[65ch] text-sm text-foreground/75">{t(`أضف ${remaining.players} لاعباً وحدد مركز كل لاعب. يجب أن تتضمن القائمة حارس مرمى.`, `Add ${remaining.players} players and set every position. The roster must include a goalkeeper.`)}</p>
              </div>
              {players.length > 0 && (
                <div className="rounded-md border bg-card px-3" aria-label={t("اللاعبون المختارون", "Selected players")}>
                  {players.map((selection) => selectedMember(selection, true))}
                </div>
              )}
              {players.length < remaining.players && (
                <div ref={playerSearchAnchorRef}>
                  <FootballAthletePicker
                    tournamentId={tournament.id}
                    role="player"
                    selectedAthleteIds={selectedAthleteIds}
                    disabled={submitting}
                    onSelect={(candidate, position) => addSelection(candidate, "player", position)}
                  />
                </div>
              )}
            </section>
          )}

          {step === 3 && (
            <section className="space-y-6" aria-labelledby="football-staff-step">
              <div>
                <h3 id="football-staff-step" className="text-lg font-bold text-balance">{t("الطاقم والمراجعة", "Staff and review")}</h3>
                <p className="mt-1 max-w-[65ch] text-sm text-foreground/75">{t("أكمل أماكن الطاقم، ثم راجع القائمة قبل التسجيل الفوري.", "Complete the staff places, then review the roster before immediate registration.")}</p>
              </div>

              <div ref={staffSearchAnchorRef} className="space-y-5">
                {remaining.coaches > 0 && (
                  <section aria-labelledby="coach-place">
                    <h4 id="coach-place" className="mb-2 text-sm font-bold">{t("المدرب", "Coach")}</h4>
                    {coach ? <div className="rounded-md border bg-card px-3">{selectedMember(coach)}</div> : (
                      <FootballAthletePicker tournamentId={tournament.id} role="coach" selectedAthleteIds={selectedAthleteIds} disabled={submitting} onSelect={(candidate, position) => addSelection(candidate, "coach", position)} />
                    )}
                  </section>
                )}
                {remaining.managers > 0 && (
                  <section aria-labelledby="manager-place">
                    <h4 id="manager-place" className="mb-2 text-sm font-bold">{t("المدير", "Manager")}</h4>
                    {manager ? <div className="rounded-md border bg-card px-3">{selectedMember(manager)}</div> : (
                      <FootballAthletePicker tournamentId={tournament.id} role="manager" selectedAthleteIds={selectedAthleteIds} disabled={submitting} onSelect={(candidate, position) => addSelection(candidate, "manager", position)} />
                    )}
                  </section>
                )}
              </div>

              <section className="rounded-md bg-muted/45 p-4" aria-labelledby="roster-review">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h4 id="roster-review" className="font-bold">{t("مراجعة القائمة", "Roster review")}</h4>
                </div>
                <p className="mt-1 text-xs text-foreground/70">{t("سيُسجل اللاعبون فوراً. ستُربط الحسابات غير المفعلة تلقائياً عند التفعيل.", "Athletes are registered immediately. Accounts not yet activated link automatically after activation.")}</p>
                <div className="mt-3">
                  {reviewGroup(t("اللاعبون", "Players"), playerReview)}
                  {reviewGroup(t("المدرب", "Coach"), coachReview)}
                  {reviewGroup(t("المدير", "Manager"), managerReview)}
                </div>
              </section>
            </section>
          )}
        </div>
      </div>

      <div className="safe-bottom sticky bottom-0 z-20 mt-auto flex gap-2 border-t bg-background p-4">
        {step === 1 ? (
          <Button variant="outline" disabled={submitting} onClick={onCancel} className="flex-1">
            <X aria-hidden="true" />{t("إلغاء", "Cancel")}
          </Button>
        ) : (
          <Button variant="outline" disabled={submitting} onClick={() => { setError(null); setStep((step - 1) as Step); }} className="flex-1">
            <BackIcon aria-hidden="true" />{t("السابق", "Back")}
          </Button>
        )}
        {step < 3 ? (
          <Button disabled={submitting} onClick={step === 1 ? nextFromTeam : nextFromPlayers} className="flex-[2]">
            {t("التالي", "Next")}<ForwardIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button disabled={submitting || !complete} onClick={submit} className="flex-[2]">
            {submitting ? t("جارٍ تسجيل الفريق…", "Registering team…") : t("تسجيل الفريق", "Register team")}
          </Button>
        )}
      </div>

      <AlertDialog open={pendingRole !== null} onOpenChange={(open) => { if (!open) setPendingRole(null); }}>
        <AlertDialogContent className="max-w-md rounded-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("تغيير دورك؟", "Change your role?")}</AlertDialogTitle>
            <AlertDialogDescription className="text-foreground/75">
              {t("سيؤدي تغيير دورك إلى مسح القائمة المختارة حتى تتطابق الأعداد مع دورك الجديد.", "Changing your role clears the selected roster so the counts match your new role.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("الاحتفاظ بالقائمة", "Keep roster")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pendingRole) applyCreatorRole(pendingRole); setPendingRole(null); }}>
              {t("مسح القائمة وتغيير الدور", "Reset roster and change role")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default FootballRosterBuilder;
export type { FootballRosterBuilderProps };
