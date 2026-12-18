import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, KeyRound } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import FawzLogo from '@/components/FawzLogo';

const LoginCodePage: React.FC = () => {
  const { t, dir } = useLanguage();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      toast.error(t('الرمز يجب أن يكون 6 أرقام', 'Code must be 6 digits'));
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('verify-login-otp', {
        body: {
          email: email.trim().toLowerCase(),
          code: code.trim(),
          redirectTo: `${window.location.origin}/reset-password`,
        },
      });
      if (error || !data?.actionLink) {
        toast.error(data?.error || t('رمز غير صحيح أو منتهي الصلاحية', 'Invalid or expired code'));
        setLoading(false);
        return;
      }
      // This is an interactive OTP flow, so the browser can consume the
      // short-lived provider link and continue on the recovery-only route.
      window.location.replace(data.actionLink);
    } catch (err: any) {
      toast.error(err.message || 'Failed');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6" dir={dir}>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <FawzLogo variant="light" className="h-12 w-auto mb-3" />
          <h1 className="text-xl font-black text-primary-foreground">
            {t('تسجيل الدخول بالرمز', 'Sign in with code')}
          </h1>
          <p className="text-primary-foreground/60 text-sm mt-1 text-center">
            {t(
              'أدخل بريدك والرمز المكوّن من 6 أرقام الذي زوّدك به المسؤول',
              'Enter your email and the 6-digit code provided by your admin'
            )}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Label htmlFor="code-email" className="sr-only">{t('البريد الإلكتروني', 'Email')}</Label>
            <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              id="code-email"
              type="email"
              autoComplete="email"
              placeholder={t('البريد الإلكتروني', 'Email')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="pl-10 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
            />
          </div>
          <div className="relative">
            <Label htmlFor="code-otp" className="sr-only">{t('الرمز', 'Code')}</Label>
            <KeyRound className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              id="code-otp"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder={t('الرمز المكوّن من 6 أرقام', '6-digit code')}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
              className="pl-10 tracking-[0.4em] text-center font-mono bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
            />
          </div>
          <Button type="submit" disabled={loading} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {loading ? t('جارٍ التحقق...', 'Verifying...') : t('متابعة', 'Continue')}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <Link to="/login" className="text-primary-foreground/70 text-xs underline-offset-4 hover:underline">
            {t('العودة لتسجيل الدخول', 'Back to sign in')}
          </Link>
        </div>
      </motion.div>
    </div>
  );
};

export default LoginCodePage;
