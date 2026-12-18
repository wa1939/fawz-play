import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function CheckInOutcome({ outcome, error }: { outcome?: "checked_in" | "already_checked_in"; error?: string }) {
  const { t } = useLanguage();
  if (!outcome && !error) return null;
  return <div role="status" className={`rounded-md border p-4 text-center ${error ?"border-destructive/40 bg-destructive/10" : "border-emerald-500/40 bg-emerald-500/10"}`}>{error ? <AlertTriangle className="mx-auto mb-2 h-7 w-7 text-destructive" /> : <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-600" />}<p className="font-bold">{error ? error : outcome === "checked_in" ? t("تم تسجيل الحضور", "Attendance recorded") : t("تم تسجيل الحضور مسبقاً", "Already checked in")}</p></div>;
}
