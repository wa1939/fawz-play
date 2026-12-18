import React from "react";
import { QRCodeSVG } from "qrcode.react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useQrToken } from "./useQrToken";

export function AthleteQrBadge({ name, size = 220 }: { name?: string | null; size?: number }) {
  const { t, dir } = useLanguage();
  const { token, error, loading, retry } = useQrToken();
  if (!token) return <section className="rounded-lg border bg-card p-5 text-center shadow-card" aria-live="polite">
    <ShieldCheck className="mx-auto mb-2 h-7 w-7 text-primary" />
    <p className="text-sm font-bold">{loading ? t("جارٍ تجهيز رمز الحضور الآمن…", "Preparing secure check-in code…") : t("رمز الحضور غير متاح حالياً", "Check-in code is temporarily unavailable")}</p>
    {error && <Button className="mt-3" size="sm" variant="outline" onClick={() => void retry()}><RefreshCw className="me-2 h-4 w-4" />{t("إعادة المحاولة", "Retry")}</Button>}
  </section>;
  const code = <QRCodeSVG value={token} size={size} bgColor="#ffffff" fgColor="#0f172a" level="H" includeMargin={false} />;
  return <Dialog>
    <DialogTrigger asChild><button type="button" className="w-full rounded-lg border bg-white p-5 shadow-elevated flex flex-col items-center gap-3 active:scale-[0.98] transition-transform" aria-label={t("عرض رمز الحضور الآمن", "Show secure check-in code")}>{code}{name && <p className="text-sm font-bold text-slate-900" dir="auto">{name}</p>}<p className="text-[10px] uppercase tracking-widest text-slate-500 font-semibold">{t("رمز آمن يتجدد تلقائياً", "Secure code refreshes automatically")}</p></button></DialogTrigger>
    <DialogContent dir={dir} className="max-w-md rounded-lg bg-white p-8 shadow-elevated flex flex-col items-center gap-4">
      <DialogTitle className="sr-only">{t("رمز الحضور", "Check-in code")}</DialogTitle>
      <QRCodeSVG value={token} size={Math.min(320, size + 100)} bgColor="#ffffff" fgColor="#0f172a" level="H" />
      {name && <p className="text-lg font-bold text-slate-900" dir="auto">{name}</p>}
      <p className="text-xs text-slate-500 font-semibold text-center">{t("اعرض هذا الرمز عند تسجيل حضور المباراة", "Show this code at match check-in")}</p>
    </DialogContent>
  </Dialog>;
}
