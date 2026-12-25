// Agendafilters op echte data: periodes (vandaag, morgen, weekend, week, maand, eigen datums), afstand,
// categorieën, prijs, gevolgde wegen en status. Pure functies, getest. Tijden in Europe/Amsterdam.

export type Preset = 'vandaag' | 'morgen' | 'weekend' | 'week' | 'maand' | 'eigen';
export const PRESETS: { id: Preset; naam: string }[] = [
  { id: 'vandaag', naam: 'Vandaag' }, { id: 'morgen', naam: 'Morgen' }, { id: 'weekend', naam: 'Dit weekend' },
  { id: 'week', naam: 'Deze week' }, { id: 'maand', naam: 'Deze maand' }, { id: 'eigen', naam: 'Eigen datums' },
];

const dagFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' });
export const dagVan = (d: Date) => dagFmt.format(d);
const plus = (dag: string, n: number) => new Date(Date.parse(`${dag}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdag = (dag: string) => new Date(`${dag}T12:00:00Z`).getUTCDay(); // 0 = zondag

/** Begin- en einddag (beide inclusief, YYYY-MM-DD) van een periode. */
export function bereik(preset: Preset, nu: Date, van?: string, tot?: string): { van: string; tot: string } {
  const vandaag = dagVan(nu);
  switch (preset) {
    case 'vandaag': return { van: vandaag, tot: vandaag };
    case 'morgen': return { van: plus(vandaag, 1), tot: plus(vandaag, 1) };
    case 'weekend': {
      const wd = weekdag(vandaag);
      if (wd === 6 || wd === 0) return { van: vandaag, tot: wd === 6 ? plus(vandaag, 1) : vandaag };
      const zaterdag = plus(vandaag, 6 - wd);
      return { van: wd === 5 ? vandaag : zaterdag, tot: plus(zaterdag, 1) };
    }
    case 'week': return { van: vandaag, tot: plus(vandaag, 6) };
    case 'maand': return { van: vandaag, tot: plus(vandaag, 30) };
    case 'eigen': {
      const geldig = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
      const a = geldig(van) ?? vandaag;
      const b = geldig(tot) ?? a;
      return a <= b ? { van: a, tot: b } : { van: b, tot: a };
    }
  }
}

/** Overlapt een item (start/eind, ISO) met de periode? Zonder eind: één dag. Afgelopen items vallen weg. */
export function inBereik(item: { start: string | null; eind: string | null; hele_dag?: boolean }, b: { van: string; tot: string }, nu: Date): boolean {
  if (!item.start) return false;
  const start = dagVan(new Date(item.start));
  const eindMoment = item.eind ? new Date(item.eind) : null;
  const eind = eindMoment ? dagVan(eindMoment) : start;
  // Zonder tijden telt de laatste dag helemaal mee.
  if (eindMoment && !item.hele_dag ? eindMoment.getTime() < nu.getTime() : eind < dagVan(nu)) return false;
  return start <= b.tot && eind >= b.van;
}

export function afstandKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(d));
}

/** Binnen de straal? Items zonder coördinaten tellen mee als de plaatsnaam overeenkomt. */
export function binnenStraal(item: { lat: number | null; lon: number | null; plaats?: string | null }, middelpunt: { lat: number; lon: number; naam: string; landelijk?: boolean }, km: number): boolean {
  if (middelpunt.landelijk && item.lat == null) return true; // heel Nederland: ook zonder coördinaten
  if (item.lat != null && item.lon != null) return afstandKm({ lat: item.lat, lon: item.lon }, middelpunt) <= km;
  return !!item.plaats && item.plaats.toLowerCase() === middelpunt.naam.toLowerCase();
}

export type Plaats = { id: string; naam: string; lat: number; lon: number; landelijk?: boolean };
export const PLAATSEN: Plaats[] = [
  { id: 'amsterdam', naam: 'Amsterdam', lat: 52.3676, lon: 4.9041 },
  { id: 'amsterdam-noord', naam: 'Amsterdam-Noord', lat: 52.4, lon: 4.92 },
  { id: 'amsterdam-nieuw-west', naam: 'Amsterdam Nieuw-West', lat: 52.36, lon: 4.8 },
  { id: 'weesp', naam: 'Weesp', lat: 52.307, lon: 5.041 },
  { id: 'haarlem', naam: 'Haarlem', lat: 52.3874, lon: 4.6462 },
  { id: 'utrecht', naam: 'Utrecht', lat: 52.0907, lon: 5.1214 },
  { id: 'rotterdam', naam: 'Rotterdam', lat: 51.9244, lon: 4.4777 },
  { id: 'den-haag', naam: 'Den Haag', lat: 52.0705, lon: 4.3007 },
  { id: 'nederland', naam: 'Heel Nederland', lat: 52.15, lon: 5.4, landelijk: true },
];
/** Straal in km: bij heel Nederland ruim genoeg voor het hele land, anders de keuze (1–300). */
export const straalVoor = (p: Plaats, keuze?: string, standaard?: number | null) => p.landelijk ? 200 : Math.max(1, Math.min(300, Number(keuze) || standaard || 25));
export const plekTekst = (p: Plaats, straal: number) => p.landelijk ? p.naam : `${p.naam} +${straal} km`;
export const plaatsVan = (id?: string) => PLAATSEN.find((p) => p.id === id) ?? PLAATSEN[0];

export type VerkeerStatus = 'actief' | 'gepland' | 'opgeheven' | 'geannuleerd';
export const STATUS_NAAM: Record<VerkeerStatus, string> = { actief: 'Nu actief', gepland: 'Gepland', opgeheven: 'Opgeheven', geannuleerd: 'Geannuleerd' };
