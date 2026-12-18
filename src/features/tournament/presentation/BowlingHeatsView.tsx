import { useMemo } from "react";
import { APP_TIMEZONE } from '@/config/app';
import { Trophy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Skeleton } from "@/components/Skeleton";
import { bowlingRoundLabel, useBowlingHeats, type BowlingHeat } from "@/features/tournament/api/bowlingHeats";

/** Public, read-only view of a bowling ladder: four bowlers per lane game, only the top score moves on. */
export function BowlingHeatsView({ tournamentId, teamNames }: { tournamentId: string; teamNames: Map<string, string> }) {
  const { t, lang } = useLanguage();
  const query = useBowlingHeats(tournamentId);
  const heats = query.data ?? [];
  const rounds = useMemo(() => heats.reduce((max, heat) => Math.max(max, heat.round), 0), [heats]);
  const grouped = useMemo(() => {
    const map = new Map<number, BowlingHeat[]>();
    heats.forEach((heat) => map.set(heat.round, [...(map.get(heat.round) ?? []), heat]));
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [heats]);

  if (query.isPending) return <div className="space-y-2">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-24 w-full rounded-md" />)}</div>;
  if (!heats.length) return null;

  const formatTime = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE }).format(new Date(value))
      : t("بدون موعد", "No time set");

  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-card p-3 text-xs text-muted-foreground">
        {t("أربع لاعبات في كل شوط على المسار، وتتأهل صاحبة أعلى نتيجة فقط إلى الدور التالي.", "Four bowlers per heat on the lane; only the highest score advances to the next round.")}
      </p>
      {grouped.map(([round, list]) => (
        <section key={round} className="space-y-2">
          <h3 className="text-sm font-bold">
            {bowlingRoundLabel(list[0], rounds, lang)}
            <span className="ms-2 text-xs font-normal text-muted-foreground">{list.length} {t("شوط", "heats")}</span>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {list.map((heat) => (
              <article key={heat.id} className="rounded-md border bg-card p-3">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-bold text-foreground">{t(`شوط ${heat.heat_order}`, `Heat ${heat.heat_order}`)}</span>
                  <span className="truncate">{formatTime(heat.scheduled_at)}{heat.venue ? ` · ${heat.venue}` : ""}</span>
                </div>
                <ul className="mt-2 space-y-1">
                  {heat.entries.map((entry) => {
                    const isWinner = heat.winner_team_id && entry.team_id === heat.winner_team_id;
                    return (
                      <li key={entry.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm ${isWinner ?"bg-primary/10 font-bold" : ""}`}>
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="text-[10px] text-muted-foreground">{entry.lane}</span>
                          <span className="truncate" dir="auto">
                            {entry.team_id ? teamNames.get(entry.team_id) ?? t("مشاركة", "Bowler") : t("بانتظار المتأهلة", "Awaiting qualifier")}
                          </span>
                          {isWinner && <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                        </span>
                        <span className="tabular-nums text-xs">{entry.score ?? "–"}{entry.tiebreak_score != null ? ` (+${entry.tiebreak_score})` : ""}</span>
                      </li>
                    );
                  })}
                </ul>
                {heat.tiebreak_note && <p className="mt-2 text-[11px] text-muted-foreground">{t("شوط فاصل:", "Tiebreak:")} {heat.tiebreak_note}</p>}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
