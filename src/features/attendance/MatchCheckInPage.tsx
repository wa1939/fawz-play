import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Loader2 } from "lucide-react";
import QRScanner from "@/components/QRScanner";
import { useLanguage } from "@/contexts/LanguageContext";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { checkInMatch, fetchAttendanceWorkspace } from "./api";
import { CheckInOutcome } from "./CheckInOutcome";

export default function MatchCheckInPage() {
  const { id, matchId } = useParams<{ id: string; matchId: string }>(); const { t, dir } = useLanguage(); const navigate = useNavigate(); const client = useQueryClient();
  const workspace = useQuery({ queryKey: matchId ? tournamentKeys.attendance(matchId) : ["attendance", "missing"], queryFn: () => fetchAttendanceWorkspace(matchId!), enabled: Boolean(matchId), retry: false });
  const [outcome, setOutcome] = useState<"checked_in" | "already_checked_in">(); const [error, setError] = useState(""); const busy = useRef(false); const [submitting, setSubmitting] = useState(false);
  if (!id || !matchId) return <Navigate to="/tournaments" replace />;
  if (workspace.isLoading) return <div className="min-h-screen grid place-items-center"><Loader2 className="h-7 w-7 animate-spin" /></div>;
  if (!workspace.data?.capabilities.can_scan) return <div className="min-h-screen grid place-items-center p-6 text-center" dir={dir}><div><h1 className="text-xl font-bold">{t("غير مصرح بمسح الحضور", "Not authorized to scan attendance")}</h1><button className="mt-4 text-primary underline" onClick={() => navigate(-1)}>{t("رجوع", "Go back")}</button></div></div>;
  const scanned = async (token: string) => {
    if (busy.current) return false; busy.current = true; setSubmitting(true); setError(""); setOutcome(undefined);
    try { const response = await checkInMatch(matchId, token); setOutcome(response.outcome); await client.invalidateQueries({ queryKey: tournamentKeys.attendance(matchId) }); return true; }
    catch (cause) { const message = cause instanceof Error ? cause.message : ""; setError(message.includes("expired") ? t("انتهت صلاحية الرمز. اطلب من اللاعب فتح رمز جديد.", "Code expired. Ask the player to show a fresh code.") : t("تعذر تسجيل الحضور. تحقق من أهلية اللاعب ووقت المباراة.", "Check-in failed. Verify player eligibility and match time.")); }
    finally { setSubmitting(false); busy.current = false; }
    return false;
  };
  return <main className="min-h-screen bg-background p-4 safe-top" dir={dir}><button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-2 text-sm font-bold"><ChevronLeft className={`h-4 w-4 ${dir ==="rtl" ? "rotate-180" : ""}`} />{t("المباراة", "Match")}</button><h1 className="text-xl font-black">{t("تسجيل حضور اللاعبين", "Player match check-in")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("امسح الرمز المتجدد من ملف اللاعب", "Scan the rotating code from the player's profile")}</p><QRScanner onScan={scanned} onClose={() => navigate(`/tournaments/${id}/match/${matchId}`)} status={<><CheckInOutcome outcome={outcome} error={error} />{submitting && <p className="flex items-center justify-center gap-2 rounded-md bg-ice p-3 text-sm text-ink"><Loader2 className="h-4 w-4 animate-spin" />{t("جارٍ التحقق…", "Verifying…")}</p>}</>} /></main>;
}
