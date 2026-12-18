import React from 'react';
import { TAGLINE_AR, TAGLINE_EN } from '@/config/app';
import { motion } from 'framer-motion';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/AdminLayout';
import { Users, Trophy, CalendarCheck, Bell, TrendingUp, Play } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string | number; sub?: string; accent?: boolean; onClick?: () => void }> = ({ icon, label, value, sub, accent, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={`text-start w-full rounded-md p-4 border shadow-card transition-transform ${onClick ? 'hover:scale-[1.02] hover:shadow-lg cursor-pointer active:scale-[0.99]' : 'cursor-default'} ${accent ? ' text-ink border-transparent' : 'bg-card border-border'}`}
  >
    <div className="flex items-center gap-2 mb-2">
      {icon}
      <span className={`text-xs font-medium ${accent ? 'text-ink/80' : 'text-muted-foreground'}`}>{label}</span>
    </div>
    <p className="text-2xl font-black">{value}</p>
    {sub && <p className={`text-xs mt-1 ${accent ? 'text-ink/70' : 'text-muted-foreground'}`}>{sub}</p>}
  </button>
);

const AdminDashboard: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const { data: profileStats } = useQuery({
    queryKey: ['admin_profile_stats'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_roster_counts', {});
      if (error) throw error;
      const counts = data as { total: number; activated: number };
      return { total: counts.total, activated: counts.activated };
    },
  });

  const { data: tournamentStats } = useQuery({
    queryKey: ['admin_tournament_stats'],
    queryFn: async () => {
      const now = new Date().toISOString();
      const results = await Promise.all([
        supabase.from('tournaments').select('id', { count: 'exact', head: true }),
        supabase.from('tournaments').select('id', { count: 'exact', head: true }).eq('registration_open', true).eq('roster_locked', false).eq('status', 'upcoming').or(`registration_deadline.is.null,registration_deadline.gt.${now}`),
        supabase.from('tournaments').select('id', { count: 'exact', head: true }).eq('status', 'in_progress'),
      ]);
      results.forEach(r => { if (r.error) throw r.error; });
      return { total: results[0].count ?? 0, open: results[1].count ?? 0, inProgress: results[2].count ?? 0 };
    },
  });

  const { data: matchStats } = useQuery({
    queryKey: ['admin_match_stats'],
    queryFn: async () => {
      const results = await Promise.all([
        supabase.from('tournament_matches').select('id', {count:'exact',head:true}),
        supabase.from('tournament_matches').select('id', {count:'exact',head:true}).eq('status','live'),
        supabase.from('tournament_matches').select('id', {count:'exact',head:true}).eq('status','scheduled'),
      ]);
      results.forEach(r => { if (r.error) throw r.error; });
      return { total: results[0].count ?? 0, live: results[1].count ?? 0, scheduled: results[2].count ?? 0 };
    },
  });

  const { data: notifCount } = useQuery({
    queryKey: ['admin_notif_count'],
    queryFn: async () => {
      const { count } = await supabase.from('notifications').select('*', { count: 'exact', head: true });
      return count || 0;
    },
  });

  const ps = profileStats || { total: 0, activated: 0 };
  const ts = tournamentStats || { total: 0, open: 0, inProgress: 0 };
  const ms = matchStats || { total: 0, live: 0, scheduled: 0 };

  const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
  const item = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } };

  return (
    <AdminLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div>
          <h1 className="text-xl font-bold">{t('نظرة عامة', 'Overview')}</h1>
          <p className="text-sm text-muted-foreground">{t(TAGLINE_AR, TAGLINE_EN)}</p>
        </div>

        <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/tournaments')} icon={<Trophy className="w-4 h-4" />} label={t('البطولات', 'Tournaments')} value={ts.total} sub={`${ts.open} ${t('تسجيل مفتوح', 'open')}`} accent />
          </motion.div>
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/tournaments')} icon={<Play className="w-4 h-4 text-status-live" />} label={t('مباريات مباشرة', 'Live matches')} value={ms.live} sub={`${ms.scheduled} ${t('مجدولة', 'scheduled')}`} />
          </motion.div>
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/guests')} icon={<Users className="w-4 h-4 text-primary" />} label={t('اللاعبون', 'Players')} value={ps.total} sub={`${ps.activated} ${t('مفعّل', 'activated')}`} />
          </motion.div>
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/guests?filter=activated')} icon={<TrendingUp className="w-4 h-4 text-primary" />} label={t('نسبة التفعيل', 'Activation')} value={ps.total > 0 ? `${Math.round((ps.activated / ps.total) * 100)}%` : '0%'} />
          </motion.div>
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/tournaments')} icon={<CalendarCheck className="w-4 h-4 text-primary" />} label={t('البطولات الجارية', 'In progress')} value={ts.inProgress} />
          </motion.div>
          <motion.div variants={item}>
            <StatCard onClick={() => navigate('/admin/notifications')} icon={<Bell className="w-4 h-4 text-primary" />} label={t('الإشعارات المرسلة', 'Notifications')} value={notifCount || 0} />
          </motion.div>
        </motion.div>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
