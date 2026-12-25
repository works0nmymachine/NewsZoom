import type { Markering, Punt } from '@/components/koers-grafiek';
import { metPad, type Kruimel } from '@/lib/kruimels';

/**
 * Nieuwskoppen als punten in een koersgrafiek: op hun handelsdag, of op de laatste handelsdag ervoor (weekend,
 * na de laatste slotkoers). Tikken opent het bericht in de app. Een punt zegt niets over oorzaak van een beweging.
 */
export function nieuwsPunten(koersen: Punt[], koppen: { id: string | number; titel: string; gepubliceerd: Date | string }[], pad: Kruimel[], tijdzone = 'Europe/Amsterdam'): Markering[] {
  if (!koersen.length) return [];
  const dag = new Intl.DateTimeFormat('en-CA', { timeZone: tijdzone });
  return koppen.flatMap((k) => {
    const d = dag.format(new Date(k.gepubliceerd));
    const punt = koersen.findLast((p) => p.datum <= d);
    return punt ? [{ id: `n${k.id}`, datum: punt.datum, slot: punt.slot, titel: k.titel, href: metPad(`/bericht/feed-${k.id}`, pad) }] : [];
  });
}
