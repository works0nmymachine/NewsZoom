// DATEX II v3 (NDW open data): situaties met wegafsluitingen, werkzaamheden, ongevallen en omleidingen.
// Grote bestanden (de planningsfeed is ~190 MB) worden als stroom gelezen en per <situation> verwerkt.
// Wegnummers staan in NDW niet in vaste velden, alleen in de toelichting; die halen we eruit (A10, N200).
import { zonderContact } from './verkeer-tekst.mjs';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { XMLParser } from 'fast-xml-parser';

import { wegNummers } from '../../src/lib/verkeer-groepen.mjs';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true, processEntities: true, trimValues: true });
const lijst = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const waarde = (x) => (x == null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x));

/** Teksten uit {values: {value: [...]}} in het Nederlands (of de eerste). */
function teksten(v) {
  return lijst(v?.values?.value).map((x) => ({ lang: x?.['@lang'], t: waarde(x) })).sort((a, b) => (a.lang === 'nl' ? -1 : b.lang === 'nl' ? 1 : 0)).map((x) => x.t).filter(Boolean);
}

/** Wegnummers uit vrije tekst: A10, A 10, N200, S100. */
export function wegenUit(tekst) {
  const uit = new Set();
  for (const m of String(tekst).matchAll(/(?:^|[^\p{L}\d])([ANS])\s?(\d{1,3})(?=$|[^\p{L}\d])/gu)) {
    const n = Number(m[2]);
    if (n > 0 && !(m[1] === 'A' && n > 79) && !(m[1] === 'S' && n > 200)) uit.add(`${m[1]}${n}`);
  }
  return [...uit];
}

/** Eerste coördinaat uit een locatie (posList "lat lon lat lon …" of pointCoordinates). */
function coordinaat(loc) {
  const s = JSON.stringify(loc ?? {});
  const pos = /"posList":"([-\d. ]+)"/.exec(s);
  if (pos) {
    const [lat, lon] = pos[1].trim().split(/\s+/).map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  const lat = /"latitude":"?([-\d.]+)/.exec(s);
  const lon = /"longitude":"?([-\d.]+)/.exec(s);
  return lat && lon ? { lat: Number(lat[1]), lon: Number(lon[1]) } : null;
}

/** Koers in graden (0 = noord) van punt a naar punt b. */
export function koersTussen(a, b) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const afstandKm = (a, b) => Math.hypot((b.lat - a.lat) * 111.2, (b.lon - a.lon) * 111.2 * Math.cos(a.lat * Math.PI / 180));

/**
 * Rijrichting uit de locatie: 'beide' als beide rijrichtingen getroffen zijn; anders, bij één rijrichting (alertC
 * 'aligned'), de koers uit een opgegeven bearing of uit de lijn (eerste naar laatste punt, minstens 150 m). Zonder
 * die aanwijzingen (zoals bij gemeentelijke straatafsluitingen) geen richting: de gegevens zeggen het dan niet.
 * @returns {{ richting: string | null, koers: number | null }}
 */
export function richtingUit(locatie) {
  const s = JSON.stringify(locatie ?? {});
  if (/"alertCAffectedDirection":"both"/.test(s)) return { richting: 'beide', koers: null };
  if (!/"alertCAffectedDirection":"aligned"/.test(s) && !/"alertCDirectionCoded":"(positive|negative)"/.test(s)) return { richting: null, koers: null };
  const bearing = /"bearing":"?(\d+(?:\.\d+)?)/.exec(s);
  if (bearing) return { richting: 'een', koers: Number(bearing[1]) % 360 };
  const punten = [...s.matchAll(/"posList":"([-\d. ]+)"/g)].flatMap((m) => {
    const n = m[1].trim().split(/\s+/).map(Number);
    const uit = [];
    for (let i = 0; i + 1 < n.length; i += 2) if (Number.isFinite(n[i]) && Number.isFinite(n[i + 1])) uit.push({ lat: n[i], lon: n[i + 1] });
    return uit;
  });
  if (punten.length >= 2 && afstandKm(punten[0], punten.at(-1)) >= 0.15) return { richting: 'een', koers: Math.round(koersTussen(punten[0], punten.at(-1))) };
  return { richting: null, koers: null };
}

const RANG = { afsluiting: 6, ongeval: 5, brug: 4, wegwerkzaamheden: 3, omleiding: 2, file: 2, obstakel: 1, evenement: 1, overig: 0 };

function soortVan(rec) {
  const type = String(rec['@type'] ?? '').replace(/^.*:/, '');
  const beheer = String(rec.roadOrCarriagewayOrLaneManagementType ?? '');
  const oorzaak = String(rec.cause?.causeType ?? '');
  if (type === 'Accident') return 'ongeval';
  if (type === 'ReroutingManagement') return 'omleiding';
  if (type === 'AbnormalTraffic') return 'file';
  if (type === 'VehicleObstruction' || type === 'GeneralObstruction' || type === 'AnimalPresenceObstruction') return 'obstakel';
  if (/bridge/i.test(beheer) || /bridgeSwing|bridgeOpening/i.test(JSON.stringify(rec))) return 'brug';
  if (/carriagewayClosures|roadClosed/i.test(beheer)) return oorzaak === 'publicEvent' ? 'evenement' : 'afsluiting';
  if (type === 'MaintenanceWorks' || type === 'ConstructionWorks' || /roadMaintenance|constructionWork|roadworks/i.test(oorzaak)) return 'wegwerkzaamheden';
  if (type === 'RoadOrCarriagewayOrLaneManagement' || type === 'SpeedManagement') return 'wegwerkzaamheden';
  if (oorzaak === 'publicEvent') return 'evenement';
  return 'overig';
}

/** @type {Record<string, string>} */
export const SOORT_NAAM = {
  afsluiting: 'Wegafsluiting', wegwerkzaamheden: 'Wegwerkzaamheden', ongeval: 'Ongeval', file: 'File', omleiding: 'Omleiding', brug: 'Brug',
  tunnel: 'Tunnel', trein: 'Trein', tram: 'Tram', metro: 'Metro', bus: 'Bus', obstakel: 'Obstakel op de weg', evenement: 'Afsluiting voor evenement', overig: 'Verkeersmelding',
};

const ERNST = { highest: 'hoog', high: 'hoog', medium: 'middel', low: 'laag', lowest: 'laag' };

/** Eén DATEX II-situatie → één verkeersmelding (records samengevoegd; de zwaarste soort telt). */
export function situatieNaarMelding(sit) {
  const records = lijst(sit.situationRecord);
  if (!records.length) return null;
  const soorten = records.map(soortVan);
  const commentaar = [...new Set(records.flatMap((r) => lijst(r.generalPublicComment).flatMap((c) => teksten(c.comment))))];
  let soort = soorten.reduce((a, b) => ((RANG[b] ?? 0) > (RANG[a] ?? 0) ? b : a), 'overig');
  // "De A10 is dicht" / "weg afgesloten" zonder rijstrookbeperking: een volledige afsluiting.
  const volledigDicht = /\b(is dicht|dicht\b|afgesloten|weg dicht)/i.test(commentaar.join(' ')) && !/rijstro(o|k)k/i.test(commentaar.join(' '));
  if (volledigDicht && (soort === 'wegwerkzaamheden' || soort === 'overig')) soort = 'afsluiting';
  const bronnen = [...new Set(records.flatMap((r) => teksten(r.source?.sourceName)))];
  const starts = records.map((r) => r.validity?.validityTimeSpecification?.overallStartTime).filter(Boolean).map(String).sort();
  const eindes = records.map((r) => r.validity?.validityTimeSpecification?.overallEndTime).filter(Boolean).map(String).sort();
  const statussen = records.map((r) => String(r.operatorActionStatus ?? ''));
  const geannuleerd = records.every((r) => /cancel/i.test(String(r.validity?.validityStatus ?? '')) || /cancel/i.test(String(r.operatorActionStatus ?? '')));
  const beeindigd = statussen.length > 0 && statussen.every((s) => /terminated|beingTerminated/i.test(s));
  const coord = coordinaat(records[0].locationReference);
  const { richting, koers } = richtingUit(records.map((r) => r.locationReference));
  const beheerder = bronnen[0] ?? null;
  const plaats = beheerder && /^Gemeente /i.test(beheerder) ? beheerder.replace(/^Gemeente\s+/i, '') : null;
  // Locatiereferenties kunnen een wegnummer of een wegnaam bevatten zonder publieke toelichting.
  const locWegen=[],locNamen=[];
  function leesLocatie(x){
    if(!x||typeof x!=='object')return;
    if(Array.isArray(x)){x.forEach(leesLocatie);return;}
    for(const [k,v] of Object.entries(x)){
      if(/^(roadNumber|roadName|roadIdentifier|roadNumberIdentifier|roadNumberOrName)$/i.test(k)){
        const t=waarde(v)||teksten(v).join(' ');
        if(t){locWegen.push(...wegNummers(t));if(/roadName/i.test(k)&&!/^[ANS]\s?\d{1,3}$/i.test(t))locNamen.push(t);}
      }
      leesLocatie(v);
    }
  }
  for(const r of records)leesLocatie(r.locationReference);
  const wegen = [...new Set([...locWegen,...wegenUit(commentaar.join(' '))])];
  let ernst = ERNST[String(sit.overallSeverity)] ?? 'laag';
  if (volledigDicht && wegen.some((w) => w.startsWith('A'))) ernst = 'hoog';
  const referentie = records.map((r) => r.situationRecordCreationReference).find(Boolean);
  const titel = `${SOORT_NAAM[soort]}${wegen.length ? ` ${wegen.slice(0, 3).join('/')}` : ''}${plaats ? ` · ${plaats}` : ''}`;
  return {
    soort: 'verkeer',
    extern_id: String(sit['@id']),
    type: soort,
    titel,
    beschrijving: zonderContact([...new Set([...commentaar,...locNamen])].join(' · ')).slice(0, 1500),
    wegen,
    start: starts[0] ?? null,
    eind: eindes.at(-1) ?? null,
    bron_status: statussen.find(Boolean) ?? null,
    geannuleerd,
    beeindigd,
    ernst,
    lat: coord?.lat ?? null,
    lon: coord?.lon ?? null,
    richting,
    koers,
    plaats,
    beheerder,
    versie: String(sit.situationVersionTime ?? records[0].situationRecordVersionTime ?? ''),
    // NDW gebruikt dezelfde creatiereferentie in actueel beeld en planning: dat is de sleutel om te ontdubbelen.
    ontdubbel_sleutel: referentie ? `ndw:${String(referentie)}` : null,
    // Tweede sleutel voor andere aanbieders: plek (±100 m) en startdag.
    plek_sleutel: coord && starts[0] ? `geo:${coord.lat.toFixed(3)},${coord.lon.toFixed(3)}:${String(starts[0]).slice(0, 10)}` : null,
  };
}

/** Status van een melding op dit moment. Opgeheven en geannuleerd zijn nooit "actief". */
export function verkeerStatus(m, nu = new Date()) {
  if (m.geannuleerd) return 'geannuleerd';
  if (m.opgeheven_at || m.beeindigd) return 'opgeheven';
  const t = nu.getTime();
  if (m.eind && new Date(m.eind).getTime() < t) return 'opgeheven';
  if (m.start && new Date(m.start).getTime() > t) return 'gepland';
  return 'actief';
}

/** Situaties uit een volledige XML-tekst (kleine bestanden en tests). */
export function parseDatex(xml) {
  const doc = parser.parse(xml);
  const payload = doc?.messageContainer?.payload ?? doc?.payload ?? {};
  return lijst(payload.situation).map(situatieNaarMelding).filter(Boolean);
}

/**
 * Leest een (gzip-)stroom situatie voor situatie. Houdt alleen de huidige situatie in het geheugen.
 * @param {NodeJS.ReadableStream} stroom
 * @param {(m: any) => void} perMelding
 * @param {{ max?: number }} [opties]
 */
export async function leesStroom(stroom, perMelding, { max = Infinity } = {}) {
  // De HTTP-laag kan gzip al hebben uitgepakt. Inspecteer de bytes, niet de URL.
  const iterator = stroom[Symbol.asyncIterator]();
  const delen = [];
  let lengte = 0;
  try {
    while (lengte < 2) {
      const { value, done } = await iterator.next();
      if (done) break;
      const deel = Buffer.from(value);
      delen.push(deel); lengte += deel.length;
    }
  } catch (e) { stroom.destroy?.(); throw e; }
  const kop = Buffer.concat(delen);
  const invoer = Readable.from((async function* () {
    try {
      yield kop;
      for (;;) {
        const { value, done } = await iterator.next();
        if (done) break;
        yield value;
      }
    } finally { await iterator.return?.(); }
  })(), { objectMode: false });
  const gzip = kop[0] === 0x1f && kop[1] === 0x8b;
  const bron = gzip ? invoer.compose(createGunzip()) : invoer;
  bron.setEncoding('utf8');
  let buffer = '';
  let aantal = 0;
  try {
  for await (const deel of bron) {
    buffer += deel;
    for (;;) {
      const begin = buffer.search(/<(?:\w+:)?situation[\s>]/);
      if (begin < 0) { buffer = buffer.slice(-200); break; }
      const eindMatch = /<\/(?:\w+:)?situation>/.exec(buffer.slice(begin));
      if (!eindMatch) { buffer = buffer.slice(begin); break; }
      const eind = begin + eindMatch.index + eindMatch[0].length;
      const stuk = buffer.slice(begin, eind);
      buffer = buffer.slice(eind);
      // Namespaces zijn in de stukjes niet gedeclareerd; removeNSPrefix maakt dat onschadelijk.
      const sit = parser.parse(stuk)?.situation;
      const m = sit ? situatieNaarMelding(sit) : null;
      if (m) { aantal++; perMelding(m); }
      if (aantal >= max) return aantal;
    }
  }
  return aantal;
  } finally { bron.destroy(); invoer.destroy(); stroom.destroy?.(); }
}

/** Valt een melding binnen het gebied (bbox [minLat, minLon, maxLat, maxLon]) of op een rijksweg (A-weg)? */
export function binnenGebied(m, bbox, metRijkswegen = true) {
  if (metRijkswegen && m.wegen.some((w) => w.startsWith('A'))) return true;
  if (!bbox || m.lat == null || m.lon == null) return !bbox;
  return m.lat >= bbox[0] && m.lon >= bbox[1] && m.lat <= bbox[2] && m.lon <= bbox[3];
}
