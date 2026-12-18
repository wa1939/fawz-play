import React, { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, UserCog } from 'lucide-react';
import { AuthContext } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';

/**
 * Shown when a signed-in player has no division (gender) on file.
 * Registration is blocked until it is set, so we surface the reason,
 * let them pick inline, and offer a route to complete their profile.
 */
const DivisionRequiredBanner: React.FC<{ className?: string }> = ({ className }) => {
  // Rendered inside pages that are also unit-tested without an AuthProvider:
  // read the context directly (undefined outside a provider) instead of useAuth(),
  // which throws — and keep the hook call unconditional.
  const auth = useContext(AuthContext) ?? null;
  const { t } = useLanguage();
  const nav = useNavigate();
  const [saving, setSaving] = useState<'male' | 'female' | null>(null);
  const user = auth?.user ?? null;
  const profile = auth?.profile ?? null;


  if (!user || !profile || profile.gender) return null;

  const save = async (gender: 'male' | 'female') => {
    setSaving(gender);
    try {
      const { error } = await supabase.from('profiles').update({ gender }).eq('id', user.id);
      if (error) throw error;
      await auth?.refreshProfile?.();
      toast({ title: t('تم تحديد فئتك، يمكنك التسجيل الآن', 'Division saved — you can register now') });
    } catch {
      toast({
        title: t('تعذر الحفظ', 'Could not save'),
        description: t('حاول مرة أخرى أو تواصل مع المسؤول.', 'Please try again or contact an administrator.'),
        variant: 'destructive',
      });
    } finally {
      setSaving(null);
    }
  };


  return (
    <div
      role="alert"
      className={`rounded-md border border-amber-500/40 bg-amber-500/10 p-4 space-y-3 ${className || ''}`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-bold">
            {t('لا يمكنك التسجيل في البطولات حالياً', 'You can’t register for tournaments yet')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              'لم تختر فئتك (رجال أو سيدات). اختر فئتك للمتابعة والتسجيل في البطولات.',
              'Your division (Men or Women) is not set. Choose it to continue and register.',
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {([['male', t('رجال', 'Men')], ['female', t('سيدات', 'Women')]] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            disabled={!!saving}
            onClick={() => save(value)}
            className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-card py-2.5 text-sm font-bold disabled:opacity-60"
          >
            {saving === value ? <Check className="w-4 h-4 animate-pulse" /> : null}
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => nav('/onboarding')}
        className="flex items-center gap-1.5 text-xs font-semibold text-primary"
      >
        <UserCog className="w-3.5 h-3.5" />
        {t('أكمل معلوماتك', 'Complete your profile')}
      </button>
    </div>
  );
};

export default DivisionRequiredBanner;
