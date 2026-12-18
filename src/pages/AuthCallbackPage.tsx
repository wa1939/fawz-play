import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import FawzLogo from '@/components/FawzLogo';
import { Button } from '@/components/ui/button';

/**
 * OAuth / OIDC / SAML landing route. Supabase redirects here with `?code=…`
 * (PKCE) or `?error=…&error_description=…`. The code is exchanged exactly once
 * and the resulting session is committed through the same AuthEntryHandle the
 * password flow uses, so late auth events can never re-emit a stale session.
 */
const AuthCallbackPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { beginAuthEntry, session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const code = params.get('code');
  const errorCode = params.get('error');
  const errorDescription = params.get('error_description');
  const [failure, setFailure] = useState<string | null>(errorCode ? errorDescription || errorCode : null);
  const attemptedRef = useRef(false);
  const entryRef = useRef<ReturnType<typeof beginAuthEntry> | null>(null);

  useEffect(() => {
    document.title = `${t('متابعة تسجيل الدخول', 'Continue signing in')} · Fawz`;
  }, [t]);

  useEffect(() => () => {
    entryRef.current?.cancel();
    entryRef.current = null;
  }, []);

  useEffect(() => {
    if (session) {
      navigate('/home', { replace: true });
    }
  }, [session, navigate]);

  useEffect(() => {
    if (!code || failure || attemptedRef.current) return;
    attemptedRef.current = true;
    const entry = beginAuthEntry();
    entryRef.current = entry;

    (async () => {
      try {
        // supabase-js may already have consumed the code during boot; prefer an
        // existing session over spending the code twice.
        const { data: { session: existing } } = await supabase.auth.getSession();
        const result = existing
          ? { data: { session: existing }, error: null }
          : await supabase.auth.exchangeCodeForSession(code);
        window.history.replaceState(null, '', '/auth/callback');
        if (result.error || !result.data.session || !entry.complete(result.data.session)) {
          entry.cancel();
          entryRef.current = null;
          setFailure(result.error?.message || 'AUTH_CALLBACK_INVALID');
          return;
        }
        entryRef.current = null;
        navigate('/home', { replace: true });
      } catch (error) {
        entry.cancel();
        entryRef.current = null;
        setFailure(error instanceof Error ? error.message : 'AUTH_CALLBACK_INVALID');
      }
    })();
  }, [code, failure, beginAuthEntry, navigate]);

  return (
    <main className="min-h-screen bg-background grid place-items-center p-6" dir={dir}>
      <section className="w-full max-w-md rounded-md border border-border bg-card p-6 text-center shadow-sm" role="status" aria-live="polite">
        <FawzLogo orientation="mark" className="h-16 w-16 mx-auto mb-4" />
        {failure ? (
          <>
            <h1 className="text-xl font-bold text-foreground">{t('تعذر إكمال تسجيل الدخول', 'We couldn’t finish signing you in')}</h1>
            <p className="mt-3 text-sm text-muted-foreground" dir="auto">{failure}</p>
            <Button asChild className="mt-6 w-full">
              <Link to="/login">{t('العودة لتسجيل الدخول', 'Back to sign in')}</Link>
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-foreground">{t('متابعة تسجيل الدخول', 'Continue signing in')}</h1>
            <p className="mt-3 text-sm text-muted-foreground">{t('جارٍ التحقق من حسابك…', 'Verifying your account…')}</p>
            <div className="mt-6 h-1.5 w-40 mx-auto overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full w-1/2 rounded-full bg-primary animate-pulse" />
            </div>
          </>
        )}
      </section>
    </main>
  );
};

export default AuthCallbackPage;
