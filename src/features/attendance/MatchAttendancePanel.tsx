import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { QrCode, Users } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { fetchAttendanceWorkspace } from "./api";

export function MatchAttendancePanel({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
  const { t } = useLanguage();
  const query = useQuery({ queryKey: tournamentKeys.attendance(matchId), queryFn: () => fetchAttendanceWorkspace(matchId), retry: false });
  if (query.isLoading) return <div className="h-20 animate-pulse rounded-md bg-muted" />;
  if (!query.data) return <p role="alert" className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{t("تعذر تحميل الحضور", "Could not load attendance")}</p>;
  const value = query.data;
  return <section className="rounded-md border bg-card p-4 shadow-card"><div className="flex items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 text-sm font-bold"><Users className="h-4 w-4" />{t("حضور اللاعبين", "Player attendance")}</h3><p className="mt-1 text-xs text-muted-foreground">{t("تم تسجيل", "Checked in")} <strong className="text-foreground">{value.total_count}</strong></p>{value.own_attendance && <p className="mt-1 text-xs text-emerald-600">{t("تم تسجيل حضورك", "You are checked in")}</p>}</div>{value.capabilities.can_scan && <Button asChild size="sm"><Link to={`/tournaments/${tournamentId}/match/${matchId}/check-in`}><QrCode className="me-2 h-4 w-4" />{t("مسح الحضور", "Scan check-in")}</Link></Button>}</div>{value.capabilities.can_view_identified_rows && value.rows.length > 0 && <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">{t("السجلات المصرح بها", "Authorized records")}: {value.rows.length}</p>}</section>;
}
