// Client-side .ics generator for "Add to Calendar" on any match.
import { createEvent, EventAttributes } from 'ics';

export interface MatchICS {
  id: string;
  tournamentId: string;
  title: string;
  description?: string;
  start: Date;
  durationMinutes?: number;
  venue?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
}

function toArray(d: Date): [number, number, number, number, number] {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
}

export function downloadMatchICS(m: MatchICS) {
  const url = `${window.location.origin}/tournaments/${m.tournamentId}/match/${m.id}`;
  const event: EventAttributes = {
    title: m.title,
    description: [m.description, url].filter(Boolean).join('\n\n'),
    start: toArray(m.start),
    duration: { minutes: m.durationMinutes ?? 90 },
    location: [m.venue, m.address].filter(Boolean).join(', '),
    url,
    status: 'CONFIRMED',
    busyStatus: 'BUSY',
    alarms: [{ action: 'display', description: m.title, trigger: { minutes: 15, before: true } }],
    geo: m.lat != null && m.lng != null ? { lat: m.lat, lon: m.lng } : undefined,
    productId: 'fawz',
  };

  const { error, value } = createEvent(event);
  if (error || !value) {
    console.error('ics error', error);
    return;
  }
  const blob = new Blob([value], { type: 'text/calendar' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${m.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
