import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bell, LayoutDashboard, Trophy, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import FawzLogo from './FawzLogo';

const navItems = [
  { path: '/admin', icon: LayoutDashboard, labelAr: 'لوحة التحكم', labelEn: 'Desk' },
  { path: '/admin/tournaments', icon: Trophy, labelAr: 'المسابقات', labelEn: 'Competitions' },
  { path: '/admin/guests', icon: Users, labelAr: 'اللاعبون', labelEn: 'Players' },
  { path: '/admin/notifications', icon: Bell, labelAr: 'الإشعارات', labelEn: 'Announcements' },
];

/** Organiser rail: the same desk language as the app, with the admin scope marked in court. */
const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, dir } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const current = navItems.find((item) => location.pathname.startsWith(item.path) && item.path !== '/admin') || navItems[0];
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft;
  return (
    <div className="min-h-screen bg-ice text-ink" dir={dir}>
      <header className="sticky top-0 z-40 border-b border-ink bg-paper safe-top">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
          <button type="button" onClick={() => navigate('/home')} className="flex items-center gap-3" aria-label="Fawz">
            <FawzLogo className="h-8" />
            <span className="bg-court px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-ink">{t('التنظيم', 'Organiser')}</span>
          </button>
          <button type="button" onClick={() => navigate('/home')} className="flex h-9 items-center gap-2 border border-ink px-3 text-xs font-bold hover:bg-ink hover:text-paper">
            <Back className="h-4 w-4" aria-hidden="true" />{t('العودة إلى التطبيق', 'Back to App')}
          </button>
        </div>
        <nav aria-label={t('إدارة', 'Admin')} className="overflow-x-auto border-t border-line">
          <div className="mx-auto flex w-max max-w-7xl px-4 md:px-8">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = current.path === item.path;
              return (
                <button key={item.path} type="button" onClick={() => navigate(item.path)} aria-current={active ? 'page' : undefined}
                  className={`flex h-12 items-center gap-2 border-e border-line px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] first:border-s ${active ? 'bg-ink text-paper' : 'text-ink/60 hover:text-ink'}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />{t(item.labelAr, item.labelEn)}
                </button>
              );
            })}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 md:px-8 md:py-8">{children}</main>
    </div>
  );
};

export default AdminLayout;
