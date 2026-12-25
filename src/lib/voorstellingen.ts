// Echte voorstellingstijden van een film (extra.voorstellingen), zoals het filmtheater ze zelf publiceert.
import { bereik, dagVan, type Preset } from '@/lib/agenda-filter';

export type Voorstelling = { start: string; zaal: string | null; url: string | null };

/** Komende voorstellingen, oplopend. null = de bron levert geen tijden (dus: onbekend, niet "geen voorstellingen"). */
export function voorstellingenVan(extra: Record<string, unknown> | null | undefined, nu: Date): Voorstelling[] | null {
  const v = extra?.voorstellingen;
  if (!Array.isArray(v)) return null;
  return (v as Voorstelling[]).filter((x) => x?.start && new Date(x.start) > nu).sort((a, b) => a.start.localeCompare(b.start));
}

export function inPeriodeVan(v: Voorstelling[], periode: Preset, nu: Date): Voorstelling[] {
  const b = bereik(periode, nu);
  return v.filter((x) => { const d = dagVan(new Date(x.start)); return d >= b.van && d <= b.tot; });
}

const dagFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' });
const tijdFmt = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
export const tijdVan = (iso: string) => tijdFmt.format(new Date(iso));

/** Per dag gebundeld: [["vr 25 dec", [...]], …]. */
export function perDag(v: Voorstelling[]): [string, Voorstelling[]][] {
  const m = new Map<string, Voorstelling[]>();
  for (const x of v) { const d = dagFmt.format(new Date(x.start)); m.set(d, [...(m.get(d) ?? []), x]); }
  return [...m];
}
