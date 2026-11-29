// Eigen interesse: past een artikel? Zelfde regel als src/lib/interesses.ts (past): een zoekterm aan het begin van
// een woord, geen uitsluiting. Gebruikt door de planner om artikelen blijvend aan de interesse te koppelen.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const woord = (term) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(String(term).trim())}`, 'iu');

/** @param {string} tekst @param {{ naam: string, zoektermen: string[], uitsluitingen: string[] }} i */
export function pastInteresse(tekst, i) {
  const zoek = i.zoektermen?.length ? i.zoektermen : [i.naam];
  if (!zoek.some((t) => woord(t).test(tekst))) return false;
  return !(i.uitsluitingen ?? []).some((t) => woord(t).test(tekst));
}

/** De tekst waarop een interesse zoekt: kop, samenvatting, uitgever en bron. */
export const artikelTekst = (a) => `${a.titel} ${a.samenvatting ?? ''} ${a.uitgever ?? ''} ${String(a.bron ?? '').replace(/-/g, ' ')}`;
