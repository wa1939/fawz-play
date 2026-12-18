import { matchStatusSchema, type MatchStatus } from "../api/contracts";
import type { Lang } from "@/lib/format";

export type MatchStatusTone = "neutral" | "scheduled" | "live" | "final" | "warning" | "cancelled";

const copy: Record<MatchStatus, { ar: string; en: string; tone: MatchStatusTone }> = {
  draft: { ar: "مسودة", en: "Draft", tone: "neutral" },
  scheduled: { ar: "مجدولة", en: "Scheduled", tone: "scheduled" },
  live: { ar: "مباشر", en: "Live", tone: "live" },
  completed: { ar: "انتهت", en: "Full time", tone: "final" },
  postponed: { ar: "مؤجلة", en: "Postponed", tone: "warning" },
  cancelled: { ar: "ملغاة", en: "Cancelled", tone: "cancelled" },
};

export type MatchStatusPresentation = {
  status: MatchStatus | null;
  label: string;
  tone: MatchStatusTone;
  isLive: boolean;
  isResult: boolean;
  isUpcoming: boolean;
  valid: boolean;
};

export function presentMatchStatus(
  input: unknown,
  lang: Lang,
  options: { scheduledAt?: string | null; now?: Date; minute?: number | null; period?: string | null } = {},
): MatchStatusPresentation {
  const parsed = matchStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { status: null, label: lang === "ar" ? "الحالة غير متاحة" : "Status unavailable", tone: "neutral", isLive: false, isResult: false, isUpcoming: false, valid: false };
  }
  const status = parsed.data;
  const item = copy[status];
  const instant = options.scheduledAt ? new Date(options.scheduledAt) : null;
  const validInstant = instant != null && Number.isFinite(instant.getTime());
  const isUpcoming = status === "scheduled" && validInstant && instant!.getTime() > (options.now ?? new Date()).getTime();
  const liveDetail = [options.minute != null ? `${options.minute}'` : null, options.period].filter(Boolean).join(" • ");
  return {
    status,
    label: status === "live" && liveDetail ? liveDetail : item[lang],
    tone: item.tone,
    isLive: status === "live",
    isResult: status === "completed",
    isUpcoming,
    valid: true,
  };
}
