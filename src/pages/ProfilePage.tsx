import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import BottomNav from '@/components/BottomNav';
import QRBadge from '@/components/QRBadge';
import PlayerSportProfileEditor from '@/components/player/PlayerSportProfileEditor';
import PlayerSportProfileCard from '@/components/player/PlayerSportProfileCard';
import InstallAppSheet from '@/components/InstallAppSheet';
import { ChevronLeft, LogOut, Download, Bell, Languages, Edit3, ChevronDown, Inbox } from 'lucide-react';
import { bilingual } from '@/lib/format';
import { toast } from '@/hooks/use-toast';
import { createRegistrationCommands } from '@/features/tournament/api/registrationCommands';
import { getTournamentErrorMessage } from '@/features/tournament/api/errors';

const ProfilePage: React.FC = () => {
  const { t, dir, lang, toggleLanguage } = useLanguage();
  const { user, profile, signOut, refreshProfile } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [openSportId, setOpenSportId] = useState<string | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameAr, setNameAr] = useState(profile?.full_name_ar || '');
  const [nameEn, setNameEn] = useState(profile?.full_name_en || '');
  const registrationCommands = React.useMemo(() => createRegistrationCommands(supabase), []);

  const { data: sports } = useQuery({
    queryKey: ['sports_list'],
    queryFn: async () => {
      const { data } = await supabase.from('sports').select('*').order('sort_order');
      return data || [];
    },
  });

  const { data: mySportProfiles } = useQuery({
    queryKey: ['my_sport_profiles', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from('player_sport_profiles').select('*').eq('user_id', user!.id);
      return data || [];
    },
  });

  const { data: myInvites } = useQuery({
    queryKey: ['my_invites', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from('team_invites')
        .select('*, team:tournament_teams(name), tournament:tournaments(name_ar, name_en)')
        .eq('player_id', user!.id).eq('status', 'pending').order('created_at', { ascending: false });
      return data || [];
    },
  });

  const { data: myRegistrations } = useQuery({
    queryKey: ['my_regs', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from('tournament_participants')
        .select('id, is_free_agent, team:tournament_teams(id, name), tournament:tournaments(id, name_ar, name_en, sport:sports(name_ar, name_en, key))')
        .eq('user_id', user!.id);
      return data || [];
    },
  });

  const displayName = bilingual(profile?.full_name_ar, profile?.full_name_en, lang, user?.email || '');

  const saveName = async () => {
    if (!user) return;
    const { error } = await supabase.from('profiles').update({ full_name_ar: nameAr || null, full_name_en: nameEn || null }).eq('id', user.id);
    if (error) return toast({ title: t('تعذر الحفظ', 'Save failed'), description: error.message, variant: 'destructive' });
    await refreshProfile();
    toast({ title: t('تم', 'Saved') });
    setEditingName(false);
  };

  const respondInvite = async (inviteId: string, accept: boolean) => {
    try {
      if (accept) await registrationCommands.acceptTeamInvite({ inviteId });
      else await registrationCommands.declineTeamInvite({ inviteId, reason: 'player_declined' });
      toast({ title: accept ? t('انضممت للفريق!', 'You joined the team!') : t('تم الرفض', 'Declined') });
      qc.invalidateQueries({ queryKey: ['my_invites', user?.id] });
      qc.invalidateQueries({ queryKey: ['my_regs', user?.id] });
    } catch (error) {
      toast({ title: t('تعذر', 'Failed'), description: getTournamentErrorMessage(error, lang), variant: 'destructive' });
    }
  };

  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="px-4 safe-top pb-3 flex items-center gap-3">
        <button onClick={() => nav(-1)} className="p-2 -ms-2 rounded-full bg-foreground/5">
          <ChevronLeft className={`w-5 h-5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
        </button>
        <h1 className="text-xl font-bold">{t('ملفي', 'My profile')}</h1>
      </div>

      <div className="px-4 space-y-4">
        {/* Header card */}
        <div className="bg-card rounded-md border border-border shadow-card p-4 flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xl font-black overflow-hidden flex-shrink-0">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" /> : (displayName?.[0] || 'U')}
          </div>
          <div className="flex-1 min-w-0">
            {editingName ? (
              <div className="space-y-2">
                <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Name (English)" className="w-full px-3 py-1.5 rounded-lg bg-muted text-sm" />
                <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} placeholder="الاسم (عربي)" dir="rtl" className="w-full px-3 py-1.5 rounded-lg bg-muted text-sm" />
                <div className="flex gap-2">
                  <button onClick={saveName} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold">{t('حفظ', 'Save')}</button>
                  <button onClick={() => setEditingName(false)} className="px-3 py-1.5 rounded-lg bg-muted text-xs font-bold">{t('إلغاء', 'Cancel')}</button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-lg font-black" dir="auto">{displayName}</p>
                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                <button onClick={() => setEditingName(true)} className="mt-1 text-[11px] text-primary font-bold inline-flex items-center gap-1">
                  <Edit3 className="w-3 h-3" /> {t('تعديل الاسم', 'Edit name')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pending invites */}
        {myInvites && myInvites.length > 0 && (
          <div className="bg-primary/10 rounded-md border-2 border-primary/30 p-4 space-y-3">
            <h3 className="text-sm font-black flex items-center gap-2"><Inbox className="w-4 h-4" /> {t('دعوات فريق', 'Team invites')} · {myInvites.length}</h3>
            {myInvites.map((inv: any) => (
              <div key={inv.id} className="bg-card rounded-md p-3 border border-border">
                <p className="text-sm font-bold" dir="auto">{inv.team?.name}</p>
                <p className="text-xs text-muted-foreground" dir="auto">{bilingual(inv.tournament?.name_ar, inv.tournament?.name_en, lang)}</p>
                {inv.message && <p className="text-xs mt-1 italic text-muted-foreground" dir="auto">"{inv.message}"</p>}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button onClick={() => respondInvite(inv.id, true)} className="py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold">{t('قبول', 'Accept')}</button>
                  <button onClick={() => respondInvite(inv.id, false)} className="py-2 rounded-lg bg-muted text-xs font-bold">{t('رفض', 'Decline')}</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* QR badge */}
        {user && <QRBadge name={displayName} />}

        {/* My Sports */}
        <div>
          <h3 className="text-sm font-black px-1 mb-2">{t('رياضاتي', 'My sports')}</h3>
          <div className="space-y-2">
            {(sports || []).filter((sport: any) => sport.key !== 'bowling').map((sport: any) => {
              const myProfile = (mySportProfiles || []).find((p: any) => p.sport_id === sport.id);
              const sportName = bilingual(sport.name_ar, sport.name_en, lang);
              const open = openSportId === sport.id;
              return (
                <div key={sport.id} className="bg-card rounded-md border border-border shadow-card overflow-hidden">
                  <button
                    onClick={() => setOpenSportId(open ? null : sport.id)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-start"
                  >
                    <span className="text-2xl">{sport.icon === 'trophy' ? '🏆' : sport.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm" dir="auto">{sportName}</p>
                      {myProfile ? (
                        <p className="text-[11px] text-muted-foreground">
                          {t('محفوظ', 'Saved')}{sport.key === 'football' && myProfile.looking_for_team ? ` · ${t('متاح للفرق', 'Available to teams')}` : ''}
                        </p>
                      ) : (
                        <p className="text-[11px] text-primary font-semibold">{t('أضف مركزك ومستواك', 'Add position & skill')}</p>
                      )}
                    </div>
                    <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="px-4 pb-4 border-t border-border pt-4">
                      {myProfile && (
                        <div className="mb-3">
                          <PlayerSportProfileCard profile={myProfile} sportKey={sport.key} sportName={sportName} lang={lang} />
                        </div>
                      )}
                      <PlayerSportProfileEditor sportId={sport.id} sportKey={sport.key} onSaved={() => setOpenSportId(null)} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Registrations */}
        {myRegistrations && myRegistrations.length > 0 && (
          <div>
            <h3 className="text-sm font-black px-1 mb-2">{t('تسجيلاتي', 'My registrations')}</h3>
            <div className="space-y-2">
              {myRegistrations.map((r: any) => (
                <motion.button
                  key={r.id}
                  onClick={() => r.tournament?.id && nav(`/tournaments/${r.tournament.id}`)}
                  whileTap={{ scale: 0.98 }}
                  className="w-full bg-card rounded-md border border-border shadow-card p-3 text-start"
                >
                  <p className="text-sm font-bold" dir="auto">{bilingual(r.tournament?.name_ar, r.tournament?.name_en, lang)}</p>
                  <p className="text-[11px] text-muted-foreground" dir="auto">
                    {bilingual(r.tournament?.sport?.name_ar, r.tournament?.sport?.name_en, lang)}
                    {r.team ? ` · ${r.team.name}` : r.is_free_agent ? ` · ${t('لاعب حر', 'Free agent')}` : ''}
                  </p>
                </motion.button>
              ))}
            </div>
          </div>
        )}

        {/* Preferences */}
        <div>
          <h3 className="text-sm font-black px-1 mb-2">{t('التفضيلات', 'Preferences')}</h3>
          <div className="bg-card rounded-md border border-border shadow-card divide-y divide-border">
            <button onClick={() => toggleLanguage()} className="w-full px-4 py-3 flex items-center gap-3 text-start">
              <Languages className="w-5 h-5 text-primary" />
              <div className="flex-1"><p className="text-sm font-bold">{t('اللغة', 'Language')}</p><p className="text-[11px] text-muted-foreground">{lang === 'ar' ? 'العربية' : 'English'}</p></div>
              <span className="text-[11px] text-primary font-bold">{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            <button onClick={() => setInstallOpen(true)} className="w-full px-4 py-3 flex items-center gap-3 text-start">
              <Download className="w-5 h-5 text-primary" />
              <div className="flex-1"><p className="text-sm font-bold">{t('تثبيت التطبيق', 'Install as app')}</p><p className="text-[11px] text-muted-foreground">{t('على iOS / Android / Desktop', 'iOS / Android / Desktop')}</p></div>
            </button>
            <button onClick={() => nav('/notifications')} className="w-full px-4 py-3 flex items-center gap-3 text-start">
              <Bell className="w-5 h-5 text-primary" />
              <div className="flex-1">
                <p className="text-sm font-bold">{t('الإشعارات', 'Notifications')}</p>
                <p className="text-[11px] text-muted-foreground">{t('إعدادات إشعارات الجهاز وسجل التحديثات', 'Push settings and update history')}</p>
              </div>
            </button>
          </div>
        </div>

        <button onClick={async () => { await signOut(); nav('/'); }} className="w-full py-3 rounded-md bg-destructive/10 text-destructive font-bold text-sm flex items-center justify-center gap-2">
          <LogOut className="w-4 h-4" /> {t('تسجيل الخروج', 'Sign out')}
        </button>
      </div>

      <InstallAppSheet open={installOpen} onClose={() => setInstallOpen(false)} />
      <BottomNav />
    </div>
  );
};

export default ProfilePage;
