import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import BottomNav from '@/components/BottomNav';
import PlayerSportProfileCard from '@/components/player/PlayerSportProfileCard';
import EndorsementButton from '@/components/player/EndorsementButton';
import { ChevronLeft, Trophy, Award } from 'lucide-react';
import { bilingual } from '@/lib/format';

const PlayerProfilePage: React.FC = () => {
  const { id: playerId } = useParams<{ id: string }>();
  const { t, dir, lang } = useLanguage();
  const nav = useNavigate();
  const { user } = useAuth();

  const { data: profile } = useQuery({
    queryKey: ['public_profile', playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const { data } = await (supabase as any).from('profiles_public').select('id, full_name_ar, full_name_en, avatar_url').eq('id', playerId!).single();
      return data;
    },
  });

  const { data: sportProfiles } = useQuery({
    queryKey: ['player_sport_profiles', playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const { data } = await supabase.from('player_sport_profiles')
        .select('*, sport:sports(id, key, name_ar, name_en)')
        .eq('user_id', playerId!);
      return data || [];
    },
  });

  const { data: endorsements } = useQuery({
    queryKey: ['player_endorsements', playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const { data } = await supabase.from('player_endorsements').select('sport_id, position').eq('player_id', playerId!);
      return data || [];
    },
  });

  const { data: record } = useQuery({
    queryKey: ['player_record', playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const { data: parts } = await supabase.from('tournament_participants')
        .select('team_id, tournament:tournaments(id, name_ar, name_en, status, sport:sports(name_ar, name_en, key))')
        .eq('user_id', playerId!);
      return parts || [];
    },
  });

  if (!profile) return null;
  const name = bilingual(profile.full_name_ar, profile.full_name_en, lang, 'Player');
  const isMe = user?.id === playerId;

  const endorsementsBySport: Record<string, number> = {};
  (endorsements || []).forEach((e: any) => { endorsementsBySport[e.sport_id] = (endorsementsBySport[e.sport_id] || 0) + 1; });

  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="px-4 safe-top pb-3 flex items-center gap-3">
        <button onClick={() => nav(-1)} className="p-2 -ms-2 rounded-full bg-foreground/5">
          <ChevronLeft className={`w-5 h-5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
        </button>
        <h1 className="text-xl font-bold">{t('لاعب', 'Player')}</h1>
      </div>

      <div className="px-4 space-y-4">
        <div className="bg-card rounded-md border border-border shadow-card p-4 flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xl font-black overflow-hidden">
            {profile.avatar_url ? <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" /> : name[0]}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-lg font-black" dir="auto">{name}</p>
            {(endorsements?.length ?? 0) > 0 && (
              <p className="text-xs text-amber-500 font-bold flex items-center gap-1 mt-1"><Award className="w-3 h-3" /> {endorsements!.length} {t('توصية', 'endorsements')}</p>
            )}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-black px-1 mb-2">{t('الرياضات', 'Sports')}</h3>
          {(sportProfiles || []).length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">{t('لم يضف اللاعب رياضاته بعد', 'This player hasn\'t added any sports yet')}</p>
          ) : (
            <div className="space-y-2">
              {sportProfiles!.map((sp: any) => (
                <div key={sp.id} className="space-y-2">
                  <PlayerSportProfileCard
                    profile={sp}
                    sportKey={sp.sport?.key}
                    sportName={bilingual(sp.sport?.name_ar, sp.sport?.name_en, lang)}
                    lang={lang}
                    endorsements={endorsementsBySport[sp.sport_id] || 0}
                  />
                  {!isMe && <div className="flex justify-end"><EndorsementButton playerId={playerId!} sportId={sp.sport_id} position={sp.position} /></div>}
                </div>
              ))}
            </div>
          )}
        </div>

        {(record || []).length > 0 && (
          <div>
            <h3 className="text-sm font-black px-1 mb-2">{t('السجل', 'Record')}</h3>
            <div className="space-y-2">
              {record!.map((r: any, i: number) => (
                <button key={i} onClick={() => r.tournament?.id && nav(`/tournaments/${r.tournament.id}`)}
                  className="w-full bg-card rounded-md border border-border shadow-card p-3 text-start flex items-center gap-3">
                  <Trophy className="w-5 h-5 text-primary flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold truncate" dir="auto">{bilingual(r.tournament?.name_ar, r.tournament?.name_en, lang)}</p>
                    <p className="text-[11px] text-muted-foreground" dir="auto">{bilingual(r.tournament?.sport?.name_ar, r.tournament?.sport?.name_en, lang)}</p>
                  </div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">{r.tournament?.status}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <BottomNav />
    </div>
  );
};

export default PlayerProfilePage;
