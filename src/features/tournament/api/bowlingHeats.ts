import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface BowlingHeatEntry {
  id: string;
  lane: number;
  team_id: string | null;
  source_heat_id: string | null;
  score: number | null;
  tiebreak_score: number | null;
}

export interface BowlingHeat {
  id: string;
  round: number;
  heat_order: number;
  stage: string;
  status: string;
  scheduled_at: string | null;
  venue: string | null;
  venue_address: string | null;
  winner_team_id: string | null;
  tiebreak_note: string | null;
  version: number;
  entries: BowlingHeatEntry[];
}

export const bowlingHeatKeys = {
  all: (tournamentId: string) => ["tournaments", tournamentId, "bowling-heats"] as const,
};

export async function fetchBowlingHeats(tournamentId: string): Promise<BowlingHeat[]> {
  const { data: heats, error } = await supabase
    .from("bowling_heats")
    .select("id,round,heat_order,stage,status,scheduled_at,venue,venue_address,winner_team_id,tiebreak_note,version")
    .eq("tournament_id", tournamentId)
    .order("round", { ascending: true })
    .order("heat_order", { ascending: true });
  if (error) throw error;
  const ids = (heats ?? []).map((heat) => heat.id);
  if (!ids.length) return [];
  const { data: entries, error: entriesError } = await supabase
    .from("bowling_heat_entries")
    .select("id,heat_id,lane,team_id,source_heat_id,score,tiebreak_score")
    .in("heat_id", ids)
    .order("lane", { ascending: true });
  if (entriesError) throw entriesError;
  return (heats ?? []).map((heat) => ({
    ...heat,
    version: Number(heat.version ?? 0),
    entries: (entries ?? []).filter((entry) => entry.heat_id === heat.id).map(({ heat_id: _ignored, ...entry }) => entry),
  }));
}

export function useBowlingHeats(tournamentId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: bowlingHeatKeys.all(tournamentId ?? "missing"),
    enabled: Boolean(tournamentId) && enabled,
    queryFn: () => fetchBowlingHeats(tournamentId!),
    staleTime: 15_000,
  });
}

/** Round names read the way a bowling committee announces them: by how many bowlers are still in. */
export function bowlingRoundLabel(heat: BowlingHeat, rounds: number, lang: "ar" | "en"): string {
  const remaining = rounds - heat.round;
  if (remaining === 0) return lang === "ar" ? "الشوط النهائي" : "Final heat";
  if (remaining === 1) return lang === "ar" ? "نصف النهائي" : "Semifinal heats";
  if (remaining === 2) return lang === "ar" ? "ربع النهائي" : "Quarterfinal heats";
  return lang === "ar" ? `الدور ${heat.round}` : `Round ${heat.round}`;
}
