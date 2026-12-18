import { presentMatchStatus } from "./matchStatus";
import type { Lang } from "@/lib/format";

const tones = {
  live: "bg-status-live text-status-live-fg",
  final: "bg-muted text-status-final",
  scheduled: "bg-primary/10 text-primary",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  cancelled: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
};

export function MatchStatusBadge({ status, lang, scheduledAt, minute, period }: { status: unknown; lang: Lang; scheduledAt?: string | null; minute?: number | null; period?: string | null }) {
  const value = presentMatchStatus(status, lang, { scheduledAt, minute, period });
  return <span role={value.isLive ? "status" : undefined} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${tones[value.tone]}`}>
    {value.isLive && <span className="live-dot" aria-hidden="true" />}{value.label}
  </span>;
}
