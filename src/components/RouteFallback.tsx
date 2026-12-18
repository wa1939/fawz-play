import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
export default function RouteFallback() { const { t, dir } = useLanguage(); return <div className="min-h-screen bg-background grid place-items-center p-6" dir={dir} role="status" aria-live="polite" aria-busy="true"><div className="text-center"><Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" /><p className="mt-3 text-sm font-medium text-muted-foreground">{t("جارٍ تحميل الصفحة…", "Loading page…")}</p></div></div>; }
