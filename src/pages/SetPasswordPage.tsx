import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from 'react-router-dom';
import { Trophy, Lock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { applyAuthCallbackSession, clearAuthCallbackUrl, getAuthCallbackParams, hasAuthCallbackParams } from '@/lib/auth-flow';
import { classifyPasswordCompletionFailure, type PasswordCompletionFailureKind } from '@/lib/password-completion';

const SetPasswordPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { beginAuthEntry, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [tokenReady, setTokenReady] = useState(false);
  const [checkingLink, setCheckingLink] = useState(true);
  const [legacyCallbackPending, setLegacyCallbackPending] = useState(false);
  const [exchangingCallback, setExchangingCallback] = useState(false);
  const [completionPending, setCompletionPending] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const callbackAttemptedRef = useRef(false);
  const authEntryRef = useRef<ReturnType<typeof beginAuthEntry> | null>(null);
  const completionIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const linkErrorHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    mountedRef.current = true;

    const initializeSetPassword = async () => {
      const { type } = getAuthCallbackParams(window.location);
      const hasCallback = hasAuthCallbackParams(window.location);

      // A callback always takes precedence over an existing browser session.
      // Otherwise a link for one account could update another signed-in account.
      if (hasCallback) {
        if (type === 'invite' || type === 'signup') {
          if (active) {
            setLegacyCallbackPending(true);
            setCheckingLink(false);
          }
          return;
        }
        clearAuthCallbackUrl('/set-password');
        if (active) {
          setLinkError(true);
          setCheckingLink(false);
        }
        return;
      }

      try {
        const { data: { session: existingSession } } = await supabase.auth.getSession();
        if (!active) return;
        if (existingSession) {
          setTokenReady(true);
          setCheckingLink(false);
          return;
        }
      } catch {
        // Session lookup failures use the same generic recovery path.
      }

      if (active) {
        setLinkError(true);
        setCheckingLink(false);
      }
    };

    void initializeSetPassword();

    return () => {
      active = false;
      mountedRef.current = false;
      const pendingEntry = authEntryRef.current;
      if (pendingEntry) {
        pendingEntry.cancel();
        authEntryRef.current = null;
        clearAuthCallbackUrl('/set-password');
      }
    };
  }, []);

  useEffect(() => {
    if (linkError) linkErrorHeadingRef.current?.focus();
  }, [linkError]);

  const handleLegacyContinue = async () => {
    if (callbackAttemptedRef.current) return;
    callbackAttemptedRef.current = true;
    setExchangingCallback(true);

    const callbackLocation = {
      search: window.location.search,
      hash: window.location.hash,
    };
    // Remove credentials synchronously before any slow or failing network work.
    clearAuthCallbackUrl('/set-password');

    const entry = beginAuthEntry();
    authEntryRef.current = entry;
    try {
      const result = await applyAuthCallbackSession(callbackLocation);
      if (!mountedRef.current || authEntryRef.current !== entry) return;

      if (
        result.error
        || !result.data.session
        || !entry.complete(result.data.session)
      ) {
        throw new Error('AUTH_CALLBACK_FAILED');
      }
      if (authEntryRef.current === entry) authEntryRef.current = null;

      setLegacyCallbackPending(false);
      setTokenReady(true);
      setExchangingCallback(false);
    } catch {
      if (authEntryRef.current === entry) {
        entry.cancel();
        authEntryRef.current = null;
      }
      if (!mountedRef.current) return;
      setExchangingCallback(false);
      toast.error(t('تعذر متابعة التفعيل. اطلب رسالة جديدة وحاول مرة أخرى.', 'We couldn’t continue activation. Request a new email and try again.'));
      navigate('/signup', { replace: true });
    }
  };

  const finalizePasswordCompletion = async () => {
    setLoading(true);
    setCompletionPending(false);
    completionIdRef.current ??= crypto.randomUUID();

    let result;
    try {
      result = await supabase.functions.invoke('complete-password-change', {
        body: { password, completionId: completionIdRef.current },
      });
    } catch {
      setCompletionPending(true);
      setLoading(false);
      toast.error(t('تعذر التأكد من اكتمال تغيير كلمة المرور. أعد محاولة الإكمال.', 'We couldn’t confirm that your password change completed. Retry completion.'));
      return;
    }

    if (result.error || result.data?.success !== true) {
      const failure = await classifyPasswordCompletionFailure(result.error, result.response);
      if (failure === 'retryable') {
        setCompletionPending(true);
        setLoading(false);
        toast.error(t('تعذر التأكد من اكتمال تغيير كلمة المرور. أعد محاولة الإكمال.', 'We couldn’t confirm that your password change completed. Retry completion.'));
        return;
      }

      completionIdRef.current = null;
      setLoading(false);
      const messages: Record<Exclude<PasswordCompletionFailureKind, 'retryable'>, string> = {
        'completion-in-progress': t('هناك محاولة سابقة قيد الإكمال. استخدم كلمة المرور التي اخترتها أولاً، أو انتظر خمس دقائق ثم اطلب من مسؤول البطولة إصدار كلمة مرور مؤقتة جديدة.', 'A previous password attempt is still being completed. Use the password you chose first, or wait five minutes and ask the tournament administrator to issue a new temporary password.'),
        editable: t('تعذر استخدام كلمة المرور هذه. تحقق منها واختر كلمة مرور مختلفة.', 'We couldn’t use that password. Check it and try a different one.'),
        'reissue-required': t('تعذر إكمال كلمة المرور المؤقتة. اطلب من مسؤول البطولة إصدار كلمة مرور جديدة.', 'This temporary password can no longer be completed. Ask the tournament administrator to issue a new one.'),
        'temporary-password-reused': t('اختر كلمة مرور مختلفة عن كلمة المرور المؤقتة.', 'Choose a password different from your temporary password.'),
        'weak-password': t('اختر كلمة مرور أقوى وحاول مرة أخرى.', 'Choose a stronger password and try again.'),
      };
      toast.error(messages[failure]);
      return;
    }

    try {
      await refreshProfile();
    } catch {
      setCompletionPending(true);
      setLoading(false);
      toast.error(t('تم حفظ كلمة المرور، لكن تعذر تحديث الحساب. حاول مرة أخرى.', 'Your password was saved, but the account could not be refreshed. Try again.'));
      return;
    }

    setPassword('');
    setConfirmPassword('');
    completionIdRef.current = null;
    toast.success(t('تم تعيين كلمة المرور بنجاح!', 'Password set successfully!'));
    navigate('/home', { replace: true });
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenReady) {
      toast.error(t('افتح رابط التفعيل من البريد أولاً', 'Open the activation link from the email first'));
      return;
    }
    if (password !== confirmPassword) {
      toast.error(t('كلمات المرور غير متطابقة', 'Passwords do not match'));
      return;
    }
    if (password.length < 6) {
      toast.error(t('كلمة المرور قصيرة جداً', 'Password is too short'));
      return;
    }
    setLoading(true);

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setLoading(false);
      toast.error(t('انتهت صلاحية الجلسة، أعد طلب رابط التفعيل', 'Session expired, request a new activation link'));
      navigate('/signup', { replace: true });
      return;
    }

    await finalizePasswordCompletion();
  };

  if (checkingLink) return null;

  if (linkError) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6" dir={dir}>
        <div role="alert" aria-live="assertive" className="w-full max-w-sm text-center">
          <h1 ref={linkErrorHeadingRef} tabIndex={-1} className="text-xl font-black text-primary-foreground mb-3">
            {t('تعذر فتح رابط التفعيل', 'Activation link unavailable')}
          </h1>
          <p className="text-primary-foreground/80 text-sm mb-4">
            {t('اطلب رسالة تفعيل جديدة وحاول مرة أخرى.', 'Request a new activation email and try again.')}
          </p>
          <Button type="button" onClick={() => navigate('/signup', { replace: true })} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {t('طلب رسالة تفعيل جديدة', 'Request a new activation email')}
          </Button>
        </div>
      </div>
    );
  }

  if (legacyCallbackPending) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6" dir={dir}>
        <div className="w-full max-w-sm text-center">
          <h1 className="text-xl font-black text-primary-foreground mb-3">
            {t('متابعة تفعيل الحساب', 'Continue account activation')}
          </h1>
          <p role="status" aria-live="polite" className="text-primary-foreground text-sm mb-4">
            {t('اضغط متابعة لاستخدام رابط التفعيل وبدء تعيين كلمة المرور.', 'Select Continue to use this activation link and start setting your password.')}
          </p>
          <Button type="button" disabled={exchangingCallback} onClick={() => void handleLegacyContinue()} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {exchangingCallback ? t('جارٍ المتابعة...', 'Continuing...') : t('متابعة', 'Continue')}
          </Button>
        </div>
      </div>
    );
  }

  if (completionPending) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6" dir={dir}>
        <div className="w-full max-w-sm text-center">
          <p className="text-primary-foreground text-sm mb-4">{t('أكمل تحديث كلمة المرور للمتابعة.', 'Complete the password update to continue.')}</p>
          <Button type="button" disabled={loading} onClick={() => void finalizePasswordCompletion()} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {loading ? t('جارٍ الإكمال...', 'Completing...') : t('إعادة محاولة الإكمال', 'Retry completion')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-6" dir={dir}>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-10">
          <div className="w-16 h-16 rounded-md bg-primary flex items-center justify-center mb-4">
            <Trophy className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-xl font-black text-primary-foreground">{t('أهلاً بك في فوز', 'Welcome to Fawz')}</h1>
          <p className="text-primary-foreground/60 text-sm mt-1">{t('أنشئ كلمة مرور لتفعيل حسابك', 'Create a password to activate your account')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Label htmlFor="set-password" className="sr-only">{t('كلمة المرور', 'Password')}</Label>
            <Lock className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              id="set-password"
              name="password"
              autoComplete="new-password"
              type="password"
              placeholder={t('كلمة المرور', 'Password')}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="pl-10 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
              required
              minLength={6}
            />
          </div>
          <div className="relative">
            <Label htmlFor="set-confirm-password" className="sr-only">{t('تأكيد كلمة المرور', 'Confirm Password')}</Label>
            <Lock className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              id="set-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              type="password"
              placeholder={t('تأكيد كلمة المرور', 'Confirm Password')}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              className="pl-10 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
              required
            />
          </div>
          <Button type="submit" disabled={loading} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {loading ? t('جارٍ الحفظ...', 'Saving...') : t('تفعيل الحساب', 'Activate Account')}
          </Button>
        </form>
      </motion.div>
    </div>
  );
};

export default SetPasswordPage;
