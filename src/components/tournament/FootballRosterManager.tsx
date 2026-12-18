import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Clock3, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import type {
  FootballRosterCandidate,
  TournamentRosterMember,
  TournamentTeam,
} from "@/features/tournament/api/contracts";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { fetchTournamentRoster } from "@/features/tournament/api/registrationQueries";
import { countFootballRoster, footballRosterVacancies } from "@/features/tournament/roster";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { positionLabel, type FootballPositionCode } from "@/lib/positions";
import FootballAthletePicker from "./FootballAthletePicker";

type FootballRosterManagerProps = {
  tournamentId: string;
  team: TournamentTeam;
  onChanged: () => Promise<unknown>;
};

type VacancyRole = "player" | "coach" | "manager";

const FootballRosterManager = ({ tournamentId, team, onChanged }: FootballRosterManagerProps) => {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const queryClient = useQueryClient();
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const [teamVersion, setTeamVersion] = useState(team.version);
  const [vacancyRole, setVacancyRole] = useState<VacancyRole | null>(null);
  const [removal, setRemoval] = useState<TournamentRosterMember | null>(null);
  const [removalSubmitting, setRemovalSubmitting] = useState(false);

  useEffect(() => setTeamVersion(team.version), [team.version]);

  const rosterQuery = useQuery({
    queryKey: tournamentKeys.roster(tournamentId),
    queryFn: () => fetchTournamentRoster(supabase, tournamentId),
    staleTime: 15_000,
  });
  const teamRoster = useMemo(
    () => (rosterQuery.data ?? []).filter((member) => member.team_id === team.id),
    [rosterQuery.data, team.id],
  );
  const groups = useMemo(() => ({
    players: teamRoster.filter(({ team_role }) => team_role === "starter" || team_role === "substitute"),
    coaches: teamRoster.filter(({ team_role }) => team_role === "coach"),
    managers: teamRoster.filter(({ team_role }) => team_role === "manager"),
  }), [teamRoster]);
  const counts = countFootballRoster(teamRoster.map((member) => ({
    team_role: member.team_role ?? null,
    position: member.position ?? null,
    activation_status: member.activation_status ?? null,
  })));
  const vacancies = footballRosterVacancies(counts);
  const canManage = Boolean(user?.id) && (
    team.owner_user_id === user?.id
    || groups.managers.some((member) => member.activation_status === "active" && member.user_id === user?.id)
  );
  const selectedAthleteIds = useMemo(() => new Set(teamRoster.map(({ athlete_id }) => athlete_id)), [teamRoster]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: tournamentKeys.roster(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.registration(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.teams(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.participants(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.readiness(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.freeAgents(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(tournamentId) }),
      queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "football-roster-candidates"] }),
    ]);
    await onChanged();
  };

  const fill = useMutation({
    mutationFn: ({ candidate, position, role }: { candidate: FootballRosterCandidate; position: FootballPositionCode | null; role: VacancyRole }) => commands.fillFootballRosterVacancy({
      teamId: team.id,
      expectedTeamVersion: teamVersion,
      athleteId: candidate.athlete_id,
      role,
      position: role === "player" ? position : null,
    }),
    onSuccess: async (result) => {
      setTeamVersion(result.team.version);
      setVacancyRole(null);
      await invalidate();
      toast.success(t("تمت إضافة عضو القائمة مباشرة.", "Roster member added immediately."));
    },
    onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)),
  });

  const remove = useMutation({
    mutationFn: (member: TournamentRosterMember) => commands.removeFootballRosterMember({
      teamId: team.id,
      expectedTeamVersion: teamVersion,
      memberKind: member.entry_kind,
      memberId: member.entry_id,
    }),
    onSuccess: async (result) => {
      setTeamVersion(result.team.version);
      setRemovalSubmitting(false);
      setRemoval(null);
      await invalidate();
      toast.success(t("تم إخلاء مكان القائمة.", "Roster place is now vacant."));
    },
    onError: (error: Error) => {
      setRemovalSubmitting(false);
      setRemoval(null);
      toast.error(getTournamentErrorMessage(error, lang));
    },
  });
  const removalBusy = removalSubmitting || remove.isPending;

  const roleLabel = (role: VacancyRole) => role === "player"
    ? t("لاعب", "Player")
    : role === "coach"
      ? t("مدرب", "Coach")
      : t("مدير", "Manager");

  const memberName = (member: TournamentRosterMember) => bilingual(
    member.full_name_ar,
    member.full_name_en,
    lang,
    t("لاعب", "Athlete"),
  );

  const memberRow = (member: TournamentRosterMember) => {
    const name = memberName(member);
    const pending = member.activation_status === "pending";
    const conflict = member.activation_status === "conflict";
    return (
      <li key={`${member.entry_kind}-${member.entry_id}`} className="flex items-start gap-3 py-3 first:pt-2 last:pb-2">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--fawz-midnight))] text-xs font-bold text-ink" aria-hidden="true">
          {name.trim().slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold" dir="auto">{name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-foreground/75">
            {member.position && <span>{positionLabel("football", member.position, lang)}</span>}
            {pending && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-semibold">
                <Clock3 className="h-3 w-3" aria-hidden="true" />{t("الحساب لم يُفعّل بعد", "Account not activated yet")}
              </span>
            )}
            {conflict && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
                <CircleAlert className="h-3 w-3" aria-hidden="true" />{t("تحتاج إلى مراجعة الإدارة", "Requires administrator review")}
              </span>
            )}
          </div>
        </div>
        {canManage && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={fill.isPending || removalBusy}
            aria-label={t(`إزالة ${name}`, `Remove ${name}`)}
            onClick={() => setRemoval(member)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </li>
    );
  };

  const section = (role: VacancyRole, rows: TournamentRosterMember[], current: number, limit: number) => {
    const vacancyCount = Math.max(limit - current, 0);
    return (
      <section className="border-t pt-3 first:border-t-0 first:pt-0" aria-labelledby={`football-roster-${role}-${team.id}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id={`football-roster-${role}-${team.id}`} className="text-sm font-bold">
            {role === "player" ? t("اللاعبون", "Players") : roleLabel(role)} · {current}/{limit}
          </h4>
          {canManage && vacancyCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={fill.isPending || removalBusy}
              aria-label={t(`ملء مكان ${roleLabel(role)}`, `Fill ${roleLabel(role)} vacancy`)}
              onClick={() => setVacancyRole(role)}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {t("ملء المكان", "Fill vacancy")}
              {vacancyCount > 1 && <span className="tabular-nums">({vacancyCount})</span>}
            </Button>
          )}
        </div>
        {rows.length > 0 ? <ul className="divide-y">{rows.map(memberRow)}</ul> : (
          <p className="py-3 text-sm text-foreground/70">
            {t("هذا المكان شاغر. أضف لاعباً لإكمال القائمة.", "This place is vacant. Add an athlete to complete the roster.")}
          </p>
        )}
      </section>
    );
  };

  if (rosterQuery.isLoading) {
    return (
      <section className="space-y-3 rounded-md border p-4" aria-label={t("جارٍ تحميل قائمة كرة القدم", "Loading Football roster")}>
        <Skeleton className="h-6 w-48 rounded-md" />
        {[0, 1, 2].map((item) => <Skeleton key={item} className="h-14 w-full rounded-md" />)}
      </section>
    );
  }

  if (rosterQuery.isError) {
    return (
      <section role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
        <p className="font-semibold">{getTournamentErrorMessage(rosterQuery.error, lang)}</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => rosterQuery.refetch()}>{t("إعادة المحاولة", "Try again")}</Button>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-md border bg-card" aria-labelledby={`football-roster-heading-${team.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 bg-[hsl(var(--fawz-midnight))] px-4 py-3 text-ink">
        <div>
          <h3 id={`football-roster-heading-${team.id}`} className="flex items-center gap-2 font-bold">
            <Users className="h-4 w-4" aria-hidden="true" />{t("قائمة الفريق", "Team roster")}
          </h3>
          <p className="mt-1 text-xs text-ink/80">
            {counts.total}/16 · {counts.inactive > 0 ? t(`${counts.inactive} بانتظار التفعيل`, `${counts.inactive} awaiting activation`) : t("كل الحسابات مفعّلة", "All accounts active")}
          </p>
        </div>
        {canManage ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-ice px-2.5 py-1 text-xs font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />{t("يمكنك إدارة القائمة", "You can manage this roster")}
          </span>
        ) : (
          <span className="rounded-full bg-ice px-2.5 py-1 text-xs font-semibold">{t("للعرض فقط", "View only")}</span>
        )}
      </header>

      {vacancyRole && canManage && (
        <div className="border-b bg-muted/35 p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold">{t(`اختر ${roleLabel(vacancyRole)}`, `Choose a ${roleLabel(vacancyRole)}`)}</h4>
              <p className="mt-1 text-xs text-foreground/75">
                {vacancyRole === "player"
                  ? t("اختر مركزاً معتمداً. ينضم اللاعب مباشرة.", "Choose a canonical position. The player joins immediately.")
                  : t("ينضم اللاعب مباشرة من دون دعوة.", "The athlete joins immediately without an invitation.")}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" disabled={fill.isPending} onClick={() => setVacancyRole(null)}>{t("إغلاق", "Close")}</Button>
          </div>
          <FootballAthletePicker
            tournamentId={tournamentId}
            role={vacancyRole}
            selectedAthleteIds={selectedAthleteIds}
            disabled={fill.isPending}
            onSelect={(candidate, position) => fill.mutate({ candidate, position, role: vacancyRole })}
          />
        </div>
      )}

      <div className="space-y-4 p-4">
        {teamRoster.length === 0 && (
          <div className="rounded-md bg-muted/70 p-4 text-sm text-foreground/80">
            <p className="font-semibold">{t("لا توجد أسماء في القائمة بعد", "No roster entries yet")}</p>
            <p className="mt-1 text-xs">{t("استخدم أماكن الشواغر لإكمال اللاعبين والطاقم.", "Use the vacancy controls to add players and staff.")}</p>
          </div>
        )}
        {section("player", groups.players, counts.players, 14)}
        {section("coach", groups.coaches, counts.coaches, 1)}
        {section("manager", groups.managers, counts.managers, 1)}
      </div>

      <AlertDialog open={Boolean(removal)} onOpenChange={(open) => { if (!open && !removalBusy) setRemoval(null); }}>
        <AlertDialogContent aria-busy={removalBusy}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("إزالة عضو القائمة؟", "Remove roster member?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {removal ? t(
                `سيصبح مكان ${roleLabel(removal.team_role === "coach" ? "coach" : removal.team_role === "manager" ? "manager" : "player")} الخاص بـ ${memberName(removal)} شاغراً.`,
                `${memberName(removal)} will be removed and the ${roleLabel(removal.team_role === "coach" ? "coach" : removal.team_role === "manager" ? "manager" : "player")} place will become vacant.`,
              ) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removalBusy}>{t("إلغاء", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={removalBusy}
              onClick={(event) => {
                event.preventDefault();
                if (removal && !removalBusy) {
                  setRemovalSubmitting(true);
                  remove.mutate(removal);
                }
              }}
            >
              {removalBusy ? t("جارٍ الإزالة…", "Removing…") : t("تأكيد الإزالة", "Confirm removal")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};

export default FootballRosterManager;
export type { FootballRosterManagerProps };
