import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Camera, LayoutGrid, LogOut, ShieldCheck, User, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import BottomNav from '@/components/BottomNav';
import SpeedBars from '@/components/SpeedBars';

const Marker: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/55 ${className}`}>{children}</span>
);

type Item = { icon: React.ElementType; labelAr: string; labelEn: string; descAr: string; descEn: string; run: () => void; tone?: 'danger' | 'admin' };

/** Account & tools: everything that is not a match lives here, in two ruled groups. */
const MorePage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const account: Item[] = [
    { icon: User, labelAr: 'ملفي', labelEn: 'My profile', descAr: 'رمز الحضور الخاص بي، مراكزي ومستوياتي', descEn: 'My QR code, positions and skill levels', run: () => navigate('/profile') },
    { icon: Bell, labelAr: 'الإشعارات', labelEn: 'Notifications', descAr: 'تنبيهات المباريات والنتائج على الجهاز', descEn: 'Match and result alerts on this device', run: () => navigate('/notifications') },
    { icon: Camera, labelAr: 'ذكريات', labelEn: 'Memories', descAr: 'صور مشتركة من المسابقات', descEn: 'Shared photos from competitions', run: () => navigate('/memories') },
  ];
  const play: Item[] = [
    { icon: LayoutGrid, labelAr: 'المسابقات', labelEn: 'Competitions', descAr: 'استعرض كل المسابقات والجدول', descEn: 'Browse every competition and the schedule', run: () => navigate('/tournaments') },
    { icon: Users, labelAr: 'اللاعبون', labelEn: 'Players', descAr: 'ابحث عن اللاعبين ولاعبين الفريق', descEn: 'Find players and teammates', run: () => navigate('/peers') },
  ];
  const admin: Item[] = isAdmin ? [{ icon: ShieldCheck, labelAr: 'لوحة الإدارة', labelEn: 'Admin Console', descAr: 'إدارة المسابقات والنتائج والإشعارات', descEn: 'Manage competitions, results and notifications', run: () => navigate('/admin'), tone: 'admin' }] : [];

  const Group: React.FC<{ title: string; items: Item[] }> = ({ title, items }) => (
    <section className="border-t border-ink">
      <div className="py-3"><Marker>{title}</Marker></div>
      <ul>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.labelEn} className="border-t border-line">
              <button type="button" onClick={item.run} className={`flex min-h-16 w-full items-center justify-between gap-4 py-3 text-start transition-colors hover:bg-paper ${item.tone === 'admin' ? 'bg-ink text-paper hover:bg-pine' : ''}`}>
                <span className="flex min-w-0 items-center gap-4">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center border ${item.tone === 'admin' ? 'border-paper/40' : 'border-ink bg-paper'}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{t(item.labelAr, item.labelEn)}</span>
                    <span className={`block truncate text-xs ${item.tone === 'admin' ? 'text-paper/65' : 'text-ink/60'}`}>{t(item.descAr, item.descEn)}</span>
                  </span>
                </span>
                <span className={`h-2.5 w-2.5 shrink-0 ${item.tone === 'admin' ? 'bg-court' : 'bg-ink/20'}`} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="min-h-screen bg-ice pb-24 text-ink md:pb-10" dir={dir}>
      <div className="mx-auto max-w-3xl px-5 md:px-10">
        <header className="py-5 md:py-8">
          <Marker>{t('الحساب', 'Account')}</Marker>
          <h1 className="mt-2 text-4xl font-black leading-[1.02] tracking-[-0.04em] md:text-6xl">{t('الحساب والأدوات', 'Account & tools')}</h1>
        </header>
        <Group title={t('أنا', 'Me')} items={account} />
        <Group title={t('اللعب', 'Play')} items={play} />
        {admin.length > 0 && <Group title={t('التنظيم', 'Organising')} items={admin} />}
        <section className="mt-8 border-t border-ink pt-4">
          <button type="button" onClick={async () => { await signOut(); navigate('/'); }} className="flex w-full items-center justify-between py-3 text-start">
            <span className="flex items-center gap-4">
              <span className="grid h-9 w-9 place-items-center border border-status-live/50 bg-paper text-status-live"><LogOut className="h-4 w-4" aria-hidden="true" /></span>
              <span>
                <span className="block text-sm font-bold text-status-live">{t('تسجيل الخروج', 'Sign Out')}</span>
                <span className="block text-xs text-ink/60">{t('الخروج من حسابك على هذا الجهاز', 'Leave your account on this device')}</span>
              </span>
            </span>
          </button>
        </section>
        <div className="mt-10 flex items-center gap-3 text-ink/40"><SpeedBars className="h-5 w-5" /><span className="font-mono text-[11px] uppercase tracking-[0.18em]">{t('مكتب المباريات', 'matchday desk')}</span></div>
      </div>
      <BottomNav />
    </div>
  );
};

export default MorePage;
