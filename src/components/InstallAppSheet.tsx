import React, { useMemo, useState } from 'react';
import { Share2, Plus, Menu, Smartphone, MonitorSmartphone } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { detectPlatform, useInstallPrompt } from '@/lib/pwa';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  open: boolean;
  onClose: () => void;
}

const InstallAppSheet: React.FC<Props> = ({ open, onClose }) => {
  const { t, dir } = useLanguage();
  const platform = useMemo(() => detectPlatform(), []);
  const [tab, setTab] = useState<'ios' | 'android' | 'desktop'>(platform);
  const { canInstall, isInstalled, promptInstall } = useInstallPrompt();

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        dir={dir}
        className="w-[calc(100%-2rem)] max-w-md rounded-md bg-card p-6 shadow-elevated max-h-[90vh] overflow-y-auto"
      >
        <DialogHeader className="mb-2 text-start">
          <DialogTitle className="text-lg font-black">{t('ثبّت التطبيق', 'Install the app')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('اختر تعليمات التثبيت المناسبة لجهازك.', 'Choose the installation instructions for your device.')}
          </DialogDescription>
        </DialogHeader>

        {isInstalled ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            {t('التطبيق مثبت بالفعل على جهازك 🎉', 'The app is already installed on this device 🎉')}
          </p>
        ) : (
          <>
            {canInstall && (
              <button
                onClick={async () => { const ok = await promptInstall(); if (ok) onClose(); }}
                className="w-full mb-4 py-3 rounded-md bg-primary text-primary-foreground font-bold text-sm active:scale-[0.98] transition-transform"
              >
                {t('تثبيت الآن', 'Install now')}
              </button>
            )}

            <div className="grid grid-cols-3 gap-1 bg-muted rounded-md p-1 mb-4 text-xs">
              {(['ios','android','desktop'] as const).map((p) => (
                <button key={p} onClick={() => setTab(p)}
                  className={`py-2 rounded-lg font-semibold transition-colors ${tab === p ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground'}`}
                >
                  {p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : t('كمبيوتر', 'Desktop')}
                </button>
              ))}
            </div>

            {tab === 'ios' && (
              <ol className="space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">1</span>
                  <span>{t('افتح التطبيق في متصفح Safari.', 'Open the app in Safari.')}</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">2</span>
                  <span className="flex-1">{t('اضغط على زر المشاركة', 'Tap the Share button')} <Share2 className="w-4 h-4 inline mx-1" /> {t('في الأسفل.', 'at the bottom.')}</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">3</span>
                  <span className="flex-1">{t('اختر', 'Choose')} <span className="font-bold">"{t('إضافة إلى الشاشة الرئيسية', 'Add to Home Screen')}"</span> <Plus className="w-4 h-4 inline mx-1" /></span>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">4</span>
                  <span>{t('اضغط "إضافة" — سيظهر التطبيق على شاشتك الرئيسية.', 'Tap "Add" — the app appears on your Home Screen.')}</span>
                </li>
              </ol>
            )}

            {tab === 'android' && (
              <ol className="space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">1</span>
                  <span>{t('افتح التطبيق في Chrome.', 'Open the app in Chrome.')}</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">2</span>
                  <span className="flex-1">{t('اضغط على قائمة النقاط الثلاث', 'Tap the three-dot menu')} <Menu className="w-4 h-4 inline mx-1" /> {t('في الزاوية.', 'in the corner.')}</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">3</span>
                  <span className="flex-1">{t('اختر', 'Choose')} <span className="font-bold">"{t('تثبيت التطبيق', 'Install app')}"</span> {t('أو', 'or')} <span className="font-bold">"{t('إضافة إلى الشاشة الرئيسية', 'Add to Home screen')}"</span></span>
                </li>
              </ol>
            )}

            {tab === 'desktop' && (
              <ol className="space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">1</span>
                  <span>{t('في Chrome/Edge، ابحث عن أيقونة التثبيت', 'In Chrome/Edge, look for the install icon')} <MonitorSmartphone className="w-4 h-4 inline mx-1" /> {t('في شريط العنوان.', 'in the address bar.')}</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">2</span>
                  <span>{t('اضغط عليها ثم "تثبيت".', 'Click it, then confirm "Install".')}</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary/15 text-primary font-black flex items-center justify-center flex-shrink-0">3</span>
                  <span className="flex items-center gap-2"><Smartphone className="w-4 h-4" /> {t('سيفتح التطبيق كنافذة مستقلة.', 'The app opens as its own window.')}</span>
                </li>
              </ol>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default InstallAppSheet;
