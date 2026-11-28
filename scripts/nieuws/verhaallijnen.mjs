// Koppelen van artikelen aan gevolgde verhalen met regels: trefwoorden uit de afbakening.
// Sterke match → koppelen; zwakke match → twijfelgeval voor de AI-functie Verhaalkoppeling; anders niets.

const normaal = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function bevat(tekst, term) {
  const t = normaal(term).trim();
  if (t.length < 2) return false;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}`, 'u').test(tekst);
}

/**
 * Score van een artikel tegen een afbakening: aantal verschillende trefwoorden in kop of samenvatting,
 * een treffer in de kop telt dubbel. Een uitsluitwoord maakt de score 0.
 */
export function scoreAfbakening(artikel, afbakening) {
  const kop = normaal(artikel.titel);
  const tekst = `${kop} ${normaal(artikel.samenvatting)}`;
  for (const u of afbakening?.uitsluiten ?? []) if (bevat(tekst, u)) return 0;
  let score = 0;
  // Trefwoorden en relevante entiteiten (personen, organisaties) tellen gelijk; locaties alleen als steun.
  for (const w of new Set([...(afbakening?.trefwoorden ?? []), ...(afbakening?.entiteiten ?? [])])) {
    if (bevat(kop, w)) score += 2;
    else if (bevat(tekst, w)) score += 1;
  }
  if (score > 0 && (afbakening?.locaties ?? []).some((l) => bevat(tekst, l))) score += 1;
  return score;
}

export const KOPPEL_DREMPEL = 3; // vanaf hier koppelen zonder model
export const TWIJFEL_DREMPEL = 1; // hiertussen: twijfelgeval

/** Voorlopige afbakening direct bij volgen: trefwoorden uit titel en omschrijving (en bestaande verhaaltrefwoorden).
 * @param {{ titel: string, omschrijving?: string, trefwoorden?: string[] }} a */
export function voorlopigeAfbakening({ titel, omschrijving = '', trefwoorden = [] }) {
  const STOP = new Set(['de', 'het', 'een', 'van', 'en', 'in', 'op', 'met', 'voor', 'over', 'naar', 'bij', 'om', 'the', 'of', 'and', 'in', 'to', 'rond', 'tussen']);
  const woorden = `${titel} ${omschrijving}`.split(/[^\p{L}\p{N}-]+/u).filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase()));
  return {
    omvat: [omschrijving || titel].filter(Boolean),
    uitgesloten: [],
    trefwoorden: [...new Set([...trefwoorden, ...woorden])].slice(0, 12),
    uitsluiten: [],
  };
}

const STOPWOORDEN = new Set(['de', 'het', 'een', 'van', 'en', 'in', 'op', 'met', 'voor', 'over', 'naar', 'bij', 'om', 'the', 'of', 'and', 'to', 'is', 'na', 'door', 'zijn', 'wordt', 'niet', 'ook', 'nog', 'dat', 'die', 'als', 'aan', 'uit']);
const woordenVan = (s) => new Set(normaal(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOPWOORDEN.has(w)));

/** Overlap (Jaccard) tussen twee koppen, op inhoudswoorden. */
export function gelijkenis(a, b) {
  const x = woordenVan(a);
  const y = woordenVan(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / (x.size + y.size - n);
}

/**
 * Bijsturing op feedback van de lezer: lijkt een artikel sterk op een bevestigd artikel ("hoort erbij",
 * "relevanter") dan telt het mee; lijkt het op een afgewezen artikel ("hoort er niet bij") dan telt het tegen.
 * @param {{ titel: string }} artikel @param {{ bevestigd: string[], afgewezen: string[] }} feedback
 */
export function feedbackScore(artikel, { bevestigd = [], afgewezen = [] } = {}) {
  let s = 0;
  if (bevestigd.some((t) => gelijkenis(artikel.titel, t) >= 0.3)) s += 2;
  if (afgewezen.some((t) => gelijkenis(artikel.titel, t) >= 0.35)) s -= 3;
  return s;
}
