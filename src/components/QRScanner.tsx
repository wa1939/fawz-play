import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, ImageUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";

interface QRScannerProps { onScan: (data: string) => Promise<boolean>; onClose: () => void; continuous?: boolean; status?: React.ReactNode }

const QRScanner: React.FC<QRScannerProps> = ({ onScan, onClose, continuous = true, status }) => {
  const { t } = useLanguage();
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const startedRef = useRef(false); const lockRef = useRef(false); const onScanRef = useRef(onScan);
  const [error, setError] = useState(""); const [lastFlash, setLastFlash] = useState(0); const [count, setCount] = useState(0);
  useEffect(() => { onScanRef.current = onScan; }, [onScan]);
  const accept = async (decodedText: string) => {
    if (lockRef.current) return false;
    lockRef.current = true;
    try {
      const accepted = await onScanRef.current(decodedText);
      if (accepted) { setLastFlash(Date.now()); setCount((value) => value + 1); }
      if (!continuous && accepted) void scannerRef.current?.stop().catch(() => undefined);
      return accepted;
    } finally { lockRef.current = false; }
  };
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new Html5Qrcode("qr-reader"); scannerRef.current = scanner;
        await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 250 } }, (value) => { void accept(value); }, () => undefined);
        if (cancelled) { await scanner.stop().catch(() => undefined); return; }
        startedRef.current = true;
      } catch { setError(t("تعذر تشغيل الكاميرا. يمكنك رفع صورة للرمز.", "Camera unavailable. You can upload a QR image.")); }
    })();
    return () => { cancelled = true; const scanner = scannerRef.current; if (scanner && startedRef.current) void scanner.stop().catch(() => undefined).finally(() => { try { scanner.clear(); } catch { /* already clear */ } }); };
  }, [continuous, t]);
  const scanFile = async (file?: File) => {
    if (!file || !scannerRef.current || lockRef.current) return;
    try {
      if (startedRef.current) { await scannerRef.current.stop(); startedRef.current = false; }
      await accept(await scannerRef.current.scanFile(file, false)); setError("");
    }
    catch { setError(t("لم نتمكن من قراءة رمز صالح من الصورة", "No valid QR code was found in the image")); }
  };
  const flashOn = Boolean(lastFlash && Date.now() - lastFlash < 600);
  return <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center"><div className="w-full max-w-sm px-4"><div className="flex items-center justify-between mb-4"><div className="flex items-center gap-2 text-ink"><Camera className="w-5 h-5" /><span className="font-bold text-sm">{t("مسح حضور المباراة", "Match check-in scanner")}</span>{count > 0 && <span className="text-[10px] bg-green-600 px-2 py-0.5 rounded-full font-bold">{count}</span>}</div><Button aria-label={t("إغلاق", "Close")} variant="ghost" size="sm" onClick={onClose} className="text-ink"><X className="w-5 h-5" /></Button></div><div className="relative"><div id="qr-reader" className="rounded-md overflow-hidden bg-black min-h-[300px]" />{flashOn && <div className="absolute inset-0 rounded-md border-4 border-green-400 pointer-events-none flex items-center justify-center bg-green-400/20"><CheckCircle2 className="w-16 h-16 text-green-300" /></div>}</div><label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-line px-4 py-3 text-sm font-bold text-ink"><ImageUp className="h-4 w-4" />{t("رفع صورة رمز QR", "Upload QR image")}<input className="sr-only" type="file" accept="image/*" onChange={(event) => { void scanFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>{status && <div className="mt-3">{status}</div>}{continuous && !error && <p className="text-ink/80 text-xs text-center mt-3">{t("استمر في المسح، ثم اضغط إغلاق عند الانتهاء", "Keep scanning, then close when finished")}</p>}{error && <p role="alert" className="mt-3 rounded-md border border-destructive bg-destructive/20 p-3 text-center text-xs text-ink">{error}</p>}</div></div>;
};
export default QRScanner;
