// Links bij een agenda-item: kaart (Google Maps, opent op Android de Maps-app) en agenda-bestand (.ics).

/** Zoek op naam en adres als die er zijn (dan vindt Maps de plek zelf), anders op coördinaten. */
export function mapsLink({ locatie, adres, plaats, lat, lon }: { locatie?: string | null; adres?: string | null; plaats?: string | null; lat?: number | null; lon?: number | null }): string | null {
  const tekst = [locatie, adres ?? plaats].filter(Boolean).join(', ');
  const q = tekst || (lat != null && lon != null ? `${lat},${lon}` : '');
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

const icsDatum = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsTekst = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** iCalendar-bestand voor één item. Zonder eindtijd: twee uur (of de hele dag bij alleen een datum). */
export function icsVoor(a: { id: string; titel: string; start: string; eind?: string | null; locatie?: string | null; beschrijving?: string | null; url?: string | null }): string {
  const heleDag = /^\d{4}-\d{2}-\d{2}$/.test(a.start);
  const start = heleDag ? `DTSTART;VALUE=DATE:${a.start.replace(/-/g, '')}` : `DTSTART:${icsDatum(a.start)}`;
  const eindIso = a.eind ?? (heleDag ? null : new Date(new Date(a.start).getTime() + 2 * 3_600_000).toISOString());
  const eind = heleDag ? '' : `DTEND:${icsDatum(eindIso!)}`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NewsZoom//Agenda//NL', 'BEGIN:VEVENT',
    `UID:${a.id}@newszoom.craftstudio.work`, `DTSTAMP:${icsDatum(new Date().toISOString())}`, start, eind,
    `SUMMARY:${icsTekst(a.titel)}`, a.locatie ? `LOCATION:${icsTekst(a.locatie)}` : '',
    a.beschrijving ? `DESCRIPTION:${icsTekst(a.beschrijving.slice(0, 500))}` : '', a.url ? `URL:${a.url}` : '',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}
