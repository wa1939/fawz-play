import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from '@/hooks/use-toast';
import { Users, Eye, Star, XCircle } from 'lucide-react';

type Status = 'playing' | 'going' | 'interested' | 'declined';

const OPTIONS: { key: Status; icon: any; ar: string; en: string }[] = [
  { key: 'going',      icon: Users, ar: 'سأحضر', en: 'Going' },
  { key: 'interested', icon: Star,  ar: 'مهتم',  en: 'Interested' },
  { key: 'declined',   icon: XCircle, ar: 'لن أحضر', en: 'Can\'t make it' },
];

const AttendanceButtons: React.FC<{ matchId: string; compact?: boolean }> = ({ matchId, compact = false }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const qc = useQueryClient();

  const { data: rsvps } = useQuery({
    queryKey: ['match_rsvps', matchId],
    queryFn: async () => {
      const { data, error } = await supabase.from('match_rsvps').select('id, user_id, status').eq('match_id', matchId);
      if (error) throw error;
      return data || [];
    },
  });

  const mine = rsvps?.find((r: any) => r.user_id === user?.id);
  const counts = {
    going: rsvps?.filter((r: any) => r.status === 'going').length || 0,
    interested: rsvps?.filter((r: any) => r.status === 'interested').length || 0,
  };

  const setStatus = async (status: Status) => {
    if (!user) return;
    const { error } = await supabase.from('match_rsvps').upsert(
      { match_id: matchId, user_id: user.id, status },
      { onConflict: 'match_id,user_id' },
    );
    if (error) return toast({ title: t('تعذر التحديث', 'Could not update'), description: error.message, variant: 'destructive' });
    qc.invalidateQueries({ queryKey: ['match_rsvps', matchId] });
    toast({ title: status === 'going' ? t('سنراك هناك!', 'See you there!') : status === 'interested' ? t('تم', 'Noted') : t('حسناً', 'Ok') });
  };

  return (
    <div className="space-y-2">
      {!compact && (
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Users className="w-3 h-3" /> <span className="font-bold text-foreground tabular-nums">{counts.going}</span> {t('قادم', 'going')}</span>
          <span className="flex items-center gap-1"><Star className="w-3 h-3" /> <span className="font-bold text-foreground tabular-nums">{counts.interested}</span> {t('مهتم', 'interested')}</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => {
          const active = mine?.status === o.key;
          const Icon = o.icon;
          return (
            <button
              key={o.key}
              onClick={() => setStatus(o.key)}
              className={`py-2 rounded-md text-xs font-bold flex flex-col items-center gap-1 border transition-colors ${ active ? 'bg-primary text-primary-foreground border-primary ' : 'bg-muted text-muted-foreground border-transparent hover:text-foreground' }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t(o.ar, o.en)}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default AttendanceButtons;
