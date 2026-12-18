import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/contexts/LanguageContext';
import { isoToLocal, localToIso } from '@/lib/appTime';
import type { AdminMatchWorkspace } from '@/features/tournament/api/contracts';
import type { Tables } from '@/integrations/supabase/types';
import { toast } from 'sonner';

type Logistics = Tables<'fixture_draw_logistics'>;
export function DraftMatchScheduler({ workspace, startCollapsed = false }: { workspace: AdminMatchWorkspace; startCollapsed?: boolean }) {
  const { t } = useLanguage();
  const publishedRevision = Math.max(0, ...workspace.fixture_draws.filter(d => d.status === 'published').map(d => d.revision));
  const allDrafts = workspace.fixture_draws.filter(d => d.status === 'draft' && d.revision > publishedRevision).sort((a,b) => b.revision-a.revision);
  // Only the newest unpublished preview is actionable; older previews are stale duplicates.
  const draws = allDrafts.slice(0, 1);
  const draw = draws[0];
  const query = useQuery({ queryKey: ['draft-logistics', draw?.id], enabled: !!draw, queryFn: async () => {
    if (!draw) return [];
    const { data, error } = await supabase.from('fixture_draw_logistics').select('*').eq('fixture_draw_id', draw.id);
    if (error) throw error; return data;
  }});
  if (!draw) return null;
  const names = new Map(workspace.teams.map(team => [team.id,team.name]));
  const matches = draw.fixture_manifest.rounds.flatMap(round => round.matches.map(match => ({ ...match, round: round.round })));
  const label = (id?: string | null, source?: string | null) => id ? names.get(id) ?? t('مشارك','Participant') : source ? `${t('الفائز من','Winner of')} ${source}` : t('تأهل مباشر','Bye');
  return <details open={!startCollapsed} className="rounded-md border bg-card"><summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold">{t('معاينة غير معتمدة — لم تُنشر بعد','Unpublished preview — not live yet')}<span className="ms-2 text-xs font-normal text-muted-foreground">#{draw.revision} · {matches.length} {t('مباراة','matches')}</span></summary>
    <section className="space-y-3 border-t p-4">
    <p className="text-xs text-muted-foreground">{t('هذه مواعيد المعاينة فقط؛ مواعيد المباريات المعتمدة تُعدّل من القائمة أعلاه.','These are preview times only. Live match times are edited from the list above.')}</p>
    {query.isPending ? <p role="status">{t('جارٍ التحميل…','Loading…')}</p> : query.isError ? <Button variant="outline" onClick={() => query.refetch()}>{t('تعذر التحميل — أعد المحاولة','Could not load — retry')}</Button> : <div className="space-y-2">{matches.map(match => {
      const row = query.data?.find(item => item.fixture_key === match.fixture_key);
      return <DraftEditor key={`${draw.id}-${match.fixture_key}`} drawId={draw.id} fixtureKey={match.fixture_key} row={row} title={`${t('جولة','Round')} ${match.round} · ${label(match.home_team_id,match.source_a_key)} — ${label(match.away_team_id,match.source_b_key)}`} />;
    })}</div>}
    </section>
  </details>;
}
function DraftEditor({drawId,fixtureKey,row,title}:{drawId:string;fixtureKey:string;row?:Logistics;title:string}) {
  const {t}=useLanguage(); const qc=useQueryClient();
  const [editing,setEditing]=useState(false);
  const [time,setTime]=useState(''); const [venue,setVenue]=useState(''); const [address,setAddress]=useState(''); const [notes,setNotes]=useState(''); const [version,setVersion]=useState(0);
  const open=()=>{setTime(isoToLocal(row?.scheduled_at ?? null));setVenue(row?.venue ?? '');setAddress(row?.venue_address ?? '');setNotes(row?.notes ?? '');setVersion(row?.version ?? 0);setEditing(true);};
  const save=useMutation({mutationFn:async()=>{const {error}=await supabase.rpc('admin_save_draft_logistics',{p_fixture_draw_id:drawId,p_fixture_key:fixtureKey,p_expected_version:version,p_scheduled_at:time ? localToIso(time) : null,p_venue:venue,p_venue_address:address,p_notes:notes});if(error)throw error;},onSuccess:()=>{setEditing(false);void qc.invalidateQueries({queryKey:['draft-logistics',drawId]});toast.success(t('تم حفظ موعد ومكان المباراة','Match details saved'));},onError:()=>toast.error(t('تعذر الحفظ؛ تحقق من الملعب أو أعد فتح المباراة لتحميل آخر تعديل.','Could not save. Check the venue or reopen the match to load the latest edit.'))});
  return <article className="rounded-lg border bg-card p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="min-w-0 break-words text-sm font-medium">{title}</h4><span className="text-xs text-muted-foreground">{row?.scheduled_at && row.venue ? `${isoToLocal(row.scheduled_at).replace('T',' ')} · ${row.venue}` : t('بدون موعد مكتمل','Schedule incomplete')}</span><Button size="sm" variant="outline" onClick={()=>editing ? (window.confirm(t('تجاهل التعديلات غير المحفوظة؟','Discard unsaved changes?')) && setEditing(false)) : open()}>{editing ? t('إلغاء','Cancel') : t('تعديل','Edit')}</Button></div>
  {editing && <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();save.mutate();}}><label className="text-sm">{t('الموعد — بالتوقيت المحلي','Time — local time')}<Input type="datetime-local" value={time} onChange={e=>setTime(e.target.value)}/></label><label className="text-sm">{t('الملعب','Venue')}<Input maxLength={200} value={venue} onChange={e=>setVenue(e.target.value)}/></label><label className="text-sm">{t('العنوان','Address')}<Input maxLength={500} value={address} onChange={e=>setAddress(e.target.value)}/></label><label className="text-sm">{t('ملاحظات','Notes')}<Input maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label><Button type="submit" disabled={save.isPending || (!!time && !venue.trim())}>{save.isPending ? t('جارٍ الحفظ…','Saving…') : t('حفظ المباراة','Save match')}</Button></form>}</article>;
}
