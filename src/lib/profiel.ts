import 'server-only';
import { cache } from 'react';
import { alsGebruiker, pool } from './db';
import type { Samengevoegd } from './inhoud';
import type { Profiel, Scope, Signaal, Voorkeur } from './persoonlijk';

export type Verhaallijn = { id: string; titel: string; omschrijving: string; soort: 'verhaal' | 'interesse'; verhaal_ref: string | null; status: 'concept' | 'opgeslagen'; versie: number };

export const verhaallijnenVan = cache(async (gebruiker: string): Promise<Verhaallijn[]> => {
  try {
    const { rows } = await alsGebruiker(gebruiker, (c) => c.query(`SELECT id, titel, omschrijving, soort, verhaal_ref, status, versie FROM nz_verhaallijnen WHERE gebruiker = $1 ORDER BY aangemaakt_at DESC`, [gebruiker]));
    return rows.map((r) => ({ ...r, id: String(r.id) }));
  } catch {
    return [];
  }
});

/** Alles wat de personalisatie van één lezer nodig heeft, voor de berichten die nu in beeld zijn. */
export const profielVan = cache(async (gebruiker: string, inhoud: Samengevoegd): Promise<Profiel> => {
  const db = pool();
  try {
    const feedIds = inhoud.items.filter((i) => i.herkomst === 'feed').map((i) => Number(i.id.slice(5)));
    const [signalen, voorkeuren, relevantie, koppelingen, lijnen] = await Promise.all([
      db.query(`SELECT soort, scope, doel, at FROM nz_signalen WHERE gebruiker = $1 AND ongedaan_at IS NULL AND at > now() - interval '180 days' ORDER BY at DESC LIMIT 2000`, [gebruiker]),
      db.query(`SELECT scope, doel, gewicht::float8 AS gewicht, uitleg, bron FROM nz_geleerde_voorkeuren WHERE gebruiker = $1`, [gebruiker]),
      db.query(`SELECT artikel, score::float8 AS score, redenen FROM nz_relevantie WHERE gebruiker = $1 AND artikel = ANY($2)`, [gebruiker, feedIds]),
      db.query(`SELECT k.artikel, l.id, l.titel FROM nz_artikel_koppelingen k JOIN nz_verhaallijnen l ON l.id = k.verhaallijn
                WHERE l.gebruiker = $1 AND k.status = 'actief' AND k.artikel = ANY($2)`, [gebruiker, feedIds]),
      verhaallijnenVan(gebruiker),
    ]);
    const perItem = new Map<string, { id: string; titel: string }[]>();
    const voeg = (itemId: string, l: { id: string; titel: string }) => perItem.set(itemId, [...(perItem.get(itemId) ?? []).filter((x) => x.id !== l.id), l]);
    for (const k of koppelingen.rows) voeg(`feed-${k.artikel}`, { id: String(k.id), titel: k.titel });
    // Gevolgde voorbeeldset-verhalen: berichten die bij dat verhaal horen, horen bij de verhaallijn.
    const perRef = new Map(lijnen.filter((l) => l.verhaal_ref).map((l) => [l.verhaal_ref!, l]));
    for (const i of inhoud.items) {
      const l = i.verhaal ? perRef.get(i.verhaal) : undefined;
      if (l) voeg(i.id, { id: l.id, titel: l.titel });
    }
    // Afgewezen koppelingen tellen niet (lokale feedback per verhaal).
    return {
      signalen: signalen.rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() })) as Signaal[],
      voorkeuren: voorkeuren.rows as Voorkeur[],
      relevantie: new Map(relevantie.rows.map((r) => [`feed-${r.artikel}`, { score: r.score, redenen: r.redenen ?? [] }])),
      verhaallijnen: perItem,
    };
  } catch {
    return { signalen: [], voorkeuren: [], relevantie: new Map(), verhaallijnen: new Map() };
  }
});

/** Leesbare naam van een scope-doel, voor uitleg. */
export function naamVoor(inhoud: Samengevoegd) {
  return (scope: Scope, doel: string) => (scope === 'onderwerp' ? inhoud.onderwerpen.get(doel)?.naam ?? doel
    : scope === 'uitgever' ? inhoud.bronnen.get(doel)?.naam ?? doel
    : scope === 'verhaal' ? inhoud.verhalen.get(doel)?.titel ?? doel : doel);
}
