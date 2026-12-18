import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { issueQrToken } from "./api";

export function useQrToken() {
  const { user } = useAuth();
  const [value, setValue] = useState<{ token: string; expiresAt: number } | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!user) { setValue(null); return; }
    const current = ++generation.current; setLoading(true); setError(false);
    try {
      const response = await issueQrToken();
      if (current !== generation.current) return;
      const expiresAt = Date.parse(response.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error("expired");
      setValue({ token: response.token, expiresAt });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { void refresh(); }, Math.max(1_000, expiresAt - Date.now() - 15_000));
    } catch { if (current === generation.current) { setValue(null); setError(true); } }
    finally { if (current === generation.current) setLoading(false); }
  }, [user]);
  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState === "visible" && (!value || value.expiresAt - Date.now() < 15_000)) void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { generation.current += 1; window.clearTimeout(timer.current); document.removeEventListener("visibilitychange", visible); };
  }, [refresh]);
  return { token: value && value.expiresAt > Date.now() ? value.token : null, expiresAt: value?.expiresAt ?? null, error, loading, retry: refresh };
}
