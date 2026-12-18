import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { ChevronRight, ChevronLeft, Check, Camera } from 'lucide-react';
import InstallAppSheet from '@/components/InstallAppSheet';
import PushNotificationSettings from '@/components/PushNotificationSettings';
import { POSITIONS, SKILL_LEVELS } from '@/lib/positions';
import { bilingual } from '@/lib/format';
import { onboardingKey } from '@/lib/onboarding';
import FawzLogo from '@/components/FawzLogo';
import { getTournamentErrorMessage } from '@/features/tournament/api/errors';

const OnboardingPage: React.FC = () => {
  const nav = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const { t, lang, dir } = useLanguage();
  const [step, setStep] = useState(0);
  const [showInstall, setShowInstall] = useState(false);
  const [name, setName] = useState({ ar: '', en: '' });
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [selectedSports, setSelectedSports] = useState<Record<string, { position?: string; skill?: number }>>({});
  const [saving, setSaving] = useState(false);
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const needsGender = !!profile && !profile.gender;

  useEffect(() => {
    if (profile) setName({ ar: profile.full_name_ar || '', en: profile.full_name_en || '' });
  }, [profile]);


  const { data: sports } = useQuery({
    queryKey: ['sports_onboarding'],
    queryFn: async () => {
      const { data } = await supabase.from('sports').select('*').order('sort_order');
      return (data || []).filter((sport) => sport.key !== 'bowling');
    },
  });

  const toggleSport = (sportId: string) => {
    setSelectedSports((s) => {
      const next = { ...s };
      if (next[sportId]) delete next[sportId];
      else next[sportId] = { skill: 3 };
      return next;
    });
  };

  const setSportField = (sportId: string, field: 'position' | 'skill', value: any) => {
    setSelectedSports((s) => ({ ...s, [sportId]: { ...(s[sportId] || {}), [field]: value } }));
  };

  const finish = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const selectedSportRows = Object.entries(selectedSports).map(([sport_id, values]) => ({
        sport: (sports || []).find((sport: any) => sport.id === sport_id),
        sport_id,
        values,
      }));
      if (selectedSportRows.some(({ sport, values }) => sport?.key === 'football' && !values.position)) {
        throw new Error('FAWZ_SPORT_PROFILE_REQUIRED');
      }
      const profilePatch: { full_name_ar?: string | null; full_name_en?: string | null; gender?: string } = {};
      if (name.ar || name.en) {
        profilePatch.full_name_ar = name.ar || null;
        profilePatch.full_name_en = name.en || null;
      }
      if (needsGender && gender) profilePatch.gender = gender;
      if (Object.keys(profilePatch).length) {
        const { error } = await supabase.from('profiles').update(profilePatch).eq('id', user.id);
        if (error) throw error;
      }


      const rows = selectedSportRows
        .map(({ sport, sport_id, values }) => ({
          user_id: user.id,
          sport_id,
          position: values.position ?? null,
          skill_level: values.skill || 3,
          looking_for_team: sport?.key === 'football',
        }));
      if (rows.length) {
        const { error } = await supabase.from('player_sport_profiles').upsert(rows, { onConflict: 'user_id,sport_id' });
        if (error) throw error;
      }
      localStorage.setItem(onboardingKey(user.id), '1');
      await refreshProfile();
      toast({ title: t('مرحباً بك!', 'Welcome to the club!') });
      nav('/home', { replace: true });
    } catch (error) {
      toast({ title: t('حدث خطأ', 'Something went wrong'), description: getTournamentErrorMessage(error, lang), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const skip = () => {
    if (user) localStorage.setItem(onboardingKey(user.id), '1');
    nav('/home', { replace: true });
  };

  const steps = [
    { key: 'name', title: t('من أنت؟', 'Who are you?') },
    { key: 'sports', title: t('اختر رياضتك', 'Pick your sports') },
    { key: 'notify', title: t('ابقَ على اطلاع', 'Stay in the loop') },
  ];

  const canNext =
    step === 0 ? !!(name.ar || name.en) && (!needsGender || !!gender) :
    step === 1 ? Object.keys(selectedSports).length > 0 && !Object.entries(selectedSports).some(([sportId, values]) =>
      (sports || []).find((sport: any) => sport.id === sportId)?.key === 'football' && !values.position) :
    true;


  return (
    <div className="min-h-screen bg-background flex flex-col" dir={dir}>
      <header className="px-5 pt-6 safe-top flex items-center justify-between">
        <FawzLogo variant="dark" className="h-8 w-auto" />
        <button onClick={skip} className="text-xs font-semibold text-muted-foreground">{t('تخطي', 'Skip')}</button>
      </header>

      <div className="px-5 pt-4 flex gap-1.5">
        {steps.map((_, i) => (
          <div key={i} className={`flex-1 h-1.5 rounded-full transition-colors ${i <= step ? 'bg-primary' : 'bg-foreground/10'}`} />
        ))}
      </div>

      <main className="flex-1 px-5 pt-8 pb-4 overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.25 }}
          >
            <p className="text-xs font-bold text-primary mb-1">{t('الخطوة', 'Step')} {step + 1} / {steps.length}</p>
            <h1 className="text-2xl font-black mb-6 leading-tight">{steps[step].title}</h1>

            {step === 0 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('كيف نناديك على الملعب؟', 'What should we call you on the pitch?')}</p>
                <div>
                  <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('الاسم بالعربية', 'Name in Arabic')}</label>
                  <input value={name.ar} onChange={(e) => setName((n) => ({ ...n, ar: e.target.value }))}
                    placeholder="عبدالله" dir="rtl"
                    className="w-full px-4 py-3 rounded-md bg-muted border border-transparent focus:border-primary focus:outline-none" />
                </div>
                <div>
                  <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('الاسم بالإنجليزية', 'Name in English')}</label>
                  <input value={name.en} onChange={(e) => setName((n) => ({ ...n, en: e.target.value }))}
                    placeholder="Abdullah" dir="ltr"
                    className="w-full px-4 py-3 rounded-md bg-muted border border-transparent focus:border-primary focus:outline-none" />
                </div>
                {needsGender && (
                  <div>
                    <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('الجنس', 'Gender')}</label>
                    <div className="grid grid-cols-2 gap-2">
                      {([['male', t('رجال', 'Male')], ['female', t('نساء', 'Female')]] as const).map(([value, label]) => (
                        <button key={value} type="button" onClick={() => setGender(value)}
                          className={`py-3 rounded-md text-sm font-bold border ${gender === value ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-muted-foreground border-transparent'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1.5">{t('مطلوب لتحديد بطولات الرجال أو النساء.', 'Needed to place you in the men’s or women’s competitions.')}</p>
                  </div>
                )}

                <button onClick={() => nav('/profile')} className="text-xs text-primary font-semibold flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" /> {t('أضف صورة لاحقاً من الملف الشخصي', 'Add a photo later from Profile')}
                </button>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('اختر الرياضات التي تلعبها وحدد مركزك ومستواك.', 'Pick the sports you play. Set your position and level for each.')}</p>
                <div className="space-y-2.5">
                  {(sports || []).map((s: any) => {
                    const selected = !!selectedSports[s.id];
                    const positions = POSITIONS[s.key] || [];
                    return (
                      <div key={s.id} className={`rounded-md border transition-all ${selected ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
                        <button type="button" onClick={() => toggleSport(s.id)} className="w-full flex items-center gap-3 p-3.5 text-start">
                          <span className="text-2xl">{s.icon || '🏆'}</span>
                          <span className="flex-1 font-bold text-sm" dir="auto">{bilingual(s.name_ar, s.name_en, lang)}</span>
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center ${selected ? 'bg-primary text-primary-foreground' : 'border-2 border-foreground/15'}`}>
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                        {selected && positions.length > 0 && (
                          <div className="px-3.5 pb-3.5 space-y-2 border-t border-primary/15">
                            <div className="pt-3">
                              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1.5">{t('المركز', 'Position')}</p>
                              <div className="flex flex-wrap gap-1.5">
                                {positions.map((p) => (
                                  <button key={p.code} type="button" onClick={() => setSportField(s.id, 'position', p.code)}
                                    className={`px-3 py-1 rounded-full text-[11px] font-bold border ${selectedSports[s.id]?.position === p.code ? 'bg-primary text-primary-foreground border-primary' : 'bg-background text-muted-foreground border-transparent'}`}>
                                    {lang === 'ar' ? p.ar : p.en}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1.5">{t('المستوى', 'Level')}</p>
                              <div className="grid grid-cols-5 gap-1">
                                {SKILL_LEVELS.map((sk) => (
                                  <button key={sk.level} type="button" onClick={() => setSportField(s.id, 'skill', sk.level)}
                                    className={`py-1.5 rounded-lg text-[10px] font-bold ${(selectedSports[s.id]?.skill || 3) >= sk.level ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                                    {'●'.repeat(sk.level)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('اعرف نتائج المباريات فور صدورها، ودعوات الفرق، وبداية دورك في الملعب.', 'Get results the moment they drop, team invites, and match kickoff pings.')}</p>
                <PushNotificationSettings onInstallRequest={() => setShowInstall(true)} />
                <button onClick={() => setShowInstall(true)} className="w-full flex items-center gap-3 p-4 rounded-md bg-muted border border-transparent">
                  <span className="text-2xl">📲</span>
                  <span className="flex-1 text-start">
                    <span className="block font-bold text-sm">{t('ثبّت التطبيق على شاشتك الرئيسية', 'Install as an app')}</span>
                    <span className="block text-xs text-muted-foreground">{t('افتحه من الأيقونة مباشرة كأي تطبيق', 'Launch it from your home screen like any app')}</span>
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="px-5 pb-6 pt-3 flex items-center gap-3 border-t border-border bg-background">
        {step > 0 && (
          <button onClick={() => setStep((s) => s - 1)} className="px-4 py-3 rounded-md bg-muted font-semibold text-sm">
            {t('رجوع', 'Back')}
          </button>
        )}
        {step < steps.length - 1 ? (
          <button onClick={() => canNext && setStep((s) => s + 1)} disabled={!canNext}
            className="flex-1 py-3.5 rounded-md bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 disabled:opacity-40">
            {t('التالي', 'Continue')} <Next className="w-4 h-4" />
          </button>
        ) : (
          <button onClick={finish} disabled={saving}
            className="flex-1 py-3.5 rounded-md bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            {saving ? t('جارٍ الحفظ…', 'Saving…') : t('ابدأ اللعب', "Let's play")}
          </button>
        )}
      </footer>

      <InstallAppSheet open={showInstall} onClose={() => setShowInstall(false)} />
    </div>
  );
};

export default OnboardingPage;
