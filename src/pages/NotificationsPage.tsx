import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import { ChevronLeft, Bell, AlertTriangle, Info, Clock, CheckCheck, BellOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from '@/hooks/use-toast';
import InstallAppSheet from '@/components/InstallAppSheet';
import PushNotificationSettings from '@/components/PushNotificationSettings';

const typeIcon: Record<string, React.FC<{ className?: string }>> = {
  info: Info,
  reminder: Clock,
  alert: AlertTriangle,
  update: Bell,
};

const linkify = (text: string) => {
  const parts = text.split(/(https?:\/\/[^\s<>"')]+)/g);
  return parts.map((p, i) =>
    /^https?:\/\//.test(p)
      ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-primary underline break-all">{p}</a>
      : <React.Fragment key={i}>{p}</React.Fragment>
  );
};

const dayLabel = (d: Date, lang: string, t: (a: string, e: string) => string) => {
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (startOf(now) - startOf(d)) / 86400000;
  if (diff === 0) return t('اليوم', 'Today');
  if (diff === 1) return t('أمس', 'Yesterday');
  if (diff < 7) return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { weekday: 'long' });
  return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { month: 'short', day: 'numeric' });
};

const NotificationsPage: React.FC = () => {
  const { t, lang, dir } = useLanguage();
  const navigate = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [installOpen, setInstallOpen] = useState(false);

  const { data: notifications, isLoading } = useQuery({
    queryKey: ['notifications_list'],
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: readIds } = useQuery({
    queryKey: ['my_reads', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('notification_reads').select('notification_id').eq('user_id', user!.id);
      if (error) throw error;
      return new Set((data || []).map(r => r.notification_id));
    },
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      if (readIds?.has(id)) return;
      await supabase.from('notification_reads').insert({ user_id: user!.id, notification_id: id });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my_reads'] }),
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      if (!user || !notifications) return;
      const unread = notifications.filter(n => !readIds?.has(n.id));
      if (unread.length === 0) return;
      await supabase.from('notification_reads').insert(unread.map(n => ({ user_id: user.id, notification_id: n.id })));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my_reads'] });
      toast({ title: t('تم تحديد الكل كمقروء', 'All marked as read') });
    },
  });

  const groups = useMemo(() => {
    const g: Record<string, typeof notifications> = {};
    (notifications || []).forEach((n) => {
      const key = dayLabel(new Date(n.created_at), lang, t);
      (g[key] ||= [] as any).push(n);
    });
    return g;
  }, [notifications, lang, t]);

  const unreadCount = (notifications || []).filter(n => !readIds?.has(n.id)).length;

  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="px-4 safe-top pb-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/home')} className="p-2 rounded-full bg-foreground/5">
            <ChevronLeft className={`w-5 h-5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">{t('الإشعارات', 'Notifications')}</h1>
            {unreadCount > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {unreadCount} {t('غير مقروء', unreadCount === 1 ? 'unread' : 'unread')}
              </p>
            )}
          </div>
          {unreadCount > 0 && (
            <button onClick={() => markAllRead.mutate()} disabled={markAllRead.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-bold">
              <CheckCheck className="w-3.5 h-3.5" /> {t('قراءة الكل', 'Mark all read')}
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pb-4">
        <PushNotificationSettings onInstallRequest={() => setInstallOpen(true)} />
      </div>

      {isLoading && (
        <div className="px-4 space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-card rounded-md p-4 border border-border animate-pulse flex gap-3">
              <div className="w-10 h-10 rounded-md bg-foreground/10" />
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-foreground/10 rounded w-2/3" />
                <div className="h-2 bg-foreground/10 rounded w-full" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!isLoading && (!notifications || notifications.length === 0) && (
        <div className="px-6 py-16 text-center">
          <div className="w-20 h-20 rounded-lg bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <BellOff className="w-9 h-9 text-primary/70" />
          </div>
          <p className="font-black text-lg mb-1">{t('كل شيء تحت السيطرة', "You're all caught up")}</p>
          <p className="text-sm text-muted-foreground max-w-xs mx-auto">
            {t('سنخبرك فور بدء مباراة أو صدور نتيجة أو تلقي دعوة فريق.', "We'll ping you the moment a match kicks off, a result posts, or a team invites you.")}
          </p>
        </div>
      )}

      <div className="px-4 space-y-6">
        {Object.entries(groups).map(([day, items]) => (
          <section key={day} className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground px-1">{day}</p>
            <div className="space-y-2">
              {items!.map((n, i) => {
                const Icon = typeIcon[n.type] || Bell;
                const isRead = readIds?.has(n.id) ?? false;
                return (
                  <motion.div
                    key={n.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    onClick={() => !isRead && user && markRead.mutate(n.id)}
                    className={`bg-card rounded-md p-3.5 shadow-card border flex items-start gap-3 cursor-pointer ${isRead ? 'border-border' : 'border-primary/25'}`}
                  >
                    <div className={`w-10 h-10 rounded-md flex items-center justify-center flex-shrink-0 ${n.type === 'alert' ? 'bg-destructive/10' : 'bg-primary/10'}`}>
                      <Icon className={`w-5 h-5 ${n.type === 'alert' ? 'text-destructive' : 'text-primary'}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sm">{t(n.title_ar, n.title_en)}</h3>
                        {!isRead && <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{linkify(t(n.body_ar || '', n.body_en || ''))}</p>
                      <p className="text-[10px] text-muted-foreground/60 mt-1.5">
                        {new Date(n.created_at).toLocaleTimeString(dir === 'rtl' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <BottomNav />
      <InstallAppSheet open={installOpen} onClose={() => setInstallOpen(false)} />
    </div>
  );
};

export default NotificationsPage;
