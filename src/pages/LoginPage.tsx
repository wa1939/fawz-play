import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import FawzLogo from '@/components/FawzLogo';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import SpeedBars from '@/components/SpeedBars';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { AUTH_PROVIDERS, PASSWORD_LOGIN_DISABLED } from '@/lib/sso';
import type { SsoEntry } from '@/lib/sso';

const providerGlyph = (id: string) => {
  const key = id.split(':').pop() ?? id;
  const glyphs: Record<string, string> = { google: 'G', azure: 'MS', okta: 'O', keycloak: 'K', github: 'GH', gitlab: 'GL', apple: '', slack: 'S', discord: 'D' };
  return glyphs[key] ?? <ShieldCheck className="w-4 h-4" />;
};

const LoginPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { signIn, signInWithProvider, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [samlEntry, setSamlEntry] = useState<SsoEntry | null>(null);
  const [samlEmail, setSamlEmail] = useState('');
  const [samlLoading, setSamlLoading] = useState(false);

  if (!authLoading && session) return <Navigate to="/home" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await signIn(email, password);
    setLoading(false);
    if (error) {
      toast.error(t('البريد الإلكتروني أو كلمة المرور غير صحيحة', 'Invalid email or password'));
    } else {
      navigate('/home');
    }
  };

  const startProvider = async (entry: SsoEntry, domainEmail?: string) => {
    if (entry.kind === 'saml' && !domainEmail) {
      setSamlEmail(email);
      setSamlEntry(entry);
      return;
    }
    setSamlLoading(true);
    const { error } = await signInWithProvider(entry, domainEmail);
    setSamlLoading(false);
    if (error) {
      if (error.message === 'SSO_DOMAIN_REQUIRED') {
        toast.error(t('أدخل بريد ناديك أولاً', 'Enter your club email first'));
      } else {
        toast.error(t('تعذر البدء بتسجيل الدخول الموحد', 'Could not start single sign-on'));
      }
    }
    // Success redirects the browser; nothing else to do here.
  };

  const showPasswordForm = !PASSWORD_LOGIN_DISABLED;

  return (
    <div className="min-h-screen bg-ice text-ink md:grid md:grid-cols-12" dir={dir}>
      <aside className="relative hidden flex-col justify-between border-e border-ink bg-ink p-10 text-paper md:col-span-6 md:flex lg:col-span-5 lg:p-14">
        <FawzLogo variant="light" className="h-10" />
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-paper/60">{t('مكتب المباريات', 'Matchday desk')}</p>
          <h2 className="mt-4 max-w-sm text-4xl font-black leading-[1.05] tracking-[-0.04em] lg:text-5xl">
            {t('النتائج، الجداول، المسارات، والحضور على شاشة واحدة.', 'Scores, tables, brackets and attendance on one desk.')}
          </h2>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="h-1.5 bg-paper/80" aria-hidden="true" />
          <SpeedBars tone="court" className="h-8 w-8" />
          <div className="h-1.5 bg-court" aria-hidden="true" />
        </div>
      </aside>

      <div className="relative flex min-h-screen flex-col md:col-span-6 lg:col-span-7">
        <div className="flex items-center justify-between px-5 py-5 safe-top md:px-10">
          <FawzLogo className="h-9 md:hidden" />
          <LanguageSwitcher />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16 md:px-10">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full">
            <div className="mb-8 border-b border-ink pb-6">
              <h1 className="text-3xl font-black leading-tight tracking-[-0.03em] md:text-4xl">{t('أهلاً بك في البطولات', 'Welcome to the tournaments')}</h1>
              <p className="mt-2 text-sm text-ink/65">{t('سجّل دخولك لمتابعة بطولاتك', 'Sign in to follow your tournaments')}</p>
            </div>

            {AUTH_PROVIDERS.length > 0 && (
              <div className="space-y-2">
                {AUTH_PROVIDERS.map((entry) => (
                  <Button
                    key={entry.id + entry.kind}
                    type="button"
                    variant="outline"
                    disabled={samlLoading}
                    onClick={() => void startProvider(entry)}
                    className="h-12 w-full justify-start border-ink bg-paper text-base font-bold text-ink hover:bg-court hover:text-ink"
                  >
                    <span className="me-3 grid h-6 w-6 place-items-center bg-ink font-mono text-[10px] font-black text-paper" aria-hidden="true">
                      {providerGlyph(entry.id)}
                    </span>
                    {entry.label}
                    {samlLoading && <span className="ms-2 font-mono text-xs text-ink/60">{t('جارٍ التحويل…', 'Redirecting…')}</span>}
                  </Button>
                ))}
                {samlEntry && (
                  <form
                    className="border border-ink bg-paper p-3 space-y-2"
                    onSubmit={(e) => { e.preventDefault(); void startProvider(samlEntry, samlEmail); }}
                  >
                    <Label htmlFor="saml-email" className="text-xs font-semibold text-ink/75">
                      {t('بريد ناديك (لتحديد هوية ناديك)', 'Your club email (to find your club)')}
                    </Label>
                    <Input
                      id="saml-email"
                      type="email"
                      dir="ltr"
                      value={samlEmail}
                      onChange={(e) => setSamlEmail(e.target.value)}
                      placeholder="player@example.org"
                      className="h-11 border-ink/30 bg-paper text-ink"
                      required
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button type="submit" className="h-11 flex-1 bg-pine font-bold text-paper hover:bg-ink">
                        {t('متابعة', 'Continue')}
                      </Button>
                      <Button type="button" variant="ghost" className="h-11 text-ink/70 hover:bg-ice hover:text-ink" onClick={() => setSamlEntry(null)}>
                        {t('إلغاء', 'Cancel')}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {showPasswordForm && (
              <div className="flex items-center gap-3 py-4">
                <Separator className="flex-1 bg-ink/20" />
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink/50">{t('أو', 'or')}</span>
                <Separator className="flex-1 bg-ink/20" />
              </div>
            )}
          </motion.div>
          {showPasswordForm && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <Label htmlFor="login-email" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/65">
                  {t('البريد الإلكتروني', 'Email')}
                </Label>
                <Mail className="absolute start-3 top-[38px] h-4 w-4 text-ink/45" aria-hidden="true" />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder={t('البريد الإلكتروني', 'Email')}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="h-12 border-ink/30 bg-paper ps-10 text-ink placeholder:text-ink/40"
                  required
                />
              </div>
              <div className="relative">
                <Label htmlFor="login-password" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/65">
                  {t('كلمة المرور', 'Password')}
                </Label>
                <Lock className="absolute start-3 top-[38px] h-4 w-4 text-ink/45" aria-hidden="true" />
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder={t('كلمة المرور', 'Password')}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="h-12 border-ink/30 bg-paper ps-10 text-ink placeholder:text-ink/40"
                  required
                />
              </div>
              <Button
                type="submit"
                disabled={loading}
                className="h-14 w-full bg-pine text-base font-bold text-paper hover:bg-ink"
              >
                {loading ? t('جارٍ الدخول...', 'Signing in...') : t('تسجيل الدخول', 'Sign In')}
              </Button>
            </form>
          )}
          <div className="mt-8 grid gap-3 border-t border-line pt-6 text-sm">
            {showPasswordForm && (
              <Link to="/forgot-password" className="font-semibold text-ink underline-offset-4 hover:underline">
                {t('نسيت كلمة المرور؟', 'Forgot your password?')}
              </Link>
            )}
            <Link to="/login-code" className="font-semibold text-ink underline-offset-4 hover:underline">
              {t('هل لديك رمز؟ سجّل الدخول بالرمز', 'Have a code? Sign in with code')}
            </Link>
            {!PASSWORD_LOGIN_DISABLED && (
              <p className="text-ink/70">
                {t('ليس لديك حساب؟', "Don't have an account?")}{' '}
                <Link to="/signup" className="font-bold text-ink underline underline-offset-4 hover:no-underline">
                  {t('إنشاء حساب', 'Create one')}
                </Link>
              </p>
            )}
          </div>
          <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.16em] text-ink/50">
            {t('هذا التطبيق متاح فقط للمشاركين المدعوين', 'Invited participants only')}
          </p>
        </div>
      </div>
    </div>
  );
};
export default LoginPage;
