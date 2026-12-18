import React from 'react';
import { MapPin, Calendar, Share2 } from 'lucide-react';
import { openInMaps } from '@/lib/maps';
import { downloadMatchICS } from '@/lib/calendar';
import { useLanguage } from '@/contexts/LanguageContext';
import { fmtDateTime, fmtDateTimeWindow } from '@/lib/format';
import { toast } from '@/hooks/use-toast';

interface Props {
  match: {
    id: string;
    tournament_id: string;
    scheduled_at?: string | null;
    scheduled_end_at?: string | null;
    venue?: string | null;
    venue_address?: string | null;
    venue_lat?: number | null;
    venue_lng?: number | null;
    team_a?: { name?: string } | null;
    team_b?: { name?: string } | null;
  };
  tournamentName: string;
  defaults?: { venue?: string | null; address?: string | null; lat?: number | null; lng?: number | null };
}

const MatchLogistics: React.FC<Props> = ({ match, tournamentName, defaults }) => {
  const { t, lang } = useLanguage();
  const venueName = match.venue || defaults?.venue || '';
  const address = match.venue_address || defaults?.address || '';
  const lat = match.venue_lat ?? defaults?.lat ?? null;
  const lng = match.venue_lng ?? defaults?.lng ?? null;

  const title = `${match.team_a?.name || '?'} vs ${match.team_b?.name || '?'} — ${tournamentName}`;

  const share = async () => {
    const url = `${window.location.origin}/tournaments/${match.tournament_id}/match/${match.id}`;
    const data = { title, text: title, url };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(url); toast({ title: t('تم نسخ الرابط', 'Link copied') }); }
    } catch { /* user cancelled */ }
  };

  const addToCalendar = () => {
    if (!match.scheduled_at) { toast({ title: t('لا يوجد وقت محدد بعد', 'No time scheduled yet') }); return; }
    downloadMatchICS({
      id: match.id,
      tournamentId: match.tournament_id,
      title,
      description: [venueName, address].filter(Boolean).join(' • '),
      start: new Date(match.scheduled_at),
      venue: venueName,
      address,
      lat, lng,
    });
  };

  const hasLocation = !!(venueName || address || (lat != null && lng != null));

  return (
    <div className="bg-card rounded-md border border-border shadow-card p-4 space-y-3">
      {hasLocation && (
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0"><MapPin className="w-4 h-4 text-primary" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground">{t('المكان', 'Venue')}</p>
            {venueName && <p className="text-sm font-bold truncate" dir="auto">{venueName}</p>}
            {address && <p className="text-xs text-muted-foreground truncate" dir="auto">{address}</p>}
          </div>
        </div>
      )}

      {match.scheduled_at && (
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0"><Calendar className="w-4 h-4 text-primary" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground">{t('الموعد', 'When')}</p>
            <p className="text-sm font-bold" dir="auto">{fmtDateTimeWindow(match.scheduled_at, match.scheduled_end_at, lang)}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 pt-2">
        {hasLocation && (
          <button onClick={() => openInMaps({ address, lat, lng, label: venueName })}
            className="py-2 rounded-md bg-muted text-xs font-bold flex flex-col items-center gap-1 hover:bg-muted/70">
            <MapPin className="w-3.5 h-3.5" /> {t('الخريطة', 'Maps')}
          </button>
        )}
        <button onClick={addToCalendar}
          className="py-2 rounded-md bg-muted text-xs font-bold flex flex-col items-center gap-1 hover:bg-muted/70">
          <Calendar className="w-3.5 h-3.5" /> {t('التقويم', 'Calendar')}
        </button>
        <button onClick={share}
          className="py-2 rounded-md bg-muted text-xs font-bold flex flex-col items-center gap-1 hover:bg-muted/70">
          <Share2 className="w-3.5 h-3.5" /> {t('مشاركة', 'Share')}
        </button>
      </div>
    </div>
  );
};

export default MatchLogistics;
