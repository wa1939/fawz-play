import React from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import FawzLogo from '@/components/FawzLogo';
import SpeedBars from '@/components/SpeedBars';
import { COPYRIGHT } from '@/config/app';

const markers = [
  { ar: 'نتائج مباشرة', en: 'Live scores' },
  { ar: 'جداول ومسارات', en: 'Tables & brackets' },
  { ar: 'تسجيل حضور بالرمز', en: 'QR check-in' },
];

/** Editorial programme page: the desk, explained in three markers, with one action. */
const SplashPage: React.FC = () => {
  const { t, dir, lang } = useLanguage();
  const { session } = useAuth();
  const navigate = useNavigate();
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <div className="desk-lines min-h-screen bg-ice text-ink" dir={dir}>
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-5 safe-top md:px-10">
        <header className="flex items-center justify-between py-5 md:py-7">
          <FawzLogo className="h-9" />
          <LanguageSwitcher />
        </header>

        <div className="grid flex-1 items-center gap-10 py-6 md:grid-cols-12 md:gap-8 lg:gap-14">
          <section className="md:col-span-7">
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-ink/60"
            >
              {lang === 'ar' ? 'مكتب المباريات للأندية والمسابقات المفتوحة' : 'A matchday desk for clubs, pickup competitions and brackets'}
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              className="mt-4 text-[44px] font-black leading-[1.02] tracking-[-0.045em] sm:text-6xl lg:text-7xl"
            >
              {t('كل مباراة على مكتبٍ واحد.', 'Every match, on one desk.')}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="mt-6 max-w-xl text-base leading-relaxed text-ink/70 md:text-lg"
            >
              {t(
                'نتائج مباشرة، جداول، مسارات إقصائية، وتسجيل حضور — للفرق واللاعبين والمنظمين في مكان واحد.',
                'Live scores, tables, knockout brackets and check-in — for teams, players and the people running the desk.'
              )}
            </motion.p>

            <motion.ol
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.18 }}
              className="mt-10 grid gap-0 border-t border-ink sm:grid-cols-3"
            >
              {markers.map((m, i) => (
                <li key={m.en} className="border-b border-line py-4 sm:border-b-0 sm:px-4 sm:first:ps-0 sm:last:pe-0">
                  <span className="font-mono text-[11px] tabular text-ink/50">0{i + 1}</span>
                  <span className="mt-1 block text-sm font-semibold">{t(m.ar, m.en)}</span>
                </li>
              ))}
            </motion.ol>

            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.24 }} className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => navigate(session ? '/home' : '/login')}
                className="inline-flex h-14 items-center justify-center gap-3 bg-pine px-8 text-base font-bold text-paper transition-colors hover:bg-ink"
              >
                <SpeedBars tone="court" className="h-4 w-4" />
                {session ? t('ادخل إلى المكتب', 'Enter the desk') : t('تسجيل الدخول', 'Sign In')}
                <Arrow className="h-5 w-5" aria-hidden="true" />
              </button>
              <span className="font-mono text-xs uppercase tracking-[0.16em] text-ink/55">
                {t('الدعوة فقط', 'Invited participants only')}
              </span>
            </motion.div>
          </section>

          <aside className="md:col-span-5">
            <div className="border border-ink bg-paper">
              <div className="flex items-center justify-between border-b border-ink px-5 py-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em]">{t('البرنامج', 'Programme')}</span>
                <SpeedBars className="h-5 w-5 text-ink" />
              </div>
              <ul className="divide-y divide-line">
                {markers.map((m, i) => (
                  <li key={m.en} className="flex items-center justify-between gap-4 px-5 py-5">
                    <div>
                      <span className="font-mono text-[11px] tabular text-ink/50">0{i + 1}</span>
                      <span className="block text-lg font-bold leading-tight">{t(m.ar, m.en)}</span>
                    </div>
                    <span className={`h-3 w-3 ${i === 0 ? 'bg-court' : 'border border-ink/40'}`} aria-hidden="true" />
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 py-6">
                <div className="h-1.5 bg-ink" aria-hidden="true" />
                <span className="font-mono text-2xl font-black tabular tracking-tight">{t('ضد', 'VS')}</span>
                <div className="h-1.5 bg-court" aria-hidden="true" />
              </div>
            </div>
          </aside>
        </div>

        <footer className="flex items-center justify-between border-t border-line py-5 font-mono text-[11px] uppercase tracking-[0.18em] text-ink/55">
          <span>{COPYRIGHT}</span>
          <span>{lang === 'ar' ? 'مكتب المباريات' : 'matchday desk'}</span>
        </footer>
      </div>
    </div>
  );
};

export default SplashPage;
