import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { createFixtureCommands } from "@/features/tournament/api/fixtureCommands";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";
import { supabase } from "@/integrations/supabase/client";

function useControlMutation(workspace: AdminMatchWorkspace, fn: () => Promise<unknown>, message: string) {
  const queryClient = useQueryClient();
  return useMutation({ retry: false, mutationFn: fn, onSuccess: () => { toast.success(message); void queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(workspace.tournament.id) }); }, onError: () => toast.error("Operation failed. Refresh and review the latest state.") });
}

export function RankedEventEditor({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage(); const commands = useMemo(() => createFixtureCommands(supabase), []);
  const latestRevision = Math.max(0, ...workspace.rankings.map((row) => typeof row.revision === "number" ? row.revision : 0));
  const latest = workspace.rankings.filter((row) => row.revision === latestRevision);
  const [ranks, setRanks] = useState<Record<string, number>>(() => Object.fromEntries(workspace.teams.map((team, index) => [team.id, Number(latest.find((row) => row.team_id === team.id)?.rank ?? index + 1)])));
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(workspace.teams.map((team) => [team.id, String((latest.find((row) => row.team_id === team.id)?.metrics as Record<string, unknown> | undefined)?.score ?? "")])));
  const [reason, setReason] = useState("");
  const mutation = useControlMutation(workspace, () => commands.setRankings({ tournamentId: workspace.tournament.id, expectedVersion: workspace.tournament.version, rankings: workspace.teams.map((team) => ({ team_id: team.id, rank: ranks[team.id], metrics: { score: Number(scores[team.id] || 0) } })), reason }), t("تم حفظ نسخة جديدة من الترتيب", "New ranking revision saved"));
  if (!workspace.capabilities.ranked_event) return null;
  const uniqueRanks = new Set(Object.values(ranks)).size === workspace.teams.length;
  return <section className="space-y-3 rounded-md border bg-card p-4"><div><h3 className="font-semibold">{t("نتائج الحدث المرتب", "Ranked event results")}</h3><p className="text-xs text-muted-foreground">{t(`النسخة الحالية ${latestRevision}. كل حفظ ينشئ نسخة تدقيق جديدة.`, `Current revision ${latestRevision}. Every save creates a new audited revision.`)}</p></div><div className="space-y-2">{workspace.teams.map((team) => <div key={team.id} className="grid grid-cols-[1fr_90px_120px] items-center gap-2 text-sm"><span className="truncate">{team.name}</span><Input aria-label={`${team.name} rank`} type="number" min="1" value={ranks[team.id]} onChange={(event) => setRanks((current) => ({ ...current, [team.id]: Number(event.target.value) }))} /><Input aria-label={`${team.name} score`} type="number" value={scores[team.id]} onChange={(event) => setScores((current) => ({ ...current, [team.id]: event.target.value }))} placeholder={t("النقاط", "Score")} /></div>)}</div><Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("سبب اعتماد الترتيب", "Ranking revision reason")} /><Button size="sm" disabled={!workspace.teams.length || !uniqueRanks || !reason.trim() || mutation.isPending} onClick={() => mutation.mutate()}><Save className="me-2 h-4 w-4" />{t("حفظ ترتيب جديد", "Save ranking revision")}</Button></section>;
}

export function TiebreakResolution({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage(); const commands = useMemo(() => createFixtureCommands(supabase), []);
  const tied = workspace.standings.filter((row) => row.tie_status === "requires_lot");
  const [order, setOrder] = useState<string[]>(() => tied.map((row) => row.team_id)); const [reason, setReason] = useState("");
  const revision = tied[0]?.standings_revision; const groupId = tied[0]?.group_id ?? null;
  const mutation = useControlMutation(workspace, () => commands.resolveTiebreak({ tournamentId: workspace.tournament.id, expectedVersion: workspace.tournament.version, groupId, stage: groupId ? "group" : "league", standingsRevision: revision!, orderedTeamIds: order, reason }), t("تم اعتماد كسر التعادل", "Tiebreak resolved"));
  if (tied.length < 2) return null;
  return <section className="space-y-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-4"><h3 className="font-semibold">{t("كسر التعادل المطلوب", "Required tiebreak")}</h3><p className="text-xs text-muted-foreground">{t("رتب الفرق حسب نتيجة القرعة أو القرار الموثق.", "Order teams using the documented draw or decision.")}</p><div className="space-y-2">{order.map((teamId, index) => <div key={teamId} className="flex items-center gap-2"><span className="w-6 text-sm font-bold">{index + 1}</span><span className="flex-1 text-sm">{workspace.teams.find((team) => team.id === teamId)?.name}</span><Button size="sm" variant="outline" disabled={index === 0} onClick={() => setOrder((current) => { const next = [...current]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })}>↑</Button><Button size="sm" variant="outline" disabled={index === order.length - 1} onClick={() => setOrder((current) => { const next = [...current]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; return next; })}>↓</Button></div>)}</div><Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("سبب كسر التعادل", "Tiebreak reason")} /><Button size="sm" disabled={!reason.trim() || mutation.isPending} onClick={() => mutation.mutate()}>{t("اعتماد الترتيب", "Confirm order")}</Button></section>;
}
