// Prijzen in USD per miljoen tokens en per 1000 webzoekopdrachten, volgens de publieke prijslijsten
// van Anthropic en OpenAI op 27 november 2026. Overschrijfbaar met NZ_LLM_PRIJZEN (JSON, zelfde vorm).
// De echte factuur kan afwijken (kortingen, btw, valuta); de teller is bedoeld als bewaking.

export const PRIJSPEILDATUM = '2026-11-27';

// Per model: prijzen per miljoen tokens, niveau (zuinig/gebalanceerd/geavanceerd) en of webzoeken kan.
// zoeken_per_1000 per model overschrijft de providerprijs (OpenAI rekent voor GPT-4.1/4o $25 per 1000 zoekopdrachten).
// Prijzen en beschikbaarheid zijn niet met een echte key gecontroleerd; zie docs/BUILD_LOG.md.
const STANDAARD = {
  anthropic: {
    zoeken_per_1000: 10,
    modellen: {
      'claude-opus-5-5': { invoer: 4, uitvoer: 20, cache_lees: 0.2, cache_schrijf: 5, niveau: 'geavanceerd', webzoeken: true },
      'claude-sonnet-5-5': { invoer: 2, uitvoer: 10, cache_lees: 0.1, cache_schrijf: 2.5, niveau: 'gebalanceerd', webzoeken: true },
      'claude-haiku-5-5': { invoer: 0.1, uitvoer: 0.5, cache_lees: 0.01, cache_schrijf: 0.125, niveau: 'zuinig', webzoeken: true },
      'claude-sonnet-4-5': { invoer: 3, uitvoer: 15, cache_lees: 0.3, cache_schrijf: 3.75, niveau: 'gebalanceerd', webzoeken: true, bron: 'anthropic.com/pricing, 2025' },
      'claude-haiku-4-5': { invoer: 1, uitvoer: 5, cache_lees: 0.1, cache_schrijf: 1.25, niveau: 'zuinig', webzoeken: true, bron: 'anthropic.com/pricing, 2025' },
    },
  },
  openai: {
    zoeken_per_1000: 10,
    modellen: {
      'gpt-6.2-astra': { invoer: 8, uitvoer: 40, cache_lees: 0.4, cache_schrijf: 8, niveau: 'geavanceerd', webzoeken: true },
      'gpt-6.2-sol': { invoer: 2, uitvoer: 10, cache_lees: 0.1, cache_schrijf: 2, niveau: 'gebalanceerd', webzoeken: true },
      'gpt-6-luna': { invoer: 0.1, uitvoer: 0.5, cache_lees: 0.01, cache_schrijf: 0.1, niveau: 'zuinig', webzoeken: true },
      'gpt-4.1': { invoer: 2, uitvoer: 8, cache_lees: 0.5, cache_schrijf: 2, niveau: 'gebalanceerd', webzoeken: true, zoeken_per_1000: 25 },
      'gpt-4.1-mini': { invoer: 0.4, uitvoer: 1.6, cache_lees: 0.1, cache_schrijf: 0.4, niveau: 'zuinig', webzoeken: true, zoeken_per_1000: 25 },
      'gpt-4.1-nano': { invoer: 0.1, uitvoer: 0.4, cache_lees: 0.025, cache_schrijf: 0.1, niveau: 'zuinig', webzoeken: false },
      'gpt-4o': { invoer: 2.5, uitvoer: 10, cache_lees: 1.25, cache_schrijf: 2.5, niveau: 'gebalanceerd', webzoeken: true, zoeken_per_1000: 25 },
      'gpt-4o-mini': { invoer: 0.15, uitvoer: 0.6, cache_lees: 0.075, cache_schrijf: 0.15, niveau: 'zuinig', webzoeken: true, zoeken_per_1000: 25 },
      'gpt-5': { invoer: 1.25, uitvoer: 10, cache_lees: 0.125, cache_schrijf: 1.25, niveau: 'geavanceerd', webzoeken: true, bron: 'openai.com/api/pricing, augustus 2025' },
      'gpt-5-mini': { invoer: 0.25, uitvoer: 2, cache_lees: 0.025, cache_schrijf: 0.25, niveau: 'zuinig', webzoeken: true, bron: 'openai.com/api/pricing, augustus 2025' },
      'gpt-5-nano': { invoer: 0.05, uitvoer: 0.4, cache_lees: 0.005, cache_schrijf: 0.05, niveau: 'zuinig', webzoeken: false, bron: 'openai.com/api/pricing, augustus 2025' },
    },
  },
};

/** Aanbevolen model per provider en niveau. */
export const AANBEVOLEN = {
  openai: { zuinig: 'gpt-4.1-mini', gebalanceerd: 'gpt-4.1', geavanceerd: 'gpt-6.2-astra' },
  anthropic: { zuinig: 'claude-haiku-5-5', gebalanceerd: 'claude-sonnet-5-5', geavanceerd: 'claude-opus-5-5' },
};

export const STANDAARD_MODEL = { anthropic: 'claude-opus-5-5', openai: 'gpt-6.2-sol' };

/** @typedef {{ invoer: number, uitvoer: number, cache_lees: number, cache_schrijf: number, niveau?: string, webzoeken?: boolean, zoeken_per_1000?: number }} Prijs */
/** @typedef {Record<string, { zoeken_per_1000: number, modellen: Record<string, Prijs> }>} Prijslijst */

/** @param {Record<string, string | undefined>} [env] @returns {Prijslijst} */
export function prijslijst(env = process.env) {
  if (!env.NZ_LLM_PRIJZEN) return STANDAARD;
  try {
    const extra = JSON.parse(env.NZ_LLM_PRIJZEN);
    const uit = structuredClone(STANDAARD);
    for (const [p, v] of Object.entries(extra)) {
      uit[p] ??= { zoeken_per_1000: 10, modellen: {} };
      if (typeof v.zoeken_per_1000 === 'number') uit[p].zoeken_per_1000 = v.zoeken_per_1000;
      Object.assign(uit[p].modellen, v.modellen ?? {});
    }
    return uit;
  } catch {
    return STANDAARD;
  }
}

export class PrijsOnbekend extends Error {}

/** Prijs van een model: exact, of van het basismodel bij een gedateerde versie (gpt-4.1-2025-04-14 → gpt-4.1). */
export function prijsVan(lijst, provider, model) {
  const modellen = lijst[provider]?.modellen ?? {};
  if (modellen[model]) return modellen[model];
  const basis = Object.keys(modellen).sort((x, y) => y.length - x.length).find((k) => String(model).startsWith(`${k}-20`) || String(model).startsWith(`${k}-latest`));
  return basis ? modellen[basis] : null;
}

/**
 * Kosten van één aanroep. Zonder betrouwbare prijs geen schatting: dan PrijsOnbekend (we verzinnen geen prijs).
 * terugval: het geconfigureerde model, als de provider een andere (gedateerde) modelnaam teruggeeft.
 */
/** @param {{ provider: string, model: string, invoer?: number, cache_lees?: number, cache_schrijf?: number, uitvoer?: number, zoekopdrachten?: number, terugval?: string | null }} a @param {any} [lijst] */
export function kosten({ provider, model, invoer = 0, cache_lees = 0, cache_schrijf = 0, uitvoer = 0, zoekopdrachten = 0, terugval = null }, lijst = prijslijst()) {
  const p = lijst[provider];
  if (!p) throw new Error(`Onbekende provider ${provider}`);
  const m = prijsVan(lijst, provider, model) ?? (terugval ? prijsVan(lijst, provider, terugval) : null);
  if (!m) throw new PrijsOnbekend(`Geen betrouwbare prijs voor ${provider}/${model}. Vul de prijs in bij AI Control Center → Modellen.`);
  const usd = (invoer * m.invoer + cache_lees * m.cache_lees + cache_schrijf * m.cache_schrijf + uitvoer * m.uitvoer) / 1e6
    + (zoekopdrachten * (m.zoeken_per_1000 ?? p.zoeken_per_1000)) / 1000;
  return Math.round(usd * 1e6) / 1e6;
}

/** Kan dit model op het web zoeken? Onbekend model: nee. */
export function kanZoeken(provider, model, lijst = prijslijst()) {
  return !!prijsVan(lijst, provider, model)?.webzoeken;
}

/**
 * Prijslijst plus het modelregister uit de database (handmatige modellen en prijzen, beschikbaarheid).
 * @param {any} db @param {Record<string, string | undefined>} [env]
 */
export async function prijslijstMetDb(db, env = process.env) {
  const lijst = structuredClone(prijslijst(env));
  try {
    const { rows } = await db.query(`SELECT * FROM nz_ai_modellen`);
    for (const r of rows) {
      lijst[r.provider] ??= { zoeken_per_1000: 10, modellen: {} };
      const bestaand = lijst[r.provider].modellen[r.model];
      if (r.prijs_invoer != null && r.prijs_uitvoer != null) {
        lijst[r.provider].modellen[r.model] = {
          ...(bestaand ?? {}), invoer: Number(r.prijs_invoer), uitvoer: Number(r.prijs_uitvoer), cache_lees: Number(r.prijs_cache ?? r.prijs_invoer), cache_schrijf: Number(r.prijs_invoer),
          ...(r.zoeken_per_1000 != null ? { zoeken_per_1000: Number(r.zoeken_per_1000) } : {}), webzoeken: r.webzoeken ?? bestaand?.webzoeken ?? false,
          niveau: bestaand?.niveau ?? 'onbekend', bron: r.prijs_bron ?? 'handmatig', beschikbaar: r.beschikbaar,
        };
      } else if (bestaand) {
        bestaand.beschikbaar = r.beschikbaar;
      }
    }
  } catch { /* tabel ontbreekt: alleen de standaardlijst */ }
  return lijst;
}

/** Ruime schatting vooraf, voor de budgetcontrole: maximale uitvoer en zoekopdrachten, geschatte invoer. */
export function schatting({ provider, model, promptTekens, maxUitvoer, maxZoek, tokensPerZoek = 6000 }, lijst = prijslijst()) {
  const invoer = Math.ceil(promptTekens / 3.5) + maxZoek * tokensPerZoek;
  return kosten({ provider, model, invoer, uitvoer: maxUitvoer, zoekopdrachten: maxZoek }, lijst);
}

export const maandVan = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit' }).format(d);
