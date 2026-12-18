import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { POSITIONS, SKILL_LEVELS, AVAILABILITY_OPTIONS } from '@/lib/positions';
import { toast } from '@/hooks/use-toast';
import { Check } from 'lucide-react';

interface Props {
  sportId: string;
  sportKey: string;
  onSaved?: () => void;
}

const PlayerSportProfileEditor: React.FC<Props> = ({ sportId, sportKey, onSaved }) => {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const qc = useQueryClient();
  const positions = POSITIONS[sportKey] || [];
  const supportsFreeMarket = sportKey === 'football';
  const [form, setForm] = useState({
    position: '',
    secondary_position: '',
    skill_level: 3,
    years_playing: 0,
    availability: [] as string[],
    bio: '',
    looking_for_team: false,
  });
  const [saving, setSaving] = useState(false);

  const {
    data: existing,
    isPending: profilePending,
    isError: profileError,
    isFetching: profileFetching,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ['player_sport_profile', user?.id, sportId],
    enabled: !!user && !!sportId,
    queryFn: async () => {
      const { data, error } = await supabase.from('player_sport_profiles').select('*').eq('user_id', user!.id).eq('sport_id', sportId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (existing) {
      setForm({
        position: existing.position || '',
        secondary_position: existing.secondary_position || '',
        skill_level: existing.skill_level || 3,
        years_playing: existing.years_playing || 0,
        availability: existing.availability || [],
        bio: existing.bio || '',
        looking_for_team: !!existing.looking_for_team,
      });
    }
  }, [existing]);

  const toggleAvail = (code: string) => {
    setForm((f) => ({ ...f, availability: f.availability.includes(code) ? f.availability.filter((c) => c !== code) : [...f.availability, code] }));
  };

  const save = async () => {
    if (!user || profilePending || profileError) return;
    setSaving(true);
    const payload = { user_id: user.id, sport_id: sportId, ...form, position: form.position || null, looking_for_team: supportsFreeMarket ? form.looking_for_team : false, years_playing: form.years_playing || null };
    const { error } = await supabase.from('player_sport_profiles').upsert(payload, { onConflict: 'user_id,sport_id' });
    setSaving(false);
    if (error) return toast({ title: t('تعذر الحفظ', 'Could not save'), description: error.message, variant: 'destructive' });
    toast({ title: t('تم الحفظ', 'Saved') });
    qc.invalidateQueries({ queryKey: ['player_sport_profile', user.id, sportId] });
    qc.invalidateQueries({ queryKey: ['my_sport_profiles', user.id] });
    onSaved?.();
  };

  return (
    <div className="space-y-4">
      {profileError && (
        <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p className="font-semibold">{t('تعذر تحميل ملفك الرياضي.', 'Could not load your sport profile.')}</p>
          <button type="button" disabled={profileFetching} onClick={() => void refetchProfile()}
            className="mt-2 rounded-md border border-destructive/30 px-3 py-1.5 text-xs font-bold text-destructive disabled:opacity-50">
            {t('إعادة المحاولة', 'Try again')}
          </button>
        </div>
      )}

      <div>
        <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('المركز الأساسي', 'Primary position')}</label>
        <div className="flex flex-wrap gap-1.5">
          {positions.map((p) => (
            <button key={p.code} type="button" onClick={() => setForm((f) => ({ ...f, position: p.code }))}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${form.position === p.code ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-muted-foreground border-transparent'}`}>
              {lang === 'ar' ? p.ar : p.en}
            </button>
          ))}
        </div>
      </div>

      {positions.length > 2 && (
        <div>
          <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('المركز الثانوي (اختياري)', 'Secondary position (optional)')}</label>
          <div className="flex flex-wrap gap-1.5">
            {positions.filter((p) => p.code !== form.position).map((p) => (
              <button key={p.code} type="button" onClick={() => setForm((f) => ({ ...f, secondary_position: f.secondary_position === p.code ? '' : p.code }))}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${form.secondary_position === p.code ? 'bg-primary/20 text-primary border-primary/40' : 'bg-muted text-muted-foreground border-transparent'}`}>
                {lang === 'ar' ? p.ar : p.en}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('المستوى', 'Skill level')}</label>
        <div className="grid grid-cols-5 gap-1.5">
          {SKILL_LEVELS.map((s) => (
            <button key={s.level} type="button" onClick={() => setForm((f) => ({ ...f, skill_level: s.level }))}
              className={`py-2 rounded-md text-[10px] font-bold border ${form.skill_level >= s.level ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-muted-foreground border-transparent'}`}>
              {'●'.repeat(s.level)}<br />{lang === 'ar' ? s.ar : s.en}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('سنوات الخبرة', 'Years playing')}</label>
          <input type="number" min={0} max={40} value={form.years_playing}
            onChange={(e) => setForm((f) => ({ ...f, years_playing: parseInt(e.target.value) || 0 }))}
            className="w-full px-3 py-2 rounded-md bg-muted border border-transparent focus:border-primary focus:outline-none text-sm" />
        </div>
      </div>

      <div>
        <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('التوفر', 'Availability')}</label>
        <div className="flex flex-wrap gap-1.5">
          {AVAILABILITY_OPTIONS.map((a) => (
            <button key={a.code} type="button" onClick={() => toggleAvail(a.code)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${form.availability.includes(a.code) ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-muted-foreground border-transparent'}`}>
              {lang === 'ar' ? a.ar : a.en}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="text-xs font-bold text-muted-foreground mb-1.5 block">{t('نبذة قصيرة', 'Short bio')}</label>
        <textarea value={form.bio} maxLength={280} rows={2}
          onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
          placeholder={t('مثال: مهاجم سريع، أفضل الهجمات المرتدة', 'e.g. Fast striker, love counter-attacks')}
          className="w-full px-3 py-2 rounded-md bg-muted border border-transparent focus:border-primary focus:outline-none text-sm resize-none" />
      </div>

      {supportsFreeMarket && <label className="flex items-center gap-3 bg-primary/5 rounded-md p-3 border border-primary/20 cursor-pointer">
        <input type="checkbox" checked={form.looking_for_team} onChange={(e) => setForm((f) => ({ ...f, looking_for_team: e.target.checked }))} className="w-4 h-4 accent-primary" />
        <div className="flex-1">
          <p className="text-sm font-bold">{t('أبحث عن فريق', 'Looking for a team')}</p>
          <p className="text-[11px] text-muted-foreground">{t('اظهر في سوق اللاعبين الأحرار لهذه اللعبة', 'Appear in the free-agent market for this sport')}</p>
        </div>
      </label>}

      <button type="button" onClick={save} disabled={saving || profilePending || profileError || (supportsFreeMarket && !form.position)}
        className="w-full py-3 rounded-md bg-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50">
        <Check className="w-4 h-4" /> {saving ? t('جارٍ الحفظ…', 'Saving…') : t('حفظ الملف', 'Save profile')}
      </button>
    </div>
  );
};

export default PlayerSportProfileEditor;
