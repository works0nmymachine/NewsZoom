// Marktbeeld per handelsweek uit dagelijkse slotkoersen: koersrendement van maandag t/m vrijdag ten opzichte van
// het slot van de vorige week. Pure functies, getest. De toelichting komt los daarvan (AI, uit opgeslagen nieuws).
import { rendement, type Koers } from './koersmeting';

export const MARKT = [
  { reeks: 'spx', naam: 'S&P 500', noot: null, sector: false, regio: 'Verenigde Staten' },
  { reeks: 'comp', naam: 'Nasdaq Composite', noot: null, sector: false, regio: 'Verenigde Staten' },
  { reeks: 'sox', naam: 'Halfgeleiders (PHLX Semiconductor Index)', noot: null, sector: true, regio: 'Verenigde Staten' },
  { reeks: 'aex', naam: 'AEX', noot: null, sector: false, regio: 'Europa' },
  { reeks: 'dax', naam: 'DAX', noot: null, sector: false, regio: 'Europa' },
  { reeks: 'cac', naam: 'CAC 40', noot: null, sector: false, regio: 'Europa' },
  { reeks: 'sx5e', naam: 'Euro Stoxx 50', noot: null, sector: false, regio: 'Europa' },
  { reeks: 'ftse', naam: 'FTSE 100', noot: null, sector: false, regio: 'Europa' },
] as const;

export type Cijfer = { reeks: string; naam: string; noot: string | null; sector: boolean; regio: string; rendement: number; slot: number; datum: string };
export type WeekBeeld = { van: string; tot: string; laatste: string; lopend: boolean; cijfers: Cijfer[] };

const dag = (iso: string) => new Date(`${iso}T12:00:00Z`);
const isoDag = (d: Date) => d.toISOString().slice(0, 10);

/** Maandag en vrijdag van de week waarin een datum valt. */
export function weekVan(iso: string): { van: string; tot: string } {
  const d = dag(iso);
  const wd = (d.getUTCDay() + 6) % 7; // maandag = 0
  const ma = new Date(d.getTime() - wd * 86_400_000);
  return { van: isoDag(ma), tot: isoDag(new Date(ma.getTime() + 4 * 86_400_000)) };
}

/**
 * De week van de laatste handelsdag in de gegevens. Lopend = de week is nog niet voorbij (er kunnen nog
 * handelsdagen komen). Zonder koers van vóór de week geen rendement voor die reeks.
 */
export function weekBeeld(reeksen: Record<string, Koers[]>, nu = new Date()): WeekBeeld | null {
  const laatste = Object.values(reeksen).map((k) => k.at(-1)?.datum).filter(Boolean).sort().at(-1) as string | undefined;
  if (!laatste) return null;
  const { van, tot } = weekVan(laatste);
  const cijfers: Cijfer[] = [];
  for (const m of MARKT) {
    const k = reeksen[m.reeks] ?? [];
    const r = rendement(k, van, tot);
    const eind = k.filter((x) => x.datum <= tot).at(-1);
    if (r != null && eind && eind.datum >= van) cijfers.push({ ...m, rendement: r, slot: eind.slot, datum: eind.datum });
  }
  if (!cijfers.length) return null;
  const zaterdag = new Date(dag(tot).getTime() + 86_400_000);
  return { van, tot, laatste, lopend: nu < zaterdag && laatste < tot, cijfers };
}
