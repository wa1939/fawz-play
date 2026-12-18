import React, { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from '@/hooks/use-toast';
import { Award } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

interface Props { playerId: string; sportId: string; position?: string | null; }

const EndorsementButton: React.FC<Props> = ({ playerId, sportId, position }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  if (!user || user.id === playerId) return null;

  const endorse = async () => {
    setBusy(true);
    const { error } = await supabase.from('player_endorsements').insert({
      endorser_id: user.id, player_id: playerId, sport_id: sportId, position: position || null,
    });
    setBusy(false);
    if (error) {
      if (error.code === '23505') { toast({ title: t('لقد أوصيت بالفعل', 'You\'ve already endorsed') }); return; }
      return toast({ title: t('تعذر التوصية', 'Could not endorse'), description: error.message, variant: 'destructive' });
    }
    toast({ title: t('تم! شكراً لتوصيتك', 'Endorsed — thanks!') });
    qc.invalidateQueries({ queryKey: ['player_endorsements', playerId] });
  };

  return (
    <button onClick={endorse} disabled={busy}
      className="px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-500 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-500/20 disabled:opacity-50">
      <Award className="w-3.5 h-3.5" /> {t('أوصي به', 'Endorse')}
    </button>
  );
};

export default EndorsementButton;
