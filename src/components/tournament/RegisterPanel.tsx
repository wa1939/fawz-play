import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, LogOut, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { fetchRegistrationState } from "@/features/tournament/api/registrationQueries";
import { fetchTeamInvites, fetchTournamentParticipants, fetchTournamentTeams, type QueryClient } from "@/features/tournament/api/queries";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { getTournamentErrorMessage, getTournamentErrorMessageByCode } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { AsyncContent } from "@/features/tournament/presentation/AsyncContent";
import { RegistrationSummary } from "@/features/tournament/presentation/RegistrationSummary";
import CaptainRosterManager from "./CaptainRosterManager";
import FootballRosterManager from "./FootballRosterManager";
import TeamBuilderSheet from "./TeamBuilderSheet";

const RegisterPanel: React.FC<{ tournament: any }> = ({ tournament }) => {
  const { t, lang } = useLanguage(); const { user } = useAuth(); const qc = useQueryClient();
  const [builderOpen, setBuilderOpen] = useState(false);
  const [successorId, setSuccessorId] = useState("");
  const [confirmingTransfer, setConfirmingTransfer] = useState(false);
  const isFootball = tournament.sport?.key === "football";
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const state = useQuery({ queryKey: tournamentKeys.registration(tournament.id), enabled: !!user, queryFn: () => fetchRegistrationState(supabase, tournament.id) });
  const invites = useQuery({ queryKey: [...tournamentKeys.invites(tournament.id), user?.id ?? "anon"], enabled: !!user && !isFootball, queryFn: () => fetchTeamInvites(supabase as unknown as QueryClient, tournament.id, user?.id) });
  const canTransfer = state.data?.allowedActions.includes("transfer_captain") ?? false;
  const canManageRoster = state.data?.allowedActions.includes("manage_roster") ?? false;
  const needsTeamData = canTransfer || canManageRoster;
  const needsParticipantData = canTransfer || (canManageRoster && !isFootball);
  const membershipTeamId = state.data?.teamId ?? null;
  const managedTeamId = state.data?.managedTeamId ?? (!isFootball ? membershipTeamId : null);
  const teams = useQuery({ queryKey: tournamentKeys.teams(tournament.id), enabled: needsTeamData, queryFn: () => fetchTournamentTeams(supabase as unknown as QueryClient, tournament.id) });
  const participants = useQuery({ queryKey: tournamentKeys.participants(tournament.id), enabled: needsParticipantData, queryFn: () => fetchTournamentParticipants(supabase as unknown as QueryClient, tournament.id) });
  const actorTeam = useMemo(() => (teams.data || []).find((row) => row.id === managedTeamId), [managedTeamId, teams.data]);
  const membershipTeam = useMemo(() => (teams.data || []).find((row) => row.id === membershipTeamId), [membershipTeamId, teams.data]);
  const transferTeam = isFootball ? actorTeam : membershipTeam;
  const transferTeamId = isFootball ? managedTeamId : membershipTeamId;
  const successorIds = useMemo(() => (participants.data || []).filter((row) => (
    row.team_id === transferTeamId
    && row.user_id !== user?.id
    && (row.team_role === "starter" || row.team_role === "substitute")
  )).map((row) => row.user_id), [participants.data, transferTeamId, user?.id]);
  const successorProfiles = useQuery({
    queryKey: ["tournaments", tournament.id, "transfer-successors", successorIds.join(",")],
    enabled: canTransfer && successorIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("profiles_public").select("id,full_name_ar,full_name_en").in("id", successorIds);
      if (error) throw error;
      return (data || []) as Array<{ id: string; full_name_ar: string | null; full_name_en: string | null }>;
    },
  });
  const eligibleSuccessorIds = useMemo(() => {
    const availableProfiles = new Set((successorProfiles.data || []).map(({ id }) => id));
    return successorIds.filter((id) => availableProfiles.has(id));
  }, [successorIds, successorProfiles.data]);
  const invalidate = () => Promise.all([
    tournamentKeys.registration(tournament.id),
    tournamentKeys.participants(tournament.id),
    tournamentKeys.teams(tournament.id),
    tournamentKeys.roster(tournament.id),
    tournamentKeys.readiness(tournament.id),
    tournamentKeys.freeAgents(tournament.id),
    tournamentKeys.invites(tournament.id),
    tournamentKeys.adminWorkspace(tournament.id),
    ["tournaments", tournament.id, "football-roster-candidates"] as const,
  ].map((queryKey) => qc.invalidateQueries({ queryKey })));
  const register = useMutation({ mutationFn: (mode: "free_agent" | "individual") => commands.registerForTournament({ tournamentId: tournament.id, mode }), onSuccess: async () => { await invalidate(); toast.success(t("أنت مسجّل الآن", "You’re registered")); }, onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)) });
  const unregister = useMutation({ mutationFn: () => commands.unregisterFromTournament({ tournamentId: tournament.id }), onSuccess: async () => { await invalidate(); toast.success(t("أُلغي تسجيلك", "Registration cancelled")); }, onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)) });
  const leaveTeam = useMutation({ mutationFn: () => commands.leaveTournamentTeam({ tournamentId: tournament.id }), onSuccess: async () => { await invalidate(); toast.success(t("غادرت الفريق", "You left the team")); }, onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)) });
  const transferCaptain = useMutation({
    mutationFn: () => {
      if (!transferTeam || !successorId) throw new Error("FAWZ_VALIDATION_FAILED");
      return commands.captainTransferTeam({ teamId: transferTeam.id, newCaptainUserId: successorId, expectedTeamVersion: transferTeam.version });
    },
    onSuccess: async () => { setSuccessorId(""); setConfirmingTransfer(false); await invalidate(); toast.success(t("تم نقل قيادة الفريق", "Captaincy transferred")); },
    onError: (error: Error) => { setConfirmingTransfer(false); toast.error(getTournamentErrorMessage(error, lang)); },
  });
  const respondToInvite = useMutation({ mutationFn: ({ inviteId, accept }: { inviteId: string; accept: boolean }) => accept ? commands.acceptTeamInvite({ inviteId }) : commands.declineTeamInvite({ inviteId, reason: "player_declined" }), onSuccess: async () => { await invalidate(); toast.success(t("تم تحديث الدعوة", "Invitation updated")); }, onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)) });
  if (!user) return null;
  return <AsyncContent loading={state.isLoading || (!isFootball && invites.isLoading)} error={state.error || (!isFootball ? invites.error : null)} data={state.data} onRetry={() => { state.refetch(); if (!isFootball) invites.refetch(); }}>
    {(registration) => {
      const actions = new Set(registration.allowedActions);
      const pendingInvites = (invites.data || []).filter((invite) => invite.status === "pending");
      const hasJoinAction = actions.has("create_team") || actions.has("join_free_agent") || actions.has("register_individual");
      const rosterDependenciesLoading = needsTeamData && (teams.isLoading || (needsParticipantData && participants.isLoading));
      const rosterDependenciesError = teams.error || (needsParticipantData ? participants.error : null);
      const managedTeamUnavailable = !rosterDependenciesLoading && !rosterDependenciesError && (
        (canManageRoster && !actorTeam) || (canTransfer && !transferTeam)
      );
      const rosterDependenciesReady = !rosterDependenciesLoading && !rosterDependenciesError && !managedTeamUnavailable;
      const retryRosterDependencies = () => {
        if (needsTeamData) teams.refetch();
        if (needsParticipantData) participants.refetch();
      };
      return <div className="space-y-3">
        <RegistrationSummary state={registration} invites={isFootball ? [] : invites.data || []} lang={lang} />
        {rosterDependenciesLoading && (
          <section aria-busy="true" aria-live="polite" className="rounded-md border bg-muted/35 p-4">
            <p className="text-sm font-bold">{t("جارٍ تحميل أدوات القائمة", "Loading roster controls")}</p>
            <div className="mt-3 h-16 animate-pulse rounded-md bg-muted" aria-hidden="true" />
          </section>
        )}
        {!rosterDependenciesLoading && (rosterDependenciesError || managedTeamUnavailable) && (
          <section role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4">
            <p className="text-sm font-bold">{t("تعذر تحميل أدوات القائمة", "Could not load roster controls")}</p>
            <p className="mt-1 text-xs text-foreground/70">{t("لم نتمكن من العثور على فريقك أو تحميل بياناته. حاول مرة أخرى.", "We could not find or load your team. Try again.")}</p>
            <Button type="button" size="sm" variant="outline" className="mt-3" onClick={retryRosterDependencies}>{t("إعادة المحاولة", "Try again")}</Button>
          </section>
        )}
        {actions.has("manage_roster") && rosterDependenciesReady && actorTeam && (isFootball
          ? <FootballRosterManager tournamentId={tournament.id} team={actorTeam} onChanged={invalidate} />
          : <CaptainRosterManager tournament={tournament} team={actorTeam} participants={participants.data || []} onChanged={invalidate} />)}
        {((!registration.registered && hasJoinAction) || (registration.registered && actions.has("create_team"))) && <div className="rounded-md border border-primary/30 bg-primary/5 p-4"><p className="mb-3 text-sm font-bold">{registration.registered ? t("كوّن فريقك", "Build your team") : t("سجّل للمشاركة", "Join the tournament")}</p><div className="grid gap-2 sm:grid-cols-2">
          {actions.has("create_team") && <Button onClick={() => setBuilderOpen(true)}><Users className="me-1.5 h-4 w-4" />{t("أنشئ فريقاً", "Create a team")}</Button>}
          {actions.has("join_free_agent") && <Button variant="outline" disabled={register.isPending} onClick={() => register.mutate("free_agent")}><UserPlus className="me-1.5 h-4 w-4" />{t("انضم كلاعب حر", "Join as free player")}</Button>}
          {actions.has("register_individual") && <Button disabled={register.isPending} onClick={() => register.mutate("individual")}><UserPlus className="me-1.5 h-4 w-4" />{t("سجّل كلاعب", "Register as player")}</Button>}
        </div></div>}
        {!isFootball && pendingInvites.length > 0 && (actions.has("accept_team_invite") || actions.has("decline_team_invite")) && <div className="space-y-2 rounded-md border p-4"><p className="text-sm font-bold">{t("دعوات الفرق", "Team invitations")}</p>{pendingInvites.map((invite) => <div key={invite.id} className="flex flex-wrap gap-2">
          {actions.has("accept_team_invite") && <Button size="sm" disabled={respondToInvite.isPending} onClick={() => respondToInvite.mutate({ inviteId: invite.id, accept: true })}>{t("قبول", "Accept")}</Button>}
          {actions.has("decline_team_invite") && <Button size="sm" variant="outline" disabled={respondToInvite.isPending} onClick={() => respondToInvite.mutate({ inviteId: invite.id, accept: false })}>{t("رفض", "Decline")}</Button>}
        </div>)}</div>}
        {registration.registered && actions.has("withdraw") && <Button variant="ghost" size="sm" disabled={unregister.isPending} onClick={() => unregister.mutate()}>{t("إلغاء التسجيل", "Cancel registration")}</Button>}
        {registration.registered && actions.has("leave_team") && <Button variant="ghost" size="sm" disabled={leaveTeam.isPending} onClick={() => leaveTeam.mutate()}><LogOut className="me-1.5 h-4 w-4" />{t("مغادرة الفريق", "Leave team")}</Button>}
        {actions.has("transfer_captain") && rosterDependenciesReady && <div className="space-y-3 rounded-md border border-amber-300/60 bg-amber-50/60 p-4 dark:bg-amber-950/20">
          <div><p className="flex items-center gap-2 text-sm font-bold"><Crown className="h-4 w-4 text-amber-600" />{t("نقل قيادة الفريق", "Transfer team captaincy")}</p><p className="mt-1 text-xs text-muted-foreground">{t("اختر عضواً من فريقك. بعد التأكيد يصبح هو القائد ويمكنك مغادرة الفريق.", "Choose a current teammate. After confirmation they become captain and you may leave the team.")}</p></div>
          {eligibleSuccessorIds.length === 0 ? (
            <p className="rounded-md bg-background/70 p-3 text-xs text-muted-foreground">{t("لا يوجد عضو مؤهل لنقل القيادة إليه بعد.", "No eligible teammate is available for captain transfer yet.")}</p>
          ) : <>
            <select aria-label={t("القائد الجديد", "New captain")} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={successorId} onChange={(event) => { setSuccessorId(event.target.value); setConfirmingTransfer(false); }}>
              <option value="">{t("اختر عضواً", "Select a teammate")}</option>
              {eligibleSuccessorIds.map((id) => { const profile = (successorProfiles.data || []).find((row) => row.id === id); const name = lang === "ar" ? profile?.full_name_ar || profile?.full_name_en : profile?.full_name_en || profile?.full_name_ar; return <option key={id} value={id}>{name || t("عضو الفريق", "Team member")}</option>; })}
            </select>
            {!confirmingTransfer ? <Button size="sm" variant="outline" disabled={!successorId} onClick={() => setConfirmingTransfer(true)}>{t("مراجعة النقل", "Review transfer")}</Button> : <div className="flex flex-wrap items-center gap-2"><p className="w-full text-xs font-semibold text-amber-900 dark:text-amber-100">{t("هذا الإجراء ينقل صلاحيات القائد فوراً.", "This immediately transfers captain permissions.")}</p><Button size="sm" disabled={transferCaptain.isPending} onClick={() => transferCaptain.mutate()}>{t("تأكيد نقل القيادة", "Confirm captain transfer")}</Button><Button size="sm" variant="ghost" onClick={() => setConfirmingTransfer(false)}>{t("إلغاء", "Cancel")}</Button></div>}
          </>}
        </div>}
        {!registration.registered && !hasJoinAction && registration.primaryBlockingCode && <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">{getTournamentErrorMessageByCode(registration.primaryBlockingCode, lang)}</p>}
        {actions.has("create_team") && <TeamBuilderSheet open={builderOpen} onOpenChange={setBuilderOpen} tournament={tournament} onCreated={invalidate} />}
      </div>;
    }}
  </AsyncContent>;
};
export default RegisterPanel;
