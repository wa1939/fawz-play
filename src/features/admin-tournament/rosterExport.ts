import type { SupabaseClient } from "@supabase/supabase-js";
import type { SheetSpec } from "./scheduleExport";

export type RosterTournament = {
  id: string;
  name_ar: string | null;
  name_en: string | null;
  status: string;
  gender_division: string;
  season_year: number;
  squad_min: number | null;
  squad_max: number | null;
  team_size: number | null;
  sport: { name_ar: string; name_en: string } | null;
};

export type RosterTeam = {
  id: string;
  tournament_id: string;
  name: string;
  captain_user_id: string | null;
  owner_user_id: string | null;
  club_code: string | null;
  entry_kind: string;
  is_locked: boolean;
};

export type RosterParticipant = {
  tournament_id: string;
  user_id: string;
  team_id: string | null;
  team_role: string | null;
  position: string | null;
  is_free_agent: boolean;
  registered_at: string;
};

export type RosterProfile = {
  id: string;
  full_name_ar: string | null;
  full_name_en: string | null;
  email: string;
  phone: string | null;
  athlete_number: string | null;
  gender: string | null;
};

export type RosterExportData = {
  tournaments: RosterTournament[];
  teams: RosterTeam[];
  participants: RosterParticipant[];
  profiles: RosterProfile[];
  clubs: { code: string; name_ar: string; name_en: string }[];
};

const ROLE_LABELS: Record<string, string> = {
  captain: "قائد الفريق Captain",
  player: "لاعب Player",
  starter: "أساسي Starter",
  bench: "احتياطي Bench",
  substitute: "احتياطي Substitute",
  reserve: "احتياطي Reserve",
  coach: "مدرب Coach",
};

function title(tournament: RosterTournament): string {
  return tournament.name_ar || tournament.name_en || tournament.sport?.name_ar || "بطولة";
}

/** Build the team and player sheets for the admin roster export. Pure so it can be unit tested. */
export function buildRosterSheets(data: RosterExportData): SheetSpec[] {
  const tournamentById = new Map(data.tournaments.map((row) => [row.id, row]));
  const profileById = new Map(data.profiles.map((row) => [row.id, row]));
  const clubByCode = new Map(data.clubs.map((row) => [row.code, row]));
  const personName = (id: string | null) => {
    if (!id) return "—";
    const profile = profileById.get(id);
    return profile?.full_name_ar || profile?.full_name_en || profile?.email || "—";
  };
  const personEmail = (id: string | null) => (id ? profileById.get(id)?.email ?? "—" : "—");
  const required = (tournament: RosterTournament | undefined) => tournament?.squad_min ?? tournament?.team_size ?? 0;

  const playersSheet: SheetSpec = {
    name: "اللاعبون Players",
    headers: [
      "البطولة Tournament", "الرياضة Sport", "الفئة Division", "الفريق Team", "الدور Role", "المركز Position",
      "الاسم بالعربي Name (AR)", "Name (EN)", "البريد Email", "الجوال Phone", "رقم اللاعب Athlete no.",
      "النادي Club", "لاعب حر Free agent", "تاريخ التسجيل Registered",
    ],
    rows: [...data.participants]
      .map((participant) => {
        const tournament = tournamentById.get(participant.tournament_id);
        const team = participant.team_id ? data.teams.find((row) => row.id === participant.team_id) ?? null : null;
        const profile = profileById.get(participant.user_id);
        const isCaptain = team?.captain_user_id === participant.user_id;
        const club = team?.club_code ? clubByCode.get(team.club_code) : undefined;
        return {
          sort: `${tournament ? title(tournament) : "~"}|${team?.name ?? "~"}|${profile?.full_name_ar ?? profile?.email ?? ""}`,
          row: [
            tournament ? title(tournament) : "—",
            tournament?.sport ? `${tournament.sport.name_ar} / ${tournament.sport.name_en}` : "—",
            tournament?.gender_division === "female" ? "سيدات Women" : "رجال Men",
            team?.name ?? "—",
            isCaptain ? ROLE_LABELS.captain : ROLE_LABELS[participant.team_role ?? "player"] ?? participant.team_role ?? "—",
            participant.position ?? "—",
            profile?.full_name_ar ?? "—",
            profile?.full_name_en ?? "—",
            profile?.email ?? "—",
            profile?.phone ?? "—",
            profile?.athlete_number ?? "—",
            club ? `${club.name_ar} / ${club.name_en}` : team?.club_code ?? "—",
            participant.is_free_agent ? "نعم Yes" : "لا No",
            participant.registered_at.slice(0, 10),
          ] as (string | number)[],
        };
      })
      .sort((a, b) => a.sort.localeCompare(b.sort, "ar"))
      .map((entry) => entry.row),
  };

  const teamsSheet: SheetSpec = {
    name: "الفرق Teams",
    headers: [
      "البطولة Tournament", "الرياضة Sport", "الفئة Division", "الفريق Team", "القائد Captain", "بريد القائد Captain email",
      "مالك التسجيل Registered by", "النادي Club", "عدد اللاعبين Players", "المطلوب Required", "ناقص Missing",
      "مقفل Locked", "نوع التسجيل Entry", "أعضاء الفريق Members",
    ],
    rows: [...data.teams]
      .map((team) => {
        const tournament = tournamentById.get(team.tournament_id);
        const members = data.participants.filter((participant) => participant.team_id === team.id);
        const need = required(tournament);
        const club = team.club_code ? clubByCode.get(team.club_code) : undefined;
        return {
          sort: `${tournament ? title(tournament) : "~"}|${team.name}`,
          row: [
            tournament ? title(tournament) : "—",
            tournament?.sport ? `${tournament.sport.name_ar} / ${tournament.sport.name_en}` : "—",
            tournament?.gender_division === "female" ? "سيدات Women" : "رجال Men",
            team.name,
            personName(team.captain_user_id),
            personEmail(team.captain_user_id),
            personName(team.owner_user_id),
            club ? `${club.name_ar} / ${club.name_en}` : team.club_code ?? "—",
            members.length,
            need || "—",
            need > members.length ? need - members.length : 0,
            team.is_locked ? "نعم Yes" : "لا No",
            team.entry_kind,
            members.map((member) => personName(member.user_id)).join(" | ") || "—",
          ] as (string | number)[],
        };
      })
      .sort((a, b) => a.sort.localeCompare(b.sort, "ar"))
      .map((entry) => entry.row),
  };

  return [teamsSheet, playersSheet];
}

/** Read every tournament team, registered player and their contact details. */
export async function fetchRosterExportData(client: SupabaseClient): Promise<RosterExportData> {
  const [tournaments, teams, participants, profiles, clubs] = await Promise.all([
    client.from("tournaments").select("id,name_ar,name_en,status,gender_division,season_year,squad_min,squad_max,team_size,sport:sports(name_ar,name_en)"),
    client.from("tournament_teams").select("id,tournament_id,name,captain_user_id,owner_user_id,club_code,entry_kind,is_locked").limit(2000),
    client.from("tournament_participants").select("tournament_id,user_id,team_id,team_role,position,is_free_agent,registered_at").limit(5000),
    client.from("profiles").select("id,full_name_ar,full_name_en,email,phone,athlete_number,gender").limit(5000),
    client.from("clubs").select("code,name_ar,name_en"),
  ]);
  const failure = [tournaments, teams, participants, profiles, clubs].find((result) => result.error);
  if (failure?.error) throw failure.error;
  return {
    tournaments: (tournaments.data ?? []) as unknown as RosterTournament[],
    teams: (teams.data ?? []) as unknown as RosterTeam[],
    participants: (participants.data ?? []) as unknown as RosterParticipant[],
    profiles: (profiles.data ?? []) as unknown as RosterProfile[],
    clubs: (clubs.data ?? []) as unknown as RosterExportData["clubs"],
  };
}
