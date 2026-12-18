import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarRange, LayoutGrid, UserRound, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import FawzLogo from './FawzLogo';
import LanguageSwitcher from './LanguageSwitcher';

/** Match hub · Competitions · Players · Account & tools — every other route hangs off these four. */
const deskItems = [
  { path: '/home', icon: CalendarRange, labelAr: 'المباريات', labelEn: 'Match hub' },
  { path: '/tournaments', icon: LayoutGrid, labelAr: 'المسابقات', labelEn: 'Competitions' },
  { path: '/peers', icon: Users, labelAr: 'اللاعبون', labelEn: 'Players' },
  { path: '/more', icon: UserRound, labelAr: 'الحساب والأدوات', labelEn: 'Account & tools' },
];

const isActiveAt = (pathname: string, path: string) => {
  if (path === '/home') return pathname === '/home' || pathname.startsWith('/notifications') || pathname.startsWith('/memories');
  if (path === '/tournaments') return pathname.startsWith('/tournaments') || pathname.startsWith('/free-agents');
  if (path === '/peers') return pathname.startsWith('/peers') || pathname.startsWith('/players/');
  return pathname.startsWith('/more') || pathname.startsWith('/profile');
};

/** Pins across the top on desktop only. Every page mounts <BottomNav /> last, so sticky could never hold;
 *  index.css keys the root and secondary-bar offsets off [data-fawz-nav] at md. */
const DeskNav: React.FC = () => {
  const { t, dir } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <header
      dir={dir}
      data-fawz-nav=""
      className="fixed inset-x-0 top-0 z-40 hidden h-14 items-center justify-between gap-6 border-b border-ink bg-paper px-6 safe-top md:flex"
    >
      <button type="button" onClick={() => navigate('/home')} className="flex items-center" aria-label="Fawz">
        <FawzLogo className="h-8" />
      </button>
      <nav className="-mb-px flex items-stretch self-stretch" aria-label={t('التنقل الرئيسي', 'Primary')}>
        {deskItems.map((item) => {
          const active = isActiveAt(location.pathname, item.path);
          const label = t(item.labelAr, item.labelEn);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex items-center gap-2 px-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                active ? 'text-ink' : 'text-ink/55 hover:text-ink'
              }`}
            >
              <span className={`h-1.5 w-1.5 ${active ? 'bg-court' : 'bg-transparent'}`} aria-hidden="true" />
              {label}
              {active && <span className="absolute inset-x-4 -bottom-px h-0.5 bg-ink" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>
      <LanguageSwitcher />
    </header>
  );
};

const BottomNav: React.FC = () => {
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <DeskNav />
      <nav
        role="navigation"
        aria-label={t('التنقل السفلي', 'Bottom navigation')}
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-ink bg-paper safe-bottom md:hidden"
      >
        <div className="mx-auto flex max-w-lg items-stretch">
          {deskItems.map((item) => {
            const Icon = item.icon;
            const active = isActiveAt(location.pathname, item.path);
            const label = t(item.labelAr, item.labelEn);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition-colors ${
                  active ? 'bg-court text-ink' : 'text-ink/60 active:bg-ice'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : ''}`} aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};

export default BottomNav;
