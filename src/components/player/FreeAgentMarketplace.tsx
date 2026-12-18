import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, SearchX, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import {
  fetchFreeAgentMarketplace,
  fetchRegistrationState,
  fetchTournamentRoster,
} from "@/features/tournament/api/registrationQueries";
import { fetchTournamentTeams, type QueryClient } from "@/features/tournament/api/queries";
import { AsyncContent } from "@/features/tournament/presentation/AsyncContent";
import { countFootballRoster, footballRosterVacancies } from "@/features/tournament/roster";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { FOOTBALL_POSITION_CODES, positionLabel, POSITIONS, SKILL_LEVELS, type FootballPositionCode } from "@/lib/positions";

interface Props {
  tournamentId: string;
  sport: { id?: string; key?: string; name_ar?: string | null; name_en?: string | null } | null;
}

const canonicalPositions = new Set<string>(FOOTBALL_POSITION_CODES);

const FootballFreeAgentMarketplace: React.FC<Props> = ({ tournamentId, sport }) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [filterPos, setFilterPos] = useState("");
  const [minSkill, setMinSkill] = useState(1);
  const [positions, setPositions] = useState<Record<string, string>>({});
  const [teamVersion, setTeamVersion] = useState<number | null>(null);
  const commands = useMemo(() => createRegistrationCommands(supabase), []);

  const market = useQuery({
    queryKey: tournamentKeys.freeAgents(tournamentId),
    queryFn: () => fetchFreeAgentMarketplace(supabase, tournamentId),
  });
  const registration = useQuery({
    queryKey: tournamentKeys.registration(tournamentId),
    enabled: Boolean(user),
    queryFn: () => fetchRegistrationState(supabase, tournamentId),
  });
  const teams = useQuery({
    queryKey: tournamentKeys.teams(tournamentId),
    enabled: Boolean(user),
    queryFn: () => fetchTournamentTeams(supabase as unknown as QueryClient, tournamentId),
  });
  const roster = useQuery({
    queryKey: tournamentKeys.roster(tournamentId),
    enabled: Boolean(user),
    queryFn: () => fetchTournamentRoster(supabase, tournamentId),
  });

  const managedTeam = useMemo(
    () => (teams.data ?? []).find(({ id }) => id === registration.data?.managedTeamId),
    [registration.data?.managedTeamId, teams.data],
  );
  useEffect(() => setTeamVersion(managedTeam?.version ?? null), [managedTeam?.id, managedTeam?.version]);
  const managedRoster = useMemo(
    () => managedTeam ? (roster.data ?? []).filter(({ team_id }) => team_id === managedTeam.id) : [],
    [managedTeam, roster.data],
  );
  const playerVacancies = footballRosterVacancies(countFootballRoster(managedRoster.map((member) => ({
    team_role: member.team_role ?? null,
    position: member.position ?? null,
    activation_status: member.activation_status ?? null,
  })))).players;
  const canAdd = Boolean(
    managedTeam
    && registration.data?.allowedActions.includes("manage_roster")
    && playerVacancies > 0
    && teamVersion !== null,
  );

  const add = useMutation({
    mutationFn: ({ athleteId, position }: { athleteId: string; position: FootballPositionCode }) => commands.fillFootballRosterVacancy({
      teamId: managedTeam!.id,
      expectedTeamVersion: teamVersion!,
      athleteId,
      role: "player",
      position,
    }),
    onSuccess: async (result) => {
      setTeamVersion(result.team.version);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: tournamentKeys.freeAgents(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.roster(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.teams(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.registration(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.participants(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.readiness(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(tournamentId) }),
        queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "football-roster-candidates"] }),
      ]);
      toast({ title: t("تمت إضافة اللاعب مباشرة", "Player added immediately") });
    },
    onError: (error: Error) => toast({
      title: t("تعذرت إضافة اللاعب", "Could not add player"),
      description: getTournamentErrorMessage(error, lang),
      variant: "destructive",
    }),
  });

  const filtered = useMemo(
    () => (market.data ?? []).filter((row) => (!filterPos || row.position === filterPos) && (row.skillLevel == null || row.skillLevel >= minSkill)),
    [filterPos, market.data, minSkill],
  );
  const availablePositions = sport?.key ? POSITIONS[sport.key] || [] : [];
  const selectedPosition = (athleteId: string, savedPosition: string | null) => {
    const explicit = positions[athleteId];
    if (explicit !== undefined) return explicit;
    return savedPosition && canonicalPositions.has(savedPosition) ? savedPosition : "";
  };

  const loading = market.isLoading || registration.isLoading || teams.isLoading || roster.isLoading;
  const error = market.error || registration.error || teams.error || roster.error;

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-md border bg-card p-3" aria-label={t("تصفية اللاعبين", "Player filters")}>
        <div>
          <p className="mb-2 text-xs font-bold text-foreground/75">{t("المركز", "Position")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setFilterPos("")} className={`rounded-full px-2.5 py-1 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${!filterPos ?"bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}>{t("الكل", "All")}</button>
            {availablePositions.map((position) => (
              <button key={position.code} type="button" onClick={() => setFilterPos(position.code)} className={`rounded-full px-2.5 py-1 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${filterPos === position.code ?"bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}>
                {lang === "ar" ? position.ar : position.en}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold text-foreground/75">{t("الحد الأدنى للمستوى", "Minimum skill")}</p>
          <div className="flex gap-1.5">
            {SKILL_LEVELS.map((skill) => (
              <button key={skill.level} type="button" aria-label={t(`المستوى ${skill.level}`, `Skill level ${skill.level}`)} onClick={() => setMinSkill(skill.level)} className={`min-h-9 flex-1 rounded-md py-1 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${minSkill === skill.level ?"bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}>
                {"●".repeat(skill.level)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {managedTeam && registration.data?.allowedActions.includes("manage_roster") && (
        <p className={`rounded-md px-3 py-2 text-sm font-semibold ${playerVacancies > 0 ?"bg-primary/5 text-foreground" : "bg-muted text-foreground/75"}`}>
          {playerVacancies > 0
            ? t(`لديك ${playerVacancies} مكان لاعب شاغر في ${managedTeam.name}. الإضافة فورية.`, `${managedTeam.name} has ${playerVacancies} open player ${playerVacancies === 1 ? "place" : "places"}. Adding is immediate.`)
            : t("قائمة فريقك مكتملة حالياً.", "Your team roster is currently full.")}
        </p>
      )}

      <AsyncContent
        loading={loading}
        error={error}
        data={filtered}
        isEmpty={(rows) => rows.length === 0}
        onRetry={() => { market.refetch(); registration.refetch(); teams.refetch(); roster.refetch(); }}
        loadingView={<div className="space-y-2">{[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-md bg-muted" />)}</div>}
        emptyView={(
          <div className="rounded-md border bg-card py-10 text-center">
            <SearchX className="mx-auto h-7 w-7 text-foreground/55" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold">{(market.data || []).length ? t("لا توجد نتائج مطابقة للفلاتر", "No players match these filters") : t("لا يوجد لاعبون أحرار حالياً", "No free agents available")}</p>
            <p className="mx-auto mt-1 max-w-[55ch] px-4 text-xs text-foreground/70">{t("سيظهر هنا أي لاعب ينسحب من قائمته ويصبح متاحاً.", "Players who leave a roster and become available will appear here.")}</p>
          </div>
        )}
      >
        {(rows) => (
          <div className="space-y-2">
            {rows.map((row) => {
              const name = bilingual(row.fullNameAr, row.fullNameEn, lang, t("لاعب", "Player"));
              const position = selectedPosition(row.athleteId, row.position);
              const validPosition = canonicalPositions.has(position);
              return (
                <article key={row.participantId} className="rounded-md border bg-card p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[hsl(var(--fawz-midnight))] font-black text-ink">
                      {row.avatarUrl ? <img src={row.avatarUrl} alt="" className="h-full w-full object-cover" /> : name[0]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold" dir="auto">{name}</p>
                      <p className="text-xs text-foreground/70">
                        {row.position && sport?.key ? positionLabel(sport.key, row.position, lang) : t("المركز غير محدد", "Position not provided")}
                        {row.skillLevel == null ? ` · ${t("المستوى غير محدد", "Skill not provided")}` : ` · ${"●".repeat(row.skillLevel)}`}
                        {row.endorsementCount > 0 && <span className="ms-1 text-amber-700 dark:text-amber-300"><Award className="inline h-3 w-3" aria-hidden="true" />{row.endorsementCount}</span>}
                      </p>
                      {row.bio && <p className="mt-1 truncate text-xs text-foreground/70" dir="auto">{row.bio}</p>}
                    </div>
                  </div>
                  {canAdd && (
                    <div className="mt-3 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-end">
                      <label className="min-w-0 flex-1 text-xs font-semibold text-foreground/80">
                        <span className="mb-1 block">{t(`مركز ${name}`, `Position for ${name}`)}</span>
                        <select
                          aria-label={t(`مركز ${name}`, `Position for ${name}`)}
                          value={position}
                          disabled={add.isPending}
                          onChange={(event) => setPositions((current) => ({ ...current, [row.athleteId]: event.target.value }))}
                          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <option value="">{t("اختر المركز", "Select position")}</option>
                          {POSITIONS.football.map((option) => <option key={option.code} value={option.code}>{lang === "ar" ? option.ar : option.en}</option>)}
                        </select>
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        className="sm:min-w-32"
                        disabled={add.isPending || !validPosition}
                        aria-label={t(`إضافة ${name}`, `Add ${name}`)}
                        onClick={() => add.mutate({ athleteId: row.athleteId, position: position as FootballPositionCode })}
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />{add.isPending ? t("جارٍ الإضافة…", "Adding…") : t("إضافة مباشرة", "Add now")}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </AsyncContent>
    </div>
  );
};

const FreeAgentMarketplace: React.FC<Props> = (props) => {
  const { t } = useLanguage();
  if (props.sport?.key !== "football") {
    return <p className="rounded-md border bg-card p-4 text-sm text-foreground/70">{t("سوق اللاعبين متاح لكرة القدم فقط.", "The player market is available only for Football.")}</p>;
  }
  return <FootballFreeAgentMarketplace {...props} />;
};

export default FreeAgentMarketplace;
