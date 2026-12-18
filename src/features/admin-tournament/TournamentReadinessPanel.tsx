import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ReadinessItem } from "@/features/tournament/api/contracts";

const COPY: Record<string, [string, string]> = {
  REGISTRATION_STILL_OPEN: ["أغلق التسجيل قبل بدء البطولة", "Close registration before starting"],
  ROSTERS_NOT_LOCKED: ["اعتمد وأقفل قوائم الفرق", "Approve and lock team rosters"],
  NO_ENTRANTS: ["لا توجد فرق أو مشاركون", "No teams or entrants"],
  INVALID_ROSTER: ["قائمة فريق غير مكتملة أو غير صالحة", "A team roster is incomplete or invalid"],
  FOOTBALL_DRAW_NOT_READY: ["قرعة كرة القدم أو الأوعية غير مكتملة", "Football draw or pots are incomplete"],
  FIXTURES_NOT_PUBLISHED: ["لم يتم نشر جدول المباريات", "Fixtures have not been published"],
  FIXTURE_LOGISTICS_MISSING: ["مباراة تحتاج موعداً وملعباً", "A match needs a time and venue"],
  TIEBREAK_UNRESOLVED: ["يوجد تعادل يحتاج قراراً موثقاً", "A standings tie needs a documented decision"],
  RULES_NOT_CONFIGURED: ["قواعد البطولة غير مكتملة", "Tournament rules are not configured"],
  INACTIVE_ROSTER_MEMBERS: ["أعضاء في القائمة لم ينشّطوا حساباتهم", "Roster members have not activated their accounts"],
  FOOTBALL_ROSTER_COMPOSITION: ["تشكيلة فريق كرة القدم غير مطابقة للنظام", "Football squad composition does not match the rules"],
};

const SAFE_FALLBACK: [string, string] = ["يتطلب فحص الجاهزية الانتباه", "Readiness check requires attention"];

const num = (item: ReadinessItem, key: string) =>
  typeof item.details[key] === "number" && Number.isFinite(item.details[key]) ? (item.details[key] as number) : null;
const str = (item: ReadinessItem, key: string) =>
  typeof item.details[key] === "string" && item.details[key] ? (item.details[key] as string) : null;

/** Human title: prefer the team / match the blocker points at, so admins know where to go. */
function subjectLabel(item: ReadinessItem): [string, string] | null {
  const teamName = str(item, "team_name");
  if (teamName) return [`فريق: ${teamName}`, `Team: ${teamName}`];
  if (item.entity_type === "match") {
    const round = num(item, "round");
    const order = num(item, "match_order");
    const home = str(item, "home_team");
    const away = str(item, "away_team");
    const pairing = home && away ? ` — ${home} × ${away}` : "";
    if (round && order) return [`الجولة ${round} · مباراة ${order}${pairing}`, `Round ${round} · match ${order}${pairing}`];
  }
  return null;
}

/** Precise reason: the numbers behind the blocker, so nothing is left to guess. */
function reasonLabel(item: ReadinessItem): [string, string] | null {
  if (item.code === "FOOTBALL_ROSTER_COMPOSITION") {
    const parts: [string, string][] = [];
    const rows: [string, string, string][] = [
      ["players", "اللاعبون", "Players"],
      ["coaches", "المدرب", "Coach"],
      ["managers", "المدير", "Manager"],
      ["goalkeepers", "حارس المرمى", "Goalkeeper"],
    ];
    for (const [key, ar, en] of rows) {
      const have = num(item, key);
      const need = num(item, `${key}_required`);
      if (have === null || need === null) continue;
      parts.push([`${ar} ${have}/${need}`, `${en} ${have}/${need}`]);
    }
    if (!parts.length) return null;
    return [parts.map((p) => p[0]).join(" · "), parts.map((p) => p[1]).join(" · ")];
  }

  if (item.code === "INVALID_ROSTER") {
    const players = num(item, "players");
    const required = num(item, "players_required");
    const subs = num(item, "substitutes");
    const parts: [string, string][] = [];
    if (players !== null && required !== null) {
      parts.push([`المسجلون ${players} من ${required} المطلوبين`, `${players} of ${required} required entrants`]);
      if (players < required) parts.push([`ناقص ${required - players}`, `${required - players} missing`]);
      if (players > required) parts.push([`زائد ${players - required}`, `${players - required} extra`]);
    }
    if (subs) parts.push([`بدلاء غير مسموح بهم: ${subs}`, `${subs} substitutes are not allowed`]);
    if (!parts.length) {
      const reason = str(item, "reason");
      return reason ? [reason, reason] : null;
    }
    return [parts.map((p) => p[0]).join(" · "), parts.map((p) => p[1]).join(" · ")];
  }

  if (item.code === "FIXTURE_LOGISTICS_MISSING") {
    const missingTime = item.details.missing_time === true;
    const missingVenue = item.details.missing_venue === true;
    if (missingTime && missingVenue) return ["الموعد والملعب غير محددين", "Time and venue are both missing"];
    if (missingTime) return ["الموعد غير محدد", "Time is missing"];
    if (missingVenue) return ["الملعب غير محدد", "Venue is missing"];
  }

  if (item.code === "INACTIVE_ROSTER_MEMBERS") {
    const count = num(item, "inactive_count");
    if (count !== null) return [`عدد غير المنشّطين: ${count}`, `${count} not activated`];
  }

  const reason = str(item, "reason");
  return reason ? [reason, reason] : null;
}

export function TournamentReadinessPanel({ items }: { items: ReadinessItem[] }) {
  const { t } = useLanguage();
  const blockers = items.filter((item) => item.severity === "blocker");
  const warnings = items.filter((item) => item.severity === "warning");
  const infos = items.filter((item) => item.severity === "info");

  return (
    <section aria-labelledby="readiness-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("جاهزية التشغيل", "Operational readiness")}</p>
          <h3 id="readiness-title" className="text-base font-bold">{t("قائمة التحقق من الخادم", "Server readiness checklist")}</h3>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${blockers.length ?"bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700"}`}>
          {blockers.length ? t(`${blockers.length} عائق`, `${blockers.length} blockers`) : t("جاهز", "Ready")}
        </span>
      </div>
      {items.length === 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {t("لا توجد عوائق مسجلة", "No readiness blockers reported")}
        </div>
      ) : (
        <div className="space-y-2">
          {[...blockers, ...warnings, ...infos].map((item, index) => {
            const copy = COPY[item.code] ?? SAFE_FALLBACK;
            const knownCode = Boolean(COPY[item.code]);
            const subject = subjectLabel(item);
            const reason = reasonLabel(item);
            const Icon = item.severity === "blocker" ? AlertCircle : item.severity === "warning" ? AlertTriangle : Info;
            return (
              <div key={`${item.code}-${item.entity_id ?? index}`} className="flex items-start gap-3 rounded-md border border-border bg-background/70 p-3">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${item.severity ==="blocker" ? "text-destructive" : "text-amber-600"}`} />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold">{subject ? t(subject[0], subject[1]) : t(copy[0], copy[1])}</p>
                  {subject && <p className="text-xs font-medium text-muted-foreground">{t(copy[0], copy[1])}</p>}
                  {reason && <p className="text-xs text-destructive/90">{t(reason[0], reason[1])}</p>}
                  <p className="text-[11px] text-muted-foreground">{knownCode ? item.code : t("فحص الخادم", "Server check")}{item.entity_type !== "tournament" ? ` · ${item.entity_type}` : ""}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
