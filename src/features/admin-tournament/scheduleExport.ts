import type { SupabaseClient } from "@supabase/supabase-js";
import { formatAppDateTime, isoToLocal } from "@/lib/appTime";

export type ExportTournament = {
  id: string;
  name_ar: string | null;
  name_en: string | null;
  status: string;
  gender_division: string;
  season_year: number;
  starts_on: string | null;
  ends_on: string | null;
  default_venue: string | null;
  sport: { name_ar: string; name_en: string } | null;
};

export type ExportTeam = { id: string; tournament_id: string; name: string; club_code: string | null };

export type ExportMatch = {
  id: string;
  tournament_id: string;
  stage: string;
  round: number;
  match_order: number;
  status: string;
  participant_a_id: string | null;
  participant_b_id: string | null;
  scheduled_at: string | null;
  venue: string | null;
  venue_address: string | null;
  score_a: string | null;
  score_b: string | null;
  home_sets: number | null;
  away_sets: number | null;
  winner_id: string | null;
  notes: string | null;
};

export type ExportHeat = {
  id: string;
  tournament_id: string;
  round: number;
  heat_order: number;
  stage: string;
  status: string;
  scheduled_at: string | null;
  venue: string | null;
  venue_address: string | null;
  winner_team_id: string | null;
};

export type ExportHeatEntry = { heat_id: string; lane: number; team_id: string | null; score: number | null };

export type ScheduleExportData = {
  tournaments: ExportTournament[];
  teams: ExportTeam[];
  matches: ExportMatch[];
  heats: ExportHeat[];
  heatEntries: ExportHeatEntry[];
};

export type SheetSpec = { name: string; headers: string[]; rows: (string | number)[][] };

const STATUS_LABELS: Record<string, string> = {
  draft: "مسودة Draft",
  scheduled: "مجدولة Scheduled",
  live: "جارية Live",
  completed: "منتهية Completed",
  cancelled: "ملغاة Cancelled",
  postponed: "مؤجلة Postponed",
  walkover: "فوز بالانسحاب Walkover",
  pending: "بانتظار Pending",
  upcoming: "قادمة Upcoming",
  in_progress: "جارية In progress",
};

const STAGE_LABELS: Record<string, string> = {
  league: "دوري League",
  group: "مجموعات Group",
  knockout: "إقصائي Knockout",
  playoff: "أدوار حاسمة Playoff",
  play_in: "ملحق Play-in",
  final: "نهائي Final",
  qualifier: "تصفيات Qualifier",
  heat: "شوط Heat",
};

const label = (map: Record<string, string>, value: string) => map[value] ?? value;

function tournamentTitle(tournament: ExportTournament): string {
  const name = tournament.name_ar || tournament.name_en || tournament.sport?.name_ar || "بطولة";
  return name;
}

/** Build the sheet definitions for the admin schedule export. Pure so it can be unit tested. */
export function buildScheduleSheets(data: ScheduleExportData): SheetSpec[] {
  const tournamentById = new Map(data.tournaments.map((row) => [row.id, row]));
  const teamById = new Map(data.teams.map((row) => [row.id, row]));
  const teamName = (id: string | null) => (id ? teamById.get(id)?.name ?? "—" : "—");
  const teamCount = (tournamentId: string) => data.teams.filter((team) => team.tournament_id === tournamentId).length;
  const sortKey = (match: { scheduled_at: string | null; round: number; match_order: number }) =>
    `${match.scheduled_at ?? "9999"}-${match.round.toString().padStart(3, "0")}-${match.match_order.toString().padStart(3, "0")}`;

  const tournamentsSheet: SheetSpec = {
    name: "البطولات Tournaments",
    headers: [
      "البطولة Tournament", "الرياضة Sport", "الفئة Division", "الحالة Status", "الموسم Season",
      "من Starts", "إلى Ends", "الموقع الافتراضي Default venue", "عدد الفرق Teams", "عدد المباريات Matches",
    ],
    rows: data.tournaments.map((tournament) => [
      tournamentTitle(tournament),
      tournament.sport ? `${tournament.sport.name_ar} / ${tournament.sport.name_en}` : "—",
      tournament.gender_division === "female" ? "سيدات Women" : "رجال Men",
      label(STATUS_LABELS, tournament.status),
      tournament.season_year,
      tournament.starts_on ?? "—",
      tournament.ends_on ?? "—",
      tournament.default_venue ?? "—",
      teamCount(tournament.id),
      data.matches.filter((match) => match.tournament_id === tournament.id).length,
    ]),
  };

  const matchesSheet: SheetSpec = {
    name: "المباريات Matches",
    headers: [
      "البطولة Tournament", "الرياضة Sport", "الفئة Division", "المرحلة Stage", "الجولة Round", "الترتيب #",
      "الفريق الأول Team A", "الفريق الثاني Team B", "التاريخ Date", "الوقت Time", "التوقيت الكامل (الرياض)",
      "الملعب Venue", "العنوان Address", "الحالة Status", "النتيجة Score", "الأشواط Sets", "الفائز Winner", "ملاحظات Notes",
    ],
    rows: [...data.matches]
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
      .map((match) => {
        const tournament = tournamentById.get(match.tournament_id);
        const local = isoToLocal(match.scheduled_at);
        return [
          tournament ? tournamentTitle(tournament) : "—",
          tournament?.sport ? `${tournament.sport.name_ar} / ${tournament.sport.name_en}` : "—",
          tournament?.gender_division === "female" ? "سيدات Women" : "رجال Men",
          label(STAGE_LABELS, match.stage),
          match.round,
          match.match_order,
          teamName(match.participant_a_id),
          teamName(match.participant_b_id),
          local ? local.slice(0, 10) : "—",
          local ? local.slice(11, 16) : "—",
          match.scheduled_at ? formatAppDateTime(match.scheduled_at) : "—",
          match.venue ?? "—",
          match.venue_address ?? "—",
          label(STATUS_LABELS, match.status),
          match.score_a !== null && match.score_b !== null ? `${match.score_a} - ${match.score_b}` : "—",
          match.home_sets !== null && match.away_sets !== null ? `${match.home_sets} - ${match.away_sets}` : "—",
          teamName(match.winner_id),
          match.notes ?? "",
        ];
      }),
  };

  const heatsSheet: SheetSpec = {
    name: "أشواط البولينج Bowling",
    headers: [
      "البطولة Tournament", "الجولة Round", "الشوط Heat", "المرحلة Stage", "التاريخ Date", "الوقت Time",
      "الصالة Venue", "العنوان Address", "الحالة Status", "المشاركات Lanes", "النتائج Scores", "الفائزة Winner",
    ],
    rows: [...data.heats]
      .sort((a, b) => sortKey({ scheduled_at: a.scheduled_at, round: a.round, match_order: a.heat_order })
        .localeCompare(sortKey({ scheduled_at: b.scheduled_at, round: b.round, match_order: b.heat_order })))
      .map((heat) => {
        const tournament = tournamentById.get(heat.tournament_id);
        const entries = data.heatEntries.filter((entry) => entry.heat_id === heat.id).sort((a, b) => a.lane - b.lane);
        const local = isoToLocal(heat.scheduled_at);
        return [
          tournament ? tournamentTitle(tournament) : "—",
          heat.round,
          heat.heat_order,
          label(STAGE_LABELS, heat.stage),
          local ? local.slice(0, 10) : "—",
          local ? local.slice(11, 16) : "—",
          heat.venue ?? "—",
          heat.venue_address ?? "—",
          label(STATUS_LABELS, heat.status),
          entries.map((entry) => `${entry.lane}: ${teamName(entry.team_id)}`).join(" | ") || "—",
          entries.map((entry) => `${entry.lane}: ${entry.score ?? "—"}`).join(" | ") || "—",
          teamName(heat.winner_team_id),
        ];
      }),
  };

  return heatsSheet.rows.length ? [tournamentsSheet, matchesSheet, heatsSheet] : [tournamentsSheet, matchesSheet];
}

/** Read every tournament, team, match and bowling heat the admin can see. */
export async function fetchScheduleExportData(client: SupabaseClient): Promise<ScheduleExportData> {
  const [tournaments, teams, matches, heats, heatEntries] = await Promise.all([
    client.from("tournaments").select("id,name_ar,name_en,status,gender_division,season_year,starts_on,ends_on,default_venue,sport:sports(name_ar,name_en)").order("season_year", { ascending: true }),
    client.from("tournament_teams").select("id,tournament_id,name,club_code"),
    client.from("tournament_matches").select("id,tournament_id,stage,round,match_order,status,participant_a_id,participant_b_id,scheduled_at,venue,venue_address,score_a,score_b,home_sets,away_sets,winner_id,notes").limit(5000),
    client.from("bowling_heats").select("id,tournament_id,round,heat_order,stage,status,scheduled_at,venue,venue_address,winner_team_id").limit(2000),
    client.from("bowling_heat_entries").select("heat_id,lane,team_id,score").limit(8000),
  ]);
  const failure = [tournaments, teams, matches, heats, heatEntries].find((result) => result.error);
  if (failure?.error) throw failure.error;
  return {
    tournaments: (tournaments.data ?? []) as unknown as ExportTournament[],
    teams: (teams.data ?? []) as unknown as ExportTeam[],
    matches: (matches.data ?? []) as unknown as ExportMatch[],
    heats: (heats.data ?? []) as unknown as ExportHeat[],
    heatEntries: (heatEntries.data ?? []) as unknown as ExportHeatEntry[],
  };
}

/** Render the sheets into a real .xlsx file and hand it to the browser as a download. */
export async function downloadScheduleWorkbook(sheets: SheetSpec[], fileName: string): Promise<void> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Fawz";
  workbook.created = new Date();
  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1, rightToLeft: true }] });
    worksheet.addRow(sheet.headers);
    for (const row of sheet.rows) worksheet.addRow(row);
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B2A4E" } };
    worksheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };
    worksheet.columns.forEach((column, index) => {
      const widest = Math.max(sheet.headers[index]?.length ?? 8, ...sheet.rows.map((row) => String(row[index] ?? "").length));
      column.width = Math.min(46, Math.max(12, widest + 2));
    });
    worksheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.headers.length } };
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
