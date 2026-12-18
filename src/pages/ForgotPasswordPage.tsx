import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, ChevronLeft, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import FawzLogo from '@/components/FawzLogo';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { buildWhitelistMailto } from '@/lib/whitelist-mailto';

const ForgotPasswordPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await supabase.functions.invoke('request-password-reset', {
      body: { email, redirectTo: `${window.location.origin}/reset-password` },
    });
    setLoading(false);
    // Always show the same generic confirmation to prevent email enumeration.
    setSent(true);
  };

  return (
    <div className="min-h-screen flex flex-col px-6 py-10" dir={dir}>
      <div className="absolute top-4 right-4"><LanguageSwitcher variant="light" /></div>
      <button onClick={() => navigate('/login')} className="self-start text-primary-foreground/60 text-sm flex items-center gap-1">
        <ChevronLeft className={`w-4 h-4 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
        {t('عودة لتسجيل الدخول', 'Back to login')}
      </button>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex-1 flex flex-col items-center justify-center w-full max-w-sm mx-auto">
        <FawzLogo variant="light" className="h-12 w-auto mb-3" />
        <h1 className="text-xl font-black text-primary-foreground">{t('استعادة كلمة المرور', 'Reset your password')}</h1>
        <p className="text-primary-foreground/60 text-sm mt-1 text-center">
          {t('أدخل بريدك وسنرسل رابط استعادة كلمة المرور', 'Enter your email and we will send a password reset link')}
        </p>

        {sent ? (
          <div className="mt-8 w-full bg-primary-foreground/10 border border-primary-foreground/20 rounded-md p-5 text-center">
            <Mail className="w-10 h-10 text-primary-foreground mx-auto mb-3" />
            <p className="text-primary-foreground font-bold text-sm mb-1">{t('تحقق من بريدك', 'Check your inbox')}</p>
            <p className="text-primary-foreground/70 text-xs leading-relaxed">
              {t('إذا كان الحساب موجوداً، ستصلك رسالة تحتوي على رابط لاستعادة كلمة المرور.', 'If the account exists, an email with a reset link is on its way.')}
            </p>
            <Link to="/login" className="block mt-4 text-primary-foreground/80 text-xs underline">{t('عودة لتسجيل الدخول', 'Back to login')}</Link>
            <a
              href={buildWhitelistMailto(email, dir === 'rtl')}
              className="block mt-3 text-[11px] text-primary-foreground/70 underline underline-offset-4"
            >
              {t('لم تصلك الرسالة؟ راسل قسم تقنية المعلومات', "Didn't get the email? Email IT to whitelist us")}
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 w-full mt-8">
            <div className="relative">
              <Label htmlFor="forgot-email" className="sr-only">{t('البريد الإلكتروني', 'Email')}</Label>
              <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
              <Input id="forgot-email" name="email" autoComplete="email" type="email" placeholder={t('البريد الإلكتروني', 'Email')}
                value={email} onChange={e => setEmail(e.target.value)}
                className="pl-10 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
                required />
            </div>
            <Button type="submit" disabled={loading} className="w-full bg-primary text-primary-foreground font-bold h-12">
              {loading ? t('جارٍ الإرسال...', 'Sending...') : t('أرسل رابط الاستعادة', 'Send reset link')}
            </Button>
          </form>
        )}
      </motion.div>
    </div>
  );
};

export default ForgotPasswordPage;
