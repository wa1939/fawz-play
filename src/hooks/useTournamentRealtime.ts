import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { realtimeInvalidations, type TournamentQueryKey } from "@/features/tournament/presentation/realtimeInvalidations";

const tables = ["tournament_matches", "match_events", "match_lineup_publications", "match_lineups", "tournament_participants", "tournament_teams", "team_invites", "tournaments", "tournament_groups", "fixture_draws", "tournament_rankings", "tournament_tiebreak_resolutions", "tournament_awards", "match_attendance", "match_attendance_counters"] as const;

/** Scoped realtime invalidation with complete React Query tuple keys. */
export function useTournamentRealtime(opts: { tournamentId?: string; matchId?: string; groupId?: string } = {}) {
  const qc = useQueryClient();
  const pending = useRef(new Map<string, TournamentQueryKey>());
  const timer = useRef<number | null>(null);
  useEffect(() => {
    const flush = () => {
      timer.current = null;
      const values = [...pending.current.values()]; pending.current.clear();
      values.forEach((queryKey) => qc.invalidateQueries({ queryKey }));
    };
    const schedule = (table: string) => {
      realtimeInvalidations(table, opts).forEach((key) => pending.current.set(JSON.stringify(key), key));
      if (timer.current == null) timer.current = window.setTimeout(flush, 500);
    };
    let channel = supabase.channel(`tournament-realtime-${opts.tournamentId ?? "all"}-${opts.matchId ?? "all"}`);
    tables.forEach((table) => {
      const matchScoped = ["match_events", "match_lineup_publications", "match_lineups", "match_attendance", "match_attendance_counters"].includes(table);
      if (matchScoped && !opts.matchId) return;
      const filter = opts.matchId && matchScoped ? `match_id=eq.${opts.matchId}`
        : opts.tournamentId && !["tournaments"].includes(table) ? `tournament_id=eq.${opts.tournamentId}`
        : opts.tournamentId && table === "tournaments" ? `id=eq.${opts.tournamentId}` : undefined;
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, () => schedule(table));
    });
    channel.subscribe();
    return () => { if (timer.current != null) window.clearTimeout(timer.current); pending.current.clear(); supabase.removeChannel(channel); };
  }, [opts.tournamentId, opts.matchId, opts.groupId, qc]);
}
