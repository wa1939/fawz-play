import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  applyAuthCallbackSession,
  clearAuthCallbackUrl,
  getAuthCallbackParams,
  hasAuthCallbackParams,
  type AuthCallbackLocation,
  type AuthFlowType,
} from '@/lib/auth-flow';

const destinationForFlow = (flow: AuthFlowType) => {
  if (flow === 'recovery') return '/reset-password';
  if (flow === 'magiclink') return '/home';
  return '/set-password';
};

const LegacyAuthContinuePage = () => {
  const { t, dir } = useLanguage();
  const { beginAuthEntry } = useAuth();
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const callbackLocationRef = useRef<AuthCallbackLocation>({
    search: routerLocation.search,
    hash: routerLocation.hash,
  });
  const callback = getAuthCallbackParams(callbackLocationRef.current);
  const validCallback = Boolean(callback.type && hasAuthCallbackParams(callbackLocationRef.current));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(!validCallback);
  const attemptedRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptGenerationRef = useRef(0);
  const entryRef = useRef<ReturnType<typeof beginAuthEntry> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
    return () => {
      mountedRef.current = false;
      attemptGenerationRef.current += 1;
      entryRef.current?.cancel();
      entryRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (failed) alertRef.current?.focus();
  }, [failed]);

  const continueAuth = async () => {
    if (!callback.type || !validCallback || attemptedRef.current) return;

    attemptedRef.current = true;
    const generation = attemptGenerationRef.current + 1;
    attemptGenerationRef.current = generation;
    const entry = beginAuthEntry();
    entryRef.current = entry;
    setPending(true);
    setFailed(false);

    try {
      clearAuthCallbackUrl('/auth/continue');
      const result = await applyAuthCallbackSession(callbackLocationRef.current);

      if (!mountedRef.current || attemptGenerationRef.current !== generation) return;
      if (result.error || !result.data.session || !entry.complete(result.data.session)) {
        entry.cancel();
        entryRef.current = null;
        setPending(false);
        setFailed(true);
        return;
      }

      entryRef.current = null;
      navigate(destinationForFlow(callback.type), { replace: true });
    } catch {
      if (!mountedRef.current || attemptGenerationRef.current !== generation) return;
      entry.cancel();
      entryRef.current = null;
      setPending(false);
      setFailed(true);
    }
  };

  return (
    <main className="min-h-screen bg-background grid place-items-center p-6" dir={dir}>
      <section className="w-full max-w-md rounded-md border border-border bg-card p-6 text-center shadow-sm">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-bold text-foreground outline-none"
        >
          {t('متابعة تسجيل الدخول', 'Continue signing in')}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t(
            'لأمانك، لن نستخدم بيانات رابط البريد الإلكتروني حتى تختار المتابعة.',
            'For your security, the email-link credential is used only after you choose Continue.',
          )}
        </p>

        {pending && (
          <p className="mt-4 text-sm font-medium text-muted-foreground" role="status" aria-live="polite">
            {t('جارٍ المتابعة…', 'Continuing…')}
          </p>
        )}

        {failed && (
          <div className="mt-4 space-y-3">
            <p
              ref={alertRef}
              tabIndex={-1}
              className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-destructive outline-none"
              role="alert"
            >
              {t(
                'تعذر المتابعة — هذا الرابط لمرة واحدة فقط، ويبدو أنه استُخدم أو انتهت صلاحيته.',
                'We couldn’t continue — this link is single-use and appears to be used or expired.',
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'لا حاجة لطلب رابط جديد من المسؤول: أرسل لنفسك رابط دخول جديد، أو سجّل الدخول بكلمة المرور إذا سبق أن أنشأتها.',
                'No need to ask an admin: send yourself a fresh sign-in link, or sign in with your password if you already set one.',
              )}
            </p>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="w-full rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"
              >
                {t('أرسل لي رابط دخول جديد', 'Send me a fresh link')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full rounded-md border border-border px-4 py-3 text-sm font-semibold"
              >
                {t('تسجيل الدخول بكلمة المرور', 'Sign in with password')}
              </button>
              {validCallback && (
                <button
                  type="button"
                  onClick={() => {
                    attemptedRef.current = false;
                    void continueAuth();
                  }}
                  className="text-xs font-semibold text-primary"
                >
                  {t('حاول مرة أخرى', 'Try again')}
                </button>
              )}
            </div>
          </div>
        )}

        {validCallback && !failed && (
          <button
            type="button"
            className="mt-6 w-full rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
            disabled={pending}
            onClick={() => void continueAuth()}
          >
            {t('متابعة', 'Continue')}
          </button>
        )}

      </section>
    </main>
  );
};

export default LegacyAuthContinuePage;
