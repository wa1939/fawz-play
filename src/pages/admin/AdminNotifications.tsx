import React, { useState } from 'react';
import { APP_TIMEZONE } from '@/config/app';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/AdminLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useQuery } from '@tanstack/react-query';
import { Bell, Send, AlertTriangle, Info, Clock, Megaphone, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const AdminNotifications: React.FC = () => {
  const { t, lang } = useLanguage();
  const [page, setPage] = useState(0);
  const { user } = useAuth();
  const qc = useQueryClient();
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [type, setType] = useState<string>('info');
  const [priority, setPriority] = useState<string>('normal');

  const { data: notifications, isPending, isError, refetch } = useQuery({
    queryKey: ['admin_notifications', page],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false }).range(page * 30, page * 30 + 29);
      if (error) throw error;
      return data;
    },
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('notifications').insert({
        title_ar: titleAr.trim(),
        title_en: titleEn.trim(),
        body_ar: bodyAr || null,
        body_en: bodyEn || null,
        type,
        priority,
        sent_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin_notifications'] });
      setTitleAr('');
      setTitleEn('');
      setBodyAr('');
      setBodyEn('');
      toast.success(t('تم إرسال الإشعار', 'Notification sent'));
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('notifications').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin_notifications'] });
      toast.success(t('تم الحذف', 'Deleted'));
    },
    onError: () => toast.error(t('تعذر الحذف، حاول مرة أخرى', 'Could not delete. Try again.')),
  });

  const getIcon = (t: string) => {
    if (t === 'alert') return <AlertTriangle className="w-3.5 h-3.5" />;
    if (t === 'reminder') return <Clock className="w-3.5 h-3.5" />;
    return <Info className="w-3.5 h-3.5" />;
  };

  return (
    <AdminLayout>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Megaphone className="w-6 h-6 text-primary" />
          <h1 className="text-xl font-bold">{t('الإشعارات والإعلانات', 'Notifications & Announcements')}</h1>
        </div>

        {/* Compose */}
        <div className="bg-card rounded-md p-4 border-2 border-primary/20 shadow-elevated space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Send className="w-4 h-4 text-primary" />
            {t('إرسال إشعار جديد', 'Send New Notification')}
          </h3>
          <div className="grid sm:grid-cols-2 gap-2">
            <Input placeholder={t('العنوان بالعربية', 'Title (Arabic)')} value={titleAr} onChange={e => setTitleAr(e.target.value)} />
            <Input placeholder={t('العنوان بالإنجليزية', 'Title (English)')} value={titleEn} onChange={e => setTitleEn(e.target.value)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <Textarea placeholder={t('التفاصيل بالعربية', 'Body (Arabic)')} value={bodyAr} onChange={e => setBodyAr(e.target.value)} rows={2} />
            <Textarea placeholder={t('التفاصيل بالإنجليزية', 'Body (English)')} value={bodyEn} onChange={e => setBodyEn(e.target.value)} rows={2} />
          </div>
          <div className="flex gap-2">
            <select value={type} onChange={e => setType(e.target.value)}
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm">
              <option value="info">ℹ️ Info</option>
              <option value="reminder">⏰ Reminder</option>
              <option value="alert">🚨 Alert</option>
              <option value="update">📢 Update</option>
            </select>
            <select value={priority} onChange={e => setPriority(e.target.value)}
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm">
              <option value="normal">{t('عادي', 'Normal')}</option>
              <option value="high">{t('عالي', 'High Priority')}</option>
            </select>
          </div>
          <Button onClick={() => { if (window.confirm(t("إرسال هذا الإعلان للجميع؟", "Send this announcement to everyone?"))) sendMutation.mutate(); }} disabled={!titleAr.trim() || !titleEn.trim() || sendMutation.isPending} className="w-full bg-primary text-primary-foreground">
            <Send className="w-4 h-4 mr-1" />
            {sendMutation.isPending ? t('جارٍ الإرسال...', 'Sending...') : t('إرسال للجميع', 'Send to All')}
          </Button>
        </div>

        {isPending && <p role="status">{t('جارٍ التحميل…','Loading…')}</p>}
        {isError && <Button variant="outline" onClick={() => refetch()}>{t('تعذر التحميل — أعد المحاولة','Could not load — retry')}</Button>}
        <div className="flex gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage(p => p-1)}>{t('السابق','Previous')}</Button><Button variant="outline" disabled={!notifications || notifications.length < 30} onClick={() => setPage(p => p+1)}>{t('التالي','Next')}</Button></div>
        {/* History */}
        <h3 className="font-bold text-sm">{t('السابقة', 'Previous')} ({notifications?.length || 0})</h3>
        <div className="space-y-2">
          {notifications?.map(notif => (
            <div key={notif.id} className="bg-card rounded-md p-3 border border-border shadow-card flex items-start gap-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${notif.priority === 'high' ? 'bg-destructive text-primary-foreground' : 'bg-primary/10 text-primary'}`}>
                {getIcon(notif.type)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{lang === 'ar' ? notif.title_ar : notif.title_en}</p>
                <p className="text-xs text-muted-foreground truncate">{lang === 'ar' ? notif.body_ar : notif.body_en}</p>
                <p className="text-[10px] text-muted-foreground/60 mt-1">
                  {new Date(notif.created_at).toLocaleString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: APP_TIMEZONE })}
                </p>
              </div>
              <Button aria-label={t("حذف الإشعار", "Delete notification")} variant="ghost" size="icon" disabled={deleteMutation.isPending} onClick={() => { if (window.confirm(t("حذف هذا الإعلان؟", "Delete this announcement?"))) deleteMutation.mutate(notif.id); }}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminNotifications;
