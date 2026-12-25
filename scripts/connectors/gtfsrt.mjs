// OV-storingen uit GTFS-Realtime (Alerts), zonder sleutel: gtfs.ovapi.nl (Stichting OpenGeo) bundelt de meldingen
// van NS/ProRail en de stads- en streekvervoerders. Protobuf, met een kleine eigen lezer: alleen de velden die we
// tonen. Gebruiksregels van de aanbieder: herkenbare user-agent, rustig ophalen (bij te vaak volgt HTTP 429).
export const VERVOERDERS = { GVB: 'GVB', EBS: 'EBS', CXX: 'Connexxion', ARR: 'Arriva', QBUZZ: 'Qbuzz', RET: 'RET', HTM: 'HTM', KEOLIS: 'Keolis', NS: 'Treinen (NS en andere)' };

/** Eén protobuf-bericht → { veldnummer: [waarden] }. Onbekende veldtypen stoppen het lezen van dat bericht. */
export function leesProto(b) {
  const uit = {};
  let i = 0;
  const varint = () => {
    let r = 0, f = 1, c;
    do { if (i >= b.length) throw new Error('GTFS-RT: onverwacht einde'); c = b[i++]; r += (c & 127) * f; f *= 128; } while (c > 127);
    return r;
  };
  while (i < b.length) {
    const k = varint();
    const veld = Math.floor(k / 8), type = k & 7;
    let v;
    if (type === 0) v = varint();
    else if (type === 2) { const n = varint(); if (i + n > b.length) throw new Error('GTFS-RT: onverwacht einde'); v = b.subarray(i, i + n); i += n; }
    else if (type === 5) { v = b.subarray(i, i + 4); i += 4; }
    else if (type === 1) { v = b.subarray(i, i + 8); i += 8; }
    else throw new Error('GTFS-RT: geen geldig bestand');
    (uit[veld] ??= []).push(v);
  }
  return uit;
}
const str = (b) => (b ? Buffer.from(b).toString('utf8') : '');
/** Tekst uit een TranslatedString: Nederlands als dat gemarkeerd is, anders de eerste. */
function vertaald(b) {
  if (!b) return '';
  const t = (leesProto(b)[1] ?? []).map((x) => { const p = leesProto(x); return { tekst: str(p[1]?.[0]), taal: str(p[2]?.[0]) }; });
  return (t.find((x) => /^nl/i.test(x.taal)) ?? t[0])?.tekst ?? '';
}
// GVB zet de Engelse vertaling achter " -- "; verwijzingen naar de eigen site zeggen niets extra's.
const schoon = (s) => String(s).split(/\s--\s/)[0].replace(/\s*Details:\s*\S+/gi, '').replace(/…$/u, '').replace(/\s+/g, ' ').trim();

export function ovType(tekst, vervoerder) {
  if (vervoerder === 'NS') return 'trein';
  const t = String(tekst);
  if (/\bmetro/i.test(t)) return 'metro';
  if (/\btram/i.test(t)) return 'tram';
  if (/\bbus|\bnachtbus|\blijn N?\d/i.test(t)) return 'bus';
  return vervoerder === 'GVB' ? 'tram' : 'bus';
}

/**
 * Alerts → meldingen. Een melding "deze halte" of "stopt hier niet" noemt geen halte en is zonder de haltekaart niet
 * te plaatsen; die laten we weg in plaats van iets onbegrijpelijks te tonen.
 */
export function meldingenUitGtfs(bytes, { vervoerders = ['GVB', 'NS'], nu = new Date() } = {}) {
  const feed = leesProto(bytes);
  if (!feed[1]) throw new Error('GTFS-RT: geen geldig bestand');
  const t = Math.floor(nu.getTime() / 1000);
  const uit = new Map();
  let onplaatsbaar = 0;
  for (const e of feed[2] ?? []) {
    const ent = leesProto(e);
    if (!ent[5]) continue;
    const id = str(ent[1]?.[0]);
    const vervoerder = id.startsWith('I+') ? 'NS' : /^KV15:([A-Z]+):/.exec(id)?.[1];
    if (!vervoerder || !vervoerders.includes(vervoerder)) continue;
    const a = leesProto(ent[5][0]);
    const perioden = (a[1] ?? []).map((p) => { const q = leesProto(p); return { van: q[1]?.[0] ?? null, tot: q[2]?.[0] ?? null }; });
    const periode = perioden.find((p) => (p.van ?? 0) <= t && (p.tot ?? Infinity) > t) ?? perioden.filter((p) => (p.van ?? 0) > t).sort((x, y) => x.van - y.van)[0] ?? (perioden.length ? null : { van: null, tot: null });
    if (!periode) continue;
    const kop = schoon(vertaald(a[10]?.[0])).replace(/\.$/, '');
    const uitleg = schoon(vertaald(a[11]?.[0]));
    const volledig = uitleg || kop;
    if (/\b(deze halte|stop(t|pen) hier niet)\b/i.test(volledig)) { onplaatsbaar++; continue; }
    // Servicemededelingen zonder gevolg voor de reis.
    if (/^(koffie|omroepstoring)/i.test(kop)) continue;
    const titel = (vervoerder === 'NS' ? kop : volledig.split(/(?<=[a-zà-ÿ0-9)])\.\s/i)[0].replace(/\.$/, '')).slice(0, 200);
    if (!titel) continue;
    const iso = (s) => (s ? new Date(s * 1000).toISOString() : null);
    const sleutel = `ov:${vervoerder}:${titel.toLowerCase()}:${String(iso(periode.van)).slice(0, 10)}`;
    if (uit.has(sleutel)) continue;
    uit.set(sleutel, {
      soort: 'verkeer', extern_id: sleutel.slice(0, 300), type: ovType(volledig, vervoerder), titel, beschrijving: volledig === titel ? '' : volledig.slice(0, 1500), wegen: [],
      start: iso(periode.van), eind: iso(periode.tot), bron_status: null, geannuleerd: false, beeindigd: false,
      ernst: /\b(geen (treinen|trams?|metro'?s?|bussen)|rijd(t|en) niet|rijden er (geen|bussen))\b/i.test(volledig) ? 'middel' : 'laag',
      lat: null, lon: null, plaats: vervoerder === 'GVB' || /\bAmsterdam\b/.test(`${titel} ${volledig}`) ? 'Amsterdam' : null,
      beheerder: vervoerder === 'NS' ? 'Treinen' : VERVOERDERS[vervoerder] ?? vervoerder, versie: '', ontdubbel_sleutel: sleutel.slice(0, 300), plek_sleutel: null,
    });
  }
  return { items: [...uit.values()], onplaatsbaar };
}

export const gtfsrt = {
  naam: 'GTFS-Realtime (OV-storingen)',
  async haal(config, ctx) {
    const r = await ctx.ophalen(config.url, { headers: { 'user-agent': 'NewsZoom/0.6 (+https://newszoom.craftstudio.work)', accept: '*/*' }, binair: true, maxBytes: 15_000_000, timeoutMs: 40_000 });
    if (r.status === 429) throw new Error('HTTP 429: te veel verzoeken (limiet van de aanbieder)');
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const { items, onplaatsbaar } = meldingenUitGtfs(Buffer.from(r.body), { vervoerders: config.vervoerders, nu: ctx.nu });
    return { items, info: `${items.length} OV-meldingen${onplaatsbaar ? `, ${onplaatsbaar} zonder haltenaam weggelaten` : ''}`, momentopname: true };
  },
};
