// Rijrichting in gewone taal: "beide richtingen", "richting Utrecht" (snelweg, grote stad die in die richting ligt)
// of "rijrichting zuid". De stad is een afleiding uit de ligging, zoals bewegwijzering; niet uit de bron zelf.

import { richtingUitTekst } from '../../scripts/connectors/verkeer-tekst.mjs';

const WIND = ['noord', 'noordoost', 'oost', 'zuidoost', 'zuid', 'zuidwest', 'west', 'noordwest'];
export const windNaam = (koers: number) => WIND[Math.round((((koers % 360) + 360) % 360) / 45) % 8];

// Grote steden als bestemming (zoals op de borden langs snelwegen).
const STEDEN: [string, number, number][] = [
  ['Amsterdam', 52.37, 4.9], ['Rotterdam', 51.92, 4.48], ['Den Haag', 52.08, 4.31], ['Utrecht', 52.09, 5.12], ['Eindhoven', 51.44, 5.48],
  ['Groningen', 53.22, 6.57], ['Tilburg', 51.56, 5.09], ['Almere', 52.37, 5.22], ['Breda', 51.59, 4.78], ['Nijmegen', 51.84, 5.86],
  ['Arnhem', 51.98, 5.91], ['Haarlem', 52.38, 4.64], ['Enschede', 52.22, 6.89], ['Amersfoort', 52.16, 5.39], ['Zwolle', 52.52, 6.08],
  ['Leiden', 52.16, 4.49], ['Maastricht', 50.85, 5.69], ['Den Bosch', 51.69, 5.3], ['Alkmaar', 52.63, 4.75], ['Leeuwarden', 53.2, 5.8],
  ['Apeldoorn', 52.21, 5.97], ['Venlo', 51.37, 6.17], ['Lelystad', 52.52, 5.47], ['Hoorn', 52.64, 5.06], ['Zaandam', 52.44, 4.83],
  ['Schiphol', 52.31, 4.76], ['Hilversum', 52.22, 5.18], ['Gouda', 52.01, 4.71], ['Dordrecht', 51.81, 4.67], ['Den Helder', 52.96, 4.76],
  ['Vlissingen', 51.44, 3.57], ['Assen', 52.99, 6.56], ['Emmen', 52.79, 6.9], ['Deventer', 52.25, 6.16], ['Roermond', 51.19, 5.99],
  ['Antwerpen', 51.22, 4.4], ['Duitsland', 52.0, 7.2],
];

const RING = new Set(['A10', 'S100', 'S101', 'S102', 'S103', 'S104', 'S105', 'S106', 'S107', 'S108', 'S109', 'S110', 'S111', 'S112', 'S113', 'S114', 'S115', 'S116', 'S117', 'S118']);

/** De grote stad die in deze rijrichting ligt (binnen 25° en 12–160 km), alleen op snelwegen en niet op de ring. */
export function stadInRichting(lat: number, lon: number, koers: number, wegen: string[]): string | null {
  if (!wegen.some((w) => /^A\d/.test(w)) || wegen.some((w) => RING.has(w))) return null;
  let beste: { naam: string; score: number } | null = null;
  for (const [naam, la, lo] of STEDEN) {
    const dy = (la - lat) * 111.2;
    const dx = (lo - lon) * 111.2 * Math.cos((lat * Math.PI) / 180);
    const km = Math.hypot(dx, dy);
    if (km < 12 || km > 160) continue;
    const richting = (Math.atan2(dx, dy) * 180) / Math.PI;
    const verschil = Math.abs(((richting - koers + 540) % 360) - 180);
    if (verschil > 25) continue;
    const score = km * (1 + verschil / 20);
    if (!beste || score < beste.score) beste = { naam, score };
  }
  return beste?.naam ?? null;
}

/** Tekst bij een melding, of null als de richting onbekend is. Staat de richting letterlijk in de toelichting, dan die. */
export function richtingTekst(v: { richting?: string | null; koers?: number | null; lat: number | null; lon: number | null; wegen: string[]; beschrijving?: string }): string | null {
  const uitTekst = richtingUitTekst(v.beschrijving);
  if (v.richting === 'beide' || uitTekst?.soort === 'beide') return 'beide richtingen';
  if (uitTekst?.naar) return `richting ${uitTekst.naar}`;
  if (v.koers != null) {
    const stad = v.lat != null && v.lon != null ? stadInRichting(v.lat, v.lon, v.koers, v.wegen) : null;
    return stad ? `richting ${stad}` : `rijrichting ${windNaam(v.koers)}`;
  }
  return uitTekst ? 'één richting' : null;
}
