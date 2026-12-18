import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TournamentParticipant, TournamentTeam } from "@/features/tournament/api/contracts";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { fetchTeamCandidates } from "@/features/tournament/api/registrationQueries";
import { countRosterRoles, footballRosterComplete } from "@/features/tournament/roster";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";

type InviteRole = "player" | "coach" | "manager";

type CaptainRosterManagerProps = {
  tournament: {
    id: string;
    sport?: { key?: string } | null;
    squad_max?: number | null;
    team_size?: number | null;
  };
  team: TournamentTeam;
  participants: TournamentParticipant[];
  onChanged: () => Promise<unknown>;
};

const PAGE_SIZE = 20;

const InvitationRosterManager = ({ tournament, team, participants, onChanged }: CaptainRosterManagerProps) => {
  const { t, lang } = useLanguage();
  const queryClient = useQueryClient();
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [role, setRole] = useState<InviteRole>("player");
  const isFootball = tournament.sport?.key === "football";
  const playerTarget = tournament.squad_max ?? tournament.team_size ?? null;
  const counts = countRosterRoles(
    participants
      .filter((participant) => participant.team_id === team.id)
      .map((participant) => ({ team_role: participant.team_role ?? null })),
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const candidateRootKey = ["tournaments", tournament.id, "team-candidates", team.id] as const;
  const candidates = useInfiniteQuery({
    queryKey: [...candidateRootKey, debouncedSearch],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchTeamCandidates(supabase, {
      teamId: team.id,
      search: debouncedSearch,
      afterUserId: pageParam,
      pageSize: PAGE_SIZE,
    }),
    getNextPageParam: (lastPage) => lastPage.length === PAGE_SIZE ? lastPage.at(-1)?.user_id ?? undefined : undefined,
  });
  const rows = candidates.data?.pages.flat() ?? [];

  const invite = useMutation({
    mutationFn: ({ userId, position }: { userId: string; position: string | null }) => commands.sendTeamInvite({
      teamId: team.id,
      expectedTeamVersion: team.version,
      inviteeUserId: userId,
      requestedRole: role === "player" ? (isFootball ? "substitute" : "starter") : role,
      requestedPosition: role === "player" && isFootball ? position : null,
      message: null,
    }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: candidateRootKey }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.invites(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.teams(tournament.id) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.participants(tournament.id) }),
        onChanged(),
      ]);
      toast.success(t("تم إرسال الدعوة", "Invitation sent"));
    },
    onError: (error: Error) => toast.error(getTournamentErrorMessage(error, lang)),
  });

  return (
    <section className="space-y-4 rounded-md border p-4" aria-labelledby="captain-roster-heading">
      <div>
        <h3 id="captain-roster-heading" className="font-bold">{t("قائمة الفريق", "Team roster")}</h3>
        <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
          <span>{isFootball
            ? t(`اللاعبون ${counts.players}/14`, `Players ${counts.players}/14`)
            : t(`اللاعبون ${counts.players}${playerTarget == null ? "" : `/${playerTarget}`}`, `Players ${counts.players}${playerTarget == null ? "" : `/${playerTarget}`}`)}</span>
          {isFootball && <span>{t(`المدرب ${counts.coaches}/1`, `Coach ${counts.coaches}/1`)}</span>}
          {isFootball && <span>{t(`المدير ${counts.managers}/1`, `Manager ${counts.managers}/1`)}</span>}
        </div>
        {isFootball && footballRosterComplete(counts) && <p className="mt-1 text-xs font-semibold text-emerald-700">{t("القائمة مكتملة", "Roster complete")}</p>}
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="relative block">
          <Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label={t("ابحث عن لاعب", "Search athletes")}
            className="ps-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("ابحث بالاسم أو البريد", "Search by name or email")}
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-bold">
          <span>{t("الدور", "Invite as")}</span>
          <select
            aria-label={t("الدور", "Invite as")}
            value={role}
            onChange={(event) => setRole(event.target.value as InviteRole)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="player">{t("لاعب", "Player")}</option>
            {isFootball && <option value="coach">{t("مدرب", "Coach")}</option>}
            {isFootball && <option value="manager">{t("مدير", "Manager")}</option>}
          </select>
        </label>
      </div>

      {candidates.isLoading ? <p className="text-sm text-muted-foreground">{t("جارٍ البحث...", "Searching...")}</p> : candidates.error ? (
        <div role="alert" className="text-sm text-destructive">
          <p>{getTournamentErrorMessage(candidates.error, lang)}</p>
          <Button className="mt-2" size="sm" variant="outline" onClick={() => candidates.refetch()}>{t("إعادة المحاولة", "Try again")}</Button>
        </div>
      ) : rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("لا يوجد لاعبون مطابقون", "No matching athletes")}</p> : (
        <div className="space-y-2">
          {rows.map((candidate) => {
            const name = bilingual(candidate.full_name_ar, candidate.full_name_en, lang, t("لاعب", "Athlete"));
            const unavailable = candidate.in_other_team || candidate.pending_invite;
            const missingFootballPosition = isFootball && role === "player" && !candidate.position;
            return (
              <article key={candidate.user_id} className="flex items-center gap-3 rounded-md border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold" dir="auto">{name}</p>
                  <p className="text-xs text-muted-foreground">
                    {candidate.in_other_team ? t("مسجلة/مسجل في فريق آخر — يلزم إلغاء تسجيله أولاً", "Already on another team — that registration must be removed first") : candidate.pending_invite ? t("دعوة معلقة", "Invitation pending") : missingFootballPosition ? t("المركز مطلوب للاعب", "A position is required for Player") : candidate.position ?? t("لا يوجد مركز", "No position")}
                  </p>
                </div>
                <Button
                  size="sm"
                  disabled={invite.isPending || unavailable || missingFootballPosition}
                  aria-label={t(`دعوة ${name}`, `Invite ${name}`)}
                  onClick={() => invite.mutate({ userId: candidate.user_id, position: candidate.position })}
                >
                  <UserPlus className="me-1 h-4 w-4" />{t("دعوة", "Invite")}
                </Button>
              </article>
            );
          })}
          {candidates.hasNextPage && <Button variant="outline" size="sm" disabled={candidates.isFetchingNextPage} onClick={() => candidates.fetchNextPage()}>{t("عرض المزيد", "Load more")}</Button>}
        </div>
      )}
    </section>
  );
};

const CaptainRosterManager = (props: CaptainRosterManagerProps) => {
  if (props.tournament.sport?.key === "football") return null;
  return <InvitationRosterManager {...props} />;
};

export default CaptainRosterManager;
export type { CaptainRosterManagerProps };
