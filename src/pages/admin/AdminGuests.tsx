import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/AdminLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Users, Search, UserPlus, CheckCircle2, Clock, X, Link2, KeyRound, Lock, Copy, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useSearchParams } from 'react-router-dom';
import {
  type DirectoryCursor,
  fetchAdminDirectoryPage,
  flattenDirectoryPages,
  nextDirectoryCursor,
} from '@/lib/directoryQueries';

type FilterType = 'all' | 'activated' | 'pending';
type GenderFilter = 'all' | 'male' | 'female' | 'missing';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timeout);
  }, [value, delayMs]);
  return debounced;
}

type RecoveryResult = {
  email: string;
  fullName: string;
  kind: 'link' | 'otp' | 'temp';
  value: string;
  label: string; // localized descriptor
  expires?: string; // localized expiry note
};

type GuestItem = {
  id: string;
  email: string;
  full_name_ar: string | null;
  full_name_en: string | null;
  gender: 'male' | 'female' | null;
  activated_at: string | null;
  updated_at: string | null;
};

type TFn = (ar: string, en: string) => string;

interface GuestRowProps {
  guest: GuestItem;
  t: TFn;
  recoveryBusy: string | null;
  onChangeGender: (guest: GuestItem, gender: 'male' | 'female') => void;
  onRecovery: (guest: GuestItem, kind: 'link' | 'otp' | 'temp') => void;
}

const GuestRow = React.memo(function GuestRow({ guest, t, recoveryBusy, onChangeGender, onRecovery }: GuestRowProps) {
  return (
    <div
      className="bg-card rounded-md p-3 border border-border shadow-card"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 96px' } as React.CSSProperties}
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
          <Users className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{guest.full_name_en || guest.full_name_ar || guest.email}</p>
          <p className="text-xs text-muted-foreground truncate">{guest.email}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <select
            aria-label={t('فئة اللاعب', 'Player division')}
            value={guest.gender ?? ''}
            onChange={(event) => onChangeGender(guest, event.target.value as 'male' | 'female')}
            className="h-8 rounded-md border bg-background px-2 text-xs"
          >
            <option value="" disabled>{t('غير محدد', 'Missing')}</option>
            <option value="male">{t('رجال', 'Men')}</option>
            <option value="female">{t('سيدات', 'Women')}</option>
          </select>
          {guest.activated_at ? (
            <span className="flex items-center gap-1 text-xs text-green-600"><CheckCircle2 className="w-3.5 h-3.5" />{t('مفعّل', 'Active')}</span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="w-3.5 h-3.5" />{t('في الانتظار', 'Pending')}</span>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border pt-2">
        <button
          onClick={() => onRecovery(guest, 'link')}
          disabled={recoveryBusy === `${guest.id}:link`}
          className="flex items-center gap-1 rounded-full bg-foreground/5 hover:bg-foreground/10 px-2.5 py-1 text-xs font-medium disabled:opacity-50"
        >
          <Link2 className="w-3 h-3" />
          {recoveryBusy === `${guest.id}:link` ? '...' : t('رابط', 'Link')}
        </button>
        <button
          onClick={() => onRecovery(guest, 'otp')}
          disabled={recoveryBusy === `${guest.id}:otp`}
          className="flex items-center gap-1 rounded-full bg-foreground/5 hover:bg-foreground/10 px-2.5 py-1 text-xs font-medium disabled:opacity-50"
        >
          <KeyRound className="w-3 h-3" />
          {recoveryBusy === `${guest.id}:otp` ? '...' : t('رمز', 'Code')}
        </button>
        <button
          onClick={() => onRecovery(guest, 'temp')}
          disabled={recoveryBusy === `${guest.id}:temp`}
          className="flex items-center gap-1 rounded-full bg-foreground/5 hover:bg-foreground/10 px-2.5 py-1 text-xs font-medium disabled:opacity-50"
        >
          <Lock className="w-3 h-3" />
          {recoveryBusy === `${guest.id}:temp` ? '...' : t('كلمة مرور مؤقتة', 'Temp password')}
        </button>
      </div>
    </div>
  );
}, (prev, next) => (
  prev.guest.id === next.guest.id &&
  prev.guest.gender === next.guest.gender &&
  prev.guest.activated_at === next.guest.activated_at &&
  prev.guest.updated_at === next.guest.updated_at &&
  prev.recoveryBusy === next.recoveryBusy &&
  prev.t === next.t
));


const AdminGuests: React.FC = () => {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = (searchParams.get('filter') as FilterType) || 'all';
  const setFilter = (f: FilterType) => {
    if (f === 'all') setSearchParams({}); else setSearchParams({ filter: f });
  };
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNameAr, setInviteNameAr] = useState('');
  const [inviteNameEn, setInviteNameEn] = useState('');
  const [inviteGender, setInviteGender] = useState<'male' | 'female' | ''>('');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [showInvite, setShowInvite] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState<string | null>(null);
  const [recoveryResult, setRecoveryResult] = useState<RecoveryResult | null>(null);

  const debouncedSearch = useDebouncedValue(search, 250);
  const {
    data: rosterPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['admin_roster_page', debouncedSearch, filter, genderFilter],
    initialPageParam: undefined as DirectoryCursor | undefined,
    queryFn: ({ pageParam }) => fetchAdminDirectoryPage(supabase, {
      search: debouncedSearch,
      activation: filter,
      gender: genderFilter,
      cursor: pageParam,
    }),
    getNextPageParam: nextDirectoryCursor,
  });
  const guests = useMemo(() => flattenDirectoryPages(rosterPages?.pages), [rosterPages]);
  const filtered = guests;

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !sentinelRef.current) return;
    const el = sentinelRef.current;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isFetchingNextPage) {
        void fetchNextPage();
      }
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const filterLabels: Record<FilterType, { ar: string; en: string }> = {
    all: { ar: 'الكل', en: 'All' },
    activated: { ar: 'المفعّلون', en: 'Activated' },
    pending: { ar: 'في الانتظار', en: 'Pending' },
  };
  const genderLabels: Record<GenderFilter, { ar: string; en: string }> = {
    all: { ar: 'كل الفئات', en: 'All divisions' },
    male: { ar: 'رجال', en: 'Men' },
    female: { ar: 'سيدات', en: 'Women' },
    missing: { ar: 'غير محدد', en: 'Missing' },
  };
  const { data: genderCounts = { male: 0, female: 0, missing: 0 } } = useQuery({
    queryKey: ['admin-roster-counts', debouncedSearch, filter],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_roster_counts', { p_search: debouncedSearch, p_activation: filter });
      if (error) throw error;
      return data as { male: number; female: number; missing: number };
    },
  });

  const handleInvite = async () => {
    if (!inviteEmail || !inviteGender) return;
    setInviting(true);
    try {
      const { error } = await supabase.functions.invoke('invite-guest', {
        body: { email: inviteEmail, fullNameAr: inviteNameAr, fullNameEn: inviteNameEn, gender: inviteGender },
      });
      if (error) throw error;
      toast.success(t('تم إرسال الدعوة', 'Invitation sent'));
      setInviteEmail(''); setInviteNameAr(''); setInviteNameEn(''); setInviteGender(''); setShowInvite(false);
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to invite');
    }
    setInviting(false);
  };

  const changeGender = async (guest: NonNullable<typeof guests>[number], gender: 'male' | 'female') => {
    if (guest.gender === gender) return;
    const { error } = await supabase.rpc('admin_set_person_gender', {
      p_profile_id: guest.id,
      p_gender: gender,
      p_expected_updated_at: guest.updated_at,
    });
    if (error) return toast.error(t('تعذر تغيير الفئة. قد يكون للاعب سجل بطولة.', 'Could not change division. The player may have tournament history.'));
    toast.success(t('تم تحديث الفئة', 'Division updated'));
    void refetch();
  };

  const runRecovery = async (
    guest: NonNullable<typeof guests>[number],
    kind: 'link' | 'otp' | 'temp',
  ) => {
    const key = `${guest.id}:${kind}`;
    setRecoveryBusy(key);
    try {
      let fnName = '';
      const body: Record<string, unknown> = { email: guest.email };
      if (kind === 'link') {
        fnName = 'admin-generate-activation-link';
        body.redirectTo = `${window.location.origin}/reset-password`;
      } else if (kind === 'otp') {
        fnName = 'admin-generate-otp';
      } else {
        fnName = 'admin-set-temp-password';
      }
      const { data, error } = await supabase.functions.invoke(fnName, { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      const fullName = guest.full_name_ar || guest.full_name_en || guest.email;
      if (kind === 'link') {
        setRecoveryResult({
          email: guest.email,
          fullName,
          kind,
          value: data.actionLink,
          label: t('رابط تفعيل الحساب', 'Activation link'),
          expires: t('صالح لمدة ساعة واحدة', 'Valid for 1 hour'),
        });
      } else if (kind === 'otp') {
        setRecoveryResult({
          email: guest.email,
          fullName,
          kind,
          value: data.code,
          label: t('رمز الدخول', 'Login code'),
          expires: t(`صالح لمدة ${data.expiresInMinutes} دقيقة`, `Valid for ${data.expiresInMinutes} minutes`),
        });
      } else {
        setRecoveryResult({
          email: guest.email,
          fullName,
          kind,
          value: data.tempPassword,
          label: t('كلمة مرور مؤقتة', 'Temporary password'),
          expires: t('يجب على المستخدم تغييرها عند الدخول التالي', 'User must change it on next login'),
        });
      }
    } catch (err: any) {
      toast.error(err.message || t('حدث خطأ', 'An error occurred'));
    }
    setRecoveryBusy(null);
  };

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('تم النسخ', 'Copied'));
    } catch {
      toast.error(t('تعذر النسخ', 'Copy failed'));
    }
  };

  const buildShareMessage = (r: RecoveryResult, lang: 'ar' | 'en') => {
    const url = `${window.location.origin}/login-code`;
    if (r.kind === 'link') {
      return lang === 'ar'
        ? `مرحباً ${r.fullName}،\nهذا رابط تفعيل حسابك في تطبيق فوز:\n${r.value}\n(${r.expires})`
        : `Hi ${r.fullName},\nHere is your Fawz activation link:\n${r.value}\n(${r.expires})`;
    }
    if (r.kind === 'otp') {
      return lang === 'ar'
        ? `مرحباً ${r.fullName}،\nرمز دخولك: ${r.value}\nاستخدمه في: ${url}\n(${r.expires})`
        : `Hi ${r.fullName},\nYour sign-in code: ${r.value}\nUse it at: ${url}\n(${r.expires})`;
    }
    return lang === 'ar'
      ? `مرحباً ${r.fullName}،\nكلمة مرور مؤقتة لحسابك: ${r.value}\n(${r.expires})`
      : `Hi ${r.fullName},\nTemporary password for your account: ${r.value}\n(${r.expires})`;
  };

  const shareVia = (r: RecoveryResult, channel: 'whatsapp' | 'email' | 'teams') => {
    const msg = buildShareMessage(r, 'en');
    if (channel === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    } else if (channel === 'email') {
      const subject = encodeURIComponent('Fawz — access');
      window.location.href = `mailto:${r.email}?subject=${subject}&body=${encodeURIComponent(msg)}`;
    } else {
      // Teams deep link — pre-fills chat message with the recipient's email
      window.open(
        `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(r.email)}&message=${encodeURIComponent(msg)}`,
        '_blank',
      );
    }
  };

  return (
    <AdminLayout>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">{t('اللاعبون', 'Players')}</h1>
            <p className="text-sm text-muted-foreground">{filtered?.length || 0} {t('لاعب', 'players')}</p>
          </div>
          <Button onClick={() => setShowInvite(!showInvite)} size="sm" className="bg-primary text-primary-foreground">
            <UserPlus className="w-4 h-4 mr-1" /> {t('دعوة', 'Invite')}
          </Button>
        </div>

        {showInvite && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="bg-card rounded-md p-4 border border-border shadow-card space-y-3">
            <h3 className="font-bold text-sm">{t('دعوة لاعب جديد', 'Invite New Player')}</h3>
            <Input placeholder={t('البريد الإلكتروني', 'Email')} value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder={t('الاسم بالعربية', 'Name (Arabic)')} value={inviteNameAr} onChange={e => setInviteNameAr(e.target.value)} />
              <Input placeholder={t('الاسم بالإنجليزية', 'Name (English)')} value={inviteNameEn} onChange={e => setInviteNameEn(e.target.value)} />
            </div>
            <label className="block text-xs font-bold text-muted-foreground">
              <span className="mb-1.5 block">{t('فئة البطولة', 'Tournament division')}</span>
              <select aria-label={t('فئة البطولة', 'Tournament division')} value={inviteGender} onChange={(event) => setInviteGender(event.target.value as 'male' | 'female' | '')} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                <option value="">{t('اختر الفئة', 'Select division')}</option>
                <option value="male">{t('رجال', 'Men')}</option>
                <option value="female">{t('سيدات', 'Women')}</option>
              </select>
            </label>
            <Button onClick={handleInvite} disabled={inviting || !inviteEmail || !inviteGender} className="w-full">
              {inviting ? t('جارٍ الإرسال...', 'Sending...') : t('إرسال الدعوة', 'Send Invitation')}
            </Button>
          </motion.div>
        )}

        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input placeholder={t('بحث...', 'Search...')} value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>

        <div className="flex flex-wrap gap-2">
          {(Object.keys(filterLabels) as FilterType[]).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${filter === f ? 'bg-primary text-primary-foreground' : 'bg-foreground/5 text-muted-foreground hover:bg-foreground/10'}`}>
              {t(filterLabels[f].ar, filterLabels[f].en)}
              {filter === f && f !== 'all' && <X className="w-3 h-3" />}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2" aria-label={t('تصفية حسب الفئة', 'Filter by division')}>
          {(Object.keys(genderLabels) as GenderFilter[]).map((value) => {
            const count = value === 'all' ? guests?.length ?? 0 : genderCounts[value];
            return <button key={value} type="button" onClick={() => setGenderFilter(value)} aria-pressed={genderFilter === value}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${genderFilter === value ? 'bg-primary text-primary-foreground' : 'border bg-card text-muted-foreground'}`}>
              {t(genderLabels[value].ar, genderLabels[value].en)} · {count}
            </button>;
          })}
        </div>

        <div className="space-y-2">
          {isLoading && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('جارٍ تحميل اللاعبين...', 'Loading players...')}
            </p>
          )}
          {isError && (
            <button
              type="button"
              className="w-full py-8 text-center text-sm text-destructive"
              onClick={() => void refetch()}
            >
              {t('تعذر تحميل اللاعبين. اضغط للمحاولة مجددًا.', 'Could not load players. Tap to retry.')}
            </button>
          )}
          {!isLoading && !isError && filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('لا يوجد لاعبون', 'No players found')}
            </p>
          )}
          {filtered.map(guest => (
            <GuestRow
              key={guest.id}
              guest={guest}
              t={t}
              recoveryBusy={recoveryBusy}
              onChangeGender={changeGender}
              onRecovery={runRecovery}
            />
          ))}
          {hasNextPage && (
            <div ref={sentinelRef} className="h-10 flex items-center justify-center text-xs text-muted-foreground">
              {t('جارٍ التحميل...', 'Loading...')}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {recoveryResult && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4"
            onClick={() => setRecoveryResult(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-card rounded-md border border-border shadow-xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {recoveryResult.label}
                  </p>
                  <p className="text-sm font-semibold">{recoveryResult.fullName}</p>
                  <p className="text-xs text-muted-foreground">{recoveryResult.email}</p>
                </div>
                <button onClick={() => setRecoveryResult(null)} className="p-1 rounded-full hover:bg-foreground/5">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-foreground/5 rounded-md p-3 break-all font-mono text-sm">
                {recoveryResult.value}
              </div>
              {recoveryResult.expires && (
                <p className="text-xs text-muted-foreground">{recoveryResult.expires}</p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => copyText(recoveryResult.value)} variant="outline" className="w-full">
                  <Copy className="w-4 h-4 mr-1" /> {t('نسخ', 'Copy')}
                </Button>
                <Button onClick={() => shareVia(recoveryResult, 'whatsapp')} variant="outline" className="w-full">
                  <MessageCircle className="w-4 h-4 mr-1" /> WhatsApp
                </Button>
                <Button onClick={() => shareVia(recoveryResult, 'teams')} variant="outline" className="w-full">
                  <Send className="w-4 h-4 mr-1" /> Teams
                </Button>
                <Button onClick={() => shareVia(recoveryResult, 'email')} variant="outline" className="w-full">
                  <Send className="w-4 h-4 mr-1" /> {t('بريد', 'Email')}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground text-center">
                {t('لا تشارك هذه المعلومة إلا مع صاحب الحساب.', 'Only share with the account owner.')}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AdminLayout>
  );
};

export default AdminGuests;
