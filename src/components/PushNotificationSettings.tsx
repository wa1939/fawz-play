import React from 'react';
import { Bell, BellOff, LoaderCircle, Settings, Smartphone } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePushNotifications, type PushAction, type PushStatus } from '@/hooks/usePushNotifications';

interface PushNotificationSettingsProps {
  onInstallRequest?: () => void;
  className?: string;
}

type StateCopy = {
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
};

const stateCopy: Record<PushStatus, StateCopy> = {
  loading: {
    titleAr: 'جارٍ التحقق من إعدادات الإشعارات',
    titleEn: 'Checking notification settings',
    descriptionAr: 'لحظات ونعرض حالة هذا الجهاز.',
    descriptionEn: 'One moment while we check this device.',
  },
  enabled: {
    titleAr: 'الإشعارات مفعّلة',
    titleEn: 'Alerts are on',
    descriptionAr: 'ستصلك تحديثات المباريات والنتائج ودعوات الفرق على هذا الجهاز.',
    descriptionEn: 'Match updates, results, and team invites can reach this device.',
  },
  disabled: {
    titleAr: 'الإشعارات متوقفة',
    titleEn: 'Alerts are off',
    descriptionAr: 'فعّلها لتصلك تحديثات المباريات والنتائج ودعوات الفرق.',
    descriptionEn: 'Turn them on for match updates, results, and team invites.',
  },
  denied: {
    titleAr: 'الإشعارات محظورة في إعدادات المتصفح',
    titleEn: 'Blocked in browser settings',
    descriptionAr: 'اسمح بالإشعارات من إعدادات المتصفح، ثم تحقق مرة أخرى.',
    descriptionEn: 'Allow notifications in your browser settings, then check again.',
  },
  unsupported: {
    titleAr: 'الإشعارات الفورية غير مدعومة على هذا الجهاز',
    titleEn: 'Push notifications are not supported on this device',
    descriptionAr: 'يمكنك متابعة التحديثات من صفحة الإشعارات داخل التطبيق.',
    descriptionEn: 'You can still follow updates in the in-app notification feed.',
  },
  'ios-needs-install': {
    titleAr: 'ثبّت التطبيق أولًا على iPhone أو iPad',
    titleEn: 'Install the app first on iPhone or iPad',
    descriptionAr: 'أضف التطبيق إلى الشاشة الرئيسية، ثم افتحه لتفعيل الإشعارات.',
    descriptionEn: 'Add it to your Home Screen, then open it to enable notifications.',
  },
};

const iconForStatus: Record<PushStatus, React.ElementType> = {
  loading: LoaderCircle,
  enabled: Bell,
  disabled: BellOff,
  denied: Settings,
  unsupported: BellOff,
  'ios-needs-install': Smartphone,
};

const PushNotificationSettings: React.FC<PushNotificationSettingsProps> = ({ onInstallRequest, className = '' }) => {
  const { t } = useLanguage();
  const { status, busy, pendingAction, error, enable, disable, refresh } = usePushNotifications();
  const copy = stateCopy[status];
  const Icon = iconForStatus[status];

  const runAction = (action: PushAction) => {
    if (action === 'enable') void enable();
    else void disable();
  };

  const errorText = error === 'disable'
    ? t('تعذّر إيقاف الإشعارات. حاول مرة أخرى.', 'Couldn’t turn off notifications. Try again.')
    : error === 'detect'
      ? t('تعذّر التحقق من الإشعارات. حاول مرة أخرى.', 'Couldn’t check notifications. Try again.')
      : t('تعذّر تفعيل الإشعارات. حاول مرة أخرى.', 'Couldn’t enable notifications. Try again.');

  const action = error === 'detect'
    ? { label: t('حاول مرة أخرى', 'Try again'), onClick: () => void refresh() }
    : error
      ? { label: t('حاول مرة أخرى', 'Try again'), onClick: () => runAction(error) }
      : status === 'enabled'
        ? { label: t('إيقاف الإشعارات', 'Turn off notifications'), onClick: () => runAction('disable') }
        : status === 'disabled'
          ? { label: t('تفعيل الإشعارات', 'Enable notifications'), onClick: () => runAction('enable') }
          : status === 'denied'
            ? { label: t('تحقق مرة أخرى', 'Check again'), onClick: () => void refresh() }
            : status === 'ios-needs-install' && onInstallRequest
              ? { label: t('عرض خطوات التثبيت', 'View install steps'), onClick: onInstallRequest }
              : null;

  const busyLabel = pendingAction === 'disable'
    ? t('جارٍ إيقاف الإشعارات', 'Turning off notifications')
    : t('جارٍ تفعيل الإشعارات', 'Enabling notifications');

  return (
    <section
      aria-labelledby="push-notification-settings-title"
      className={`rounded-md border border-border bg-card p-4 ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden="true">
          <Icon className={`h-5 w-5 ${status === 'loading' ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="push-notification-settings-title" className="text-sm font-black">
            {t('إشعارات الجهاز', 'Push notifications')}
          </h2>
          <p className="mt-1 text-sm font-bold" role="status" aria-live="polite">
            {t(copy.titleAr, copy.titleEn)}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t(copy.descriptionAr, copy.descriptionEn)}
          </p>
          {error && (
            <p className="mt-2 text-xs font-semibold text-destructive" role="alert">
              {errorText}
            </p>
          )}
          {action && status !== 'loading' && (
            <button
              type="button"
              onClick={action.onClick}
              disabled={busy}
              aria-label={busy ? busyLabel : action.label}
              className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy && <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {busy ? busyLabel : action.label}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export default PushNotificationSettings;
