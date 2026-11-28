// Inhoudsgevoelige routering: een bron mag naar meerdere bestemmingen, maar elk item gaat alleen naar de
// bestemmingen die bij de inhoud passen. Pure functies, getest. Gebruikt bij de ingest (nieuws, agenda) en
// bij het lezen (verkeer, omdat de status met de tijd verandert).
import { verkeerStatus } from '../connectors/datex2.mjs';

/** @type {Record<string, string>} */
export const BESTEMMINGEN = {
  'vandaag-nederland': 'Vandaag → Nederland',
  'vandaag-wereld': 'Vandaag → Wereld',
  'vandaag-lokaal': 'Vandaag → Lokaal',
  'vandaag-eigen': 'Vandaag → eigen secties',
  'agenda-evenementen': 'Agenda → Evenementen',
  'agenda-verkeer': 'Agenda → Bereikbaarheid',
  'agenda-films': 'Agenda → Films',
  volgen: 'Volgen → verhalen',
};

/** Welke bestemmingen passen bij een inhoudtype (voor aanbevelingen en controle). */
/** @type {Record<string, string[]>} */
export const PASSEND = {
  nieuws: ['vandaag-nederland', 'vandaag-wereld', 'vandaag-lokaal', 'vandaag-eigen', 'volgen'],
  evenementen: ['agenda-evenementen', 'vandaag-lokaal'],
  films: ['agenda-films'],
  verkeer: ['agenda-verkeer', 'vandaag-lokaal', 'vandaag-nederland'],
};

const normaal = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const noemt = (tekst, termen) => termen.some((t) => new RegExp(`(^|[^\\p{L}])${normaal(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(normaal(tekst)));

/** Afstand in km (haversine). */
export function afstandKm(a, b) {
  const r = (x) => (x * Math.PI) / 180;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(d));
}

export const STANDAARD_GEBIED = { naam: 'Amsterdam', lat: 52.3676, lon: 4.9041, straal_km: 25, termen: ['Amsterdam', 'Amstelveen', 'Zaandam', 'Diemen', 'Weesp', 'Schiphol', 'Ouder-Amstel', 'Zuidas', 'A10'] };

const NEDERLAND = ['Nederland', 'Nederlandse', 'kabinet', 'Tweede Kamer', 'Rijkswaterstaat', 'NS', 'ProRail', 'Den Haag'];

/**
 * @param {any} item genormaliseerd item (artikel, evenement, film, verkeer)
 * @param {Set<string>|string[]} aanLijst ingeschakelde bestemmingen van de bron
 * @param {{ gebied?: typeof STANDAARD_GEBIED, nu?: Date, taal?: string | null }} [ctx]
 * @returns {string[]}
 */
export function routeer(item, aanLijst, { gebied = STANDAARD_GEBIED, nu = new Date(), taal = null } = {}) {
  const aan = aanLijst instanceof Set ? aanLijst : new Set(aanLijst);
  const uit = [];
  const voeg = (b) => { if (aan.has(b) && !uit.includes(b)) uit.push(b); };
  if (item.soort === 'artikel') {
    const tekst = `${item.titel} ${item.samenvatting ?? ''}`;
    const lokaal = noemt(tekst, gebied.termen);
    const nl = (item.taal ?? taal) === 'nl' || noemt(tekst, NEDERLAND);
    if (lokaal) voeg('vandaag-lokaal');
    if (nl && !(lokaal && aan.has('vandaag-lokaal'))) voeg('vandaag-nederland');
    if (!nl && !lokaal) voeg('vandaag-wereld');
    // Bron met maar één Vandaag-bestemming: alles gaat daarheen (de keuze van de lezer gaat voor).
    const vandaag = [...aan].filter((b) => /^vandaag-(nederland|wereld|lokaal)$/.test(b));
    if (!uit.some((b) => b.startsWith('vandaag-')) && vandaag.length === 1) voeg(vandaag[0]);
    if (!uit.some((b) => b.startsWith('vandaag-')) && vandaag.length > 1) voeg(nl ? 'vandaag-nederland' : 'vandaag-wereld');
    voeg('vandaag-eigen');
    voeg('volgen');
    return uit;
  }
  if (item.soort === 'evenement') {
    voeg('agenda-evenementen');
    // Alleen grote evenementen in de buurt naar Vandaag (bijvoorbeeld een festival), niet elk concert.
    if (item.categorie === 'festival' && dichtbij(item, gebied)) voeg('vandaag-lokaal');
    return uit;
  }
  if (item.soort === 'film') { voeg('agenda-films'); return uit; }
  if (item.soort === 'verkeer') {
    voeg('agenda-verkeer');
    const status = verkeerStatus(item, nu);
    const binnenkort = status === 'gepland' && item.start && new Date(item.start).getTime() - nu.getTime() < 24 * 3_600_000;
    const ernstig = item.ernst === 'hoog' || (item.type === 'afsluiting' && (item.wegen ?? []).some((w) => w.startsWith('A')));
    if ((status === 'actief' || binnenkort) && ernstig && (dichtbij(item, gebied) || (item.wegen ?? []).some((w) => gebied.termen.includes(w)))) voeg('vandaag-lokaal');
    if (status === 'actief' && ernstig && item.type === 'afsluiting' && (item.wegen ?? []).some((w) => w.startsWith('A'))) voeg('vandaag-nederland');
    return uit;
  }
  return uit;
}

function dichtbij(item, gebied) {
  if (item.lat == null || item.lon == null) return false;
  return afstandKm({ lat: item.lat, lon: item.lon }, gebied) <= gebied.straal_km;
}

/**
 * Aanbevolen bestemmingen voor een geteste koppeling, met de voorbeelden die elke bestemming zou krijgen.
 * Een bestemming wordt aanbevolen (voorgeselecteerd) als er voorbeelden naartoe gaan.
 */
export function aanbevelingen(inhoudtype, voorbeelden, ctx) {
  const mogelijk = PASSEND[inhoudtype] ?? [];
  const alles = new Set(mogelijk);
  return mogelijk.map((b) => {
    const naar = voorbeelden.filter((v) => routeer(v, alles, ctx).includes(b));
    const vast = b === 'vandaag-eigen' || b === 'volgen';
    return { bestemming: b, naam: BESTEMMINGEN[b], aanbevolen: naar.length > 0 && !vast ? true : vast && inhoudtype === 'nieuws', voorbeelden: naar.slice(0, 3).map((v) => v.titel), aantal: naar.length,
      reden: naar.length ? `${naar.length} van ${voorbeelden.length} voorbeelden passen hier` : 'geen van de voorbeelden past hier nu' };
  });
}
