// Herbruikbare connectoren. Contract: haal(config, ctx) → { items, info } met genormaliseerde items:
//   artikel:   { soort: 'artikel', guid, url, titel, samenvatting, gepubliceerd, afbeelding, categorieen }
//   evenement: { soort: 'evenement'|'film', extern_id, titel, beschrijving, start, eind, hele_dag, locatie, plaats, lat, lon, url, prijs, gratis, status, categorie, extra }
//   verkeer:   zie connectors/datex2.mjs
// ctx.ophalen is altijd de SSRF-veilige ophaler. Connectoren gooien bij fouten; de sync legt dat vast.
import { XMLParser } from 'fast-xml-parser';
import { parseFeed } from '../feed-parser.mjs';
import { binnenGebied, leesStroom, parseDatex } from './datex2.mjs';
import { evenementCategorie, filmCategorie, tagsVan } from './categorie.mjs';
import { gtfsrt } from './gtfsrt.mjs';
import { lab111, ticketmaster } from './podia.mjs';

const UA = 'Mozilla/5.0 (compatible; NewsZoom/0.5; +https://newszoom.craftstudio.work)';
const KOP = { 'user-agent': UA, accept: '*/*' };

/** Waarde op een pad als 'a.b.0.c'; meerdere paden gescheiden door '|' (eerste die iets geeft). */
export function pad(obj, p) {
  if (!p) return undefined;
  for (const kandidaat of String(p).split('|')) {
    let v = obj;
    for (const stuk of kandidaat.split('.')) {
      if (v == null) break;
      v = v[stuk];
    }
    if (v != null && v !== '') return v;
  }
  return undefined;
}

// "$2f" is een verwijzing binnen een Next.js-pagina, geen tekst.
const tekst = (x, max = 2000) => (x == null || /^\$[0-9a-f]{1,4}$/.test(String(x)) ? '' : String(typeof x === 'object' ? (x['#text'] ?? x.name ?? x['@value'] ?? '') : x)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Ook tijdstempels in seconden of milliseconden sinds 1970.
const datumOf = (x) => { if (!x) return null; const n = /^\d{10}(\d{3})?$/.test(String(x)) ? Number(x) * (String(x).length === 10 ? 1000 : 1) : null; const d = new Date(n ?? String(x)); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const middernacht = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
/** Alleen een datum, zonder tijd? "2027-01-02", of een tijdstempel op middernacht in Amsterdam. */
const alleenDag = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x ?? '')) || (/^\d{10}(\d{3})?$/.test(String(x ?? '')) && middernacht.format(new Date(datumOf(x))) === '00:00');
/** Eindigt iets op middernacht van een latere dag, dan hoort die dag er nog bij ("t/m 2 januari"). */
const eindVan = (eind, start) => { const e = datumOf(eind); return e && /^\d{10}/.test(String(eind)) && alleenDag(eind) && e > (datumOf(start) ?? e) ? new Date(Date.parse(e) + 86_340_000).toISOString() : e; };
const absoluut = (u, basis) => { try { return u ? new URL(String(u), basis).toString() : null; } catch { return null; } };

async function tekstVan(ctx, url, extraKop = {}) {
  const r = await ctx.ophalen(url, { headers: { ...KOP, ...extraKop } });
  if (r.status === 401 || r.status === 403) throw new Error(`HTTP ${r.status}: toegang geweigerd (key of toestemming nodig)`);
  if (r.status === 429) throw new Error('HTTP 429: te veel verzoeken (limiet van de aanbieder)');
  if (geblokkeerd(r)) throw new Error('De site blokkeert automatische toegang (botcontrole); NewsZoom omzeilt dat niet');
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return { body: r.body, url: r.url, headers: r.headers };
}

/** Een botcontrole (bijvoorbeeld AWS WAF of Cloudflare) in plaats van de pagina zelf. */
export function geblokkeerd(r) {
  const h = r.headers ?? {};
  return !!h['x-amzn-waf-action'] || h['cf-mitigated'] === 'challenge' || (r.status === 202 && !String(r.body ?? '').trim());
}

// ---------- RSS en Atom ----------
const rss = {
  naam: 'RSS/Atom',
  async haal(config, ctx) {
    const { body } = await tekstVan(ctx, config.url, { accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5' });
    const items = parseFeed(body).map((i) => ({ soort: 'artikel', ...i }));
    return { items, info: `${items.length} berichten` };
  },
};

// ---------- JSON-API's (en JSON in een HTML-pagina, zoals Next.js __NEXT_DATA__) ----------
/** Zoekt in een JSON-boom de grootste lijst met objecten die een datum- of titelveld hebben. */
export function vindLijst(obj, diepte = 0) {
  let beste = null;
  const kijk = (o, p, d) => {
    if (d > 10 || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) {
      if (o.length >= 2 && o[0] && typeof o[0] === 'object') {
        const s = JSON.stringify(o[0]).slice(0, 3000);
        const score = o.length * ((/"(start|startDate|start_date|startdatum|datum|date|begin)"/i.test(s) ? 3 : 1) + (/"(title|titel|name|naam|summary)"/i.test(s) ? 1 : 0));
        if (!beste || score > beste.score) beste = { pad: p, score, n: o.length };
      }
      o.slice(0, 3).forEach((x, i) => kijk(x, `${p}.${i}`, d + 1));
      return;
    }
    for (const k of Object.keys(o)) kijk(o[k], p ? `${p}.${k}` : k, d + 1);
  };
  kijk(obj, '', diepte);
  return beste?.pad ?? null;
}

const VELDEN_GOK = {
  titel: 'attributes.name|attributes.title|title|titel|name|naam|summary',
  beschrijving: 'attributes.subtitle|attributes.description|description|omschrijving|beschrijving|subtitle',
  start: 'attributes.startDate|attributes.startTime|startDate|start_date|startdatum|start|datum|date|begin',
  eind: 'attributes.endDate|endDate|end_date|einddatum|eind|end',
  url: 'attributes.url|url|link|href|_links.self.href',
  locatie: 'attributes.location|location.name|locatie|location|venue.name|venue',
  geannuleerd: 'attributes.isCancelled|isCancelled|cancelled|geannuleerd',
  categorie: 'attributes.profile|category|categorie|type|genre',
  id: 'id|uid|guid|_id',
  prijs: 'attributes.price|price|prijs',
};

/** Next.js App Router: de gegevens staan verspreid over self.__next_f.push-stukken; pak de lijst met deze sleutel. */
function lijstUitNextStroom(html, sleutels) {
  let t = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) t += JSON.parse(m[1]);
  for (const k of sleutels) {
    for (let i = t.indexOf(`"${k}":[{`); i >= 0; i = t.indexOf(`"${k}":[{`, i + 1)) {
      const begin = i + k.length + 3;
      let diep = 0, inTekst = false;
      for (let j = begin; j < t.length; j++) {
        const c = t[j];
        if (inTekst) { if (c === '\\') j++; else if (c === '"') inTekst = false; continue; }
        if (c === '"') inTekst = true;
        else if (c === '[' || c === '{') diep++;
        else if ((c === ']' || c === '}') && --diep === 0) { try { return { [k]: JSON.parse(t.slice(begin, j + 1)) }; } catch { break; } }
      }
    }
  }
  return null;
}

function haalJsonUitHtml(html, sleutel) {
  const nd = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (nd) return JSON.parse(nd[1]);
  const nuxt = /window\.__NUXT__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/.exec(html);
  if (nuxt) return JSON.parse(nuxt[1]);
  const stroom = lijstUitNextStroom(html, [sleutel, 'agenda', 'events', 'evenementen', 'items'].filter((k) => /^\w+$/.test(k ?? '')));
  if (stroom) return stroom;
  throw new Error('Geen ingebedde JSON-gegevens gevonden op de pagina.');
}

const json = {
  naam: 'JSON',
  async haal(config, ctx) {
    const items = [];
    let url = config.url;
    let paginas = 0;
    while (url && paginas < (config.max_paginas ?? 3)) {
      paginas++;
      const { body, url: echteUrl } = await tekstVan(ctx, url, { accept: config.html ? 'text/html' : 'application/json, application/hal+json;q=0.9, */*;q=0.5', ...(config.headers ?? {}) });
      const data = config.html ? haalJsonUitHtml(body, config.items) : JSON.parse(body);
      const lijstPad = config.items ?? vindLijst(data);
      const rijen = lijstPad ? pad(data, lijstPad) : Array.isArray(data) ? data : null;
      if (!Array.isArray(rijen)) throw new Error('Geen lijst met items gevonden in de JSON.');
      const v = { ...VELDEN_GOK, ...(config.velden ?? {}) };
      for (const r of rijen.slice(0, config.max ?? 500)) {
        const titel = tekst(pad(r, v.titel), 500);
        if (!titel) continue;
        const soort = config.soort ?? 'evenement';
        const link = absoluut(pad(r, v.url), config.url_basis ?? echteUrl);
        if (soort === 'artikel') {
          items.push({ soort, guid: String(pad(r, v.id) ?? link ?? titel), url: link ?? echteUrl, titel, samenvatting: tekst(pad(r, v.beschrijving), 600), gepubliceerd: datumOf(pad(r, v.start)) ?? new Date().toISOString(), categorieen: [] });
          continue;
        }
        const ruwCat = tekst(pad(r, v.categorie), 80);
        const beschrijving = tekst(pad(r, v.beschrijving));
        const tags = tagsVan(pad(r, 'attributes.tags|tags'));
        const geo = r.geometry?.type === 'Point' ? r.geometry.coordinates : null;
        items.push({
          soort, extern_id: String(pad(r, v.id) ?? link ?? `${titel}|${pad(r, v.start)}`).slice(0, 300), titel, beschrijving,
          start: datumOf(pad(r, v.start)), eind: eindVan(pad(r, v.eind), pad(r, v.start)), hele_dag: alleenDag(pad(r, v.start)),
          locatie: tekst(pad(r, v.locatie), 200) || config.locatie || null, plaats: config.plaats ?? null,
          lat: geo && Math.abs(geo[1]) <= 90 ? geo[1] : config.lat ?? null, lon: geo && Math.abs(geo[0]) <= 180 ? geo[0] : config.lon ?? null,
          url: link, prijs: tekst(pad(r, v.prijs), 60) || null, gratis: /gratis|free/i.test(String(pad(r, v.prijs) ?? '')) || null,
          status: pad(r, v.geannuleerd) === true || /cancel|afgelast/i.test(String(pad(r, 'attributes.status|status') ?? '')) ? 'geannuleerd'
            : /uitverkocht|sold ?out/i.test(String(pad(r, 'attributes.status|status') ?? '')) ? 'uitverkocht' : 'gepland',
          categorie: soort === 'film' ? filmCategorie(`${titel} ${beschrijving}`) : evenementCategorie(`${titel} ${beschrijving} ${ruwCat} ${tags.join(' ')}`, config.categorie_hint),
          extra: { ruwe_categorie: ruwCat || undefined, tags: tags.length ? tags : undefined },
        });
      }
      const volgende = config.volgende ? pad(data, config.volgende) : null;
      url = volgende ? absoluut(volgende, echteUrl) : null;
    }
    return { items, info: `${items.length} items` };
  },
};

// ---------- iCalendar (.ics) ----------
export function parseIcs(tekstIcs) {
  const regels = String(tekstIcs).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const uit = [];
  let e = null;
  const ontsnap = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  const tijd = (k, v) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(v);
    if (!m) return null;
    if (!m[4]) return { iso: `${m[1]}-${m[2]}-${m[3]}`, heleDag: true };
    // Zonder Z: lokale tijd (TZID of zwevend) → Europe/Amsterdam, benaderd met de winter/zomertijd van die dag.
    const lokaal = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
    if (m[7]) return { iso: `${lokaal}Z`, heleDag: false };
    const d = new Date(`${lokaal}Z`);
    const offset = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Amsterdam', timeZoneName: 'shortOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
    const uur = Number(/GMT([+-]\d+)/.exec(offset)?.[1] ?? 1);
    return { iso: new Date(d.getTime() - uur * 3_600_000).toISOString(), heleDag: false, k };
  };
  for (const r of regels) {
    if (r === 'BEGIN:VEVENT') { e = {}; continue; }
    if (r === 'END:VEVENT') { if (e) uit.push(e); e = null; continue; }
    if (!e) continue;
    const i = r.indexOf(':');
    if (i < 0) continue;
    const [k] = r.slice(0, i).split(';');
    e[k.toUpperCase()] = r.slice(i + 1);
  }
  return uit.map((x) => {
    const s = x.DTSTART ? tijd('start', x.DTSTART) : null;
    const t = x.DTEND ? tijd('eind', x.DTEND) : null;
    const geo = x.GEO ? x.GEO.split(/[;,]/).map(Number) : null;
    return { uid: x.UID, titel: ontsnap(x.SUMMARY ?? ''), beschrijving: ontsnap(x.DESCRIPTION ?? ''), start: s?.iso ?? null, eind: t?.iso ?? null, hele_dag: !!s?.heleDag,
      locatie: ontsnap(x.LOCATION ?? '') || null, url: x.URL ?? null, geannuleerd: /CANCELLED/i.test(x.STATUS ?? ''), lat: geo?.[0] ?? null, lon: geo?.[1] ?? null };
  });
}

const ics = {
  naam: 'iCalendar',
  async haal(config, ctx) {
    const { body } = await tekstVan(ctx, config.url, { accept: 'text/calendar, */*' });
    const items = parseIcs(body).filter((e) => e.titel).map((e) => ({
      soort: config.soort ?? 'evenement', extern_id: String(e.uid ?? `${e.titel}|${e.start}`).slice(0, 300), titel: e.titel.slice(0, 500), beschrijving: e.beschrijving.slice(0, 2000),
      start: e.start, eind: e.eind, hele_dag: e.hele_dag, locatie: e.locatie, plaats: config.plaats ?? null, lat: e.lat, lon: e.lon, url: e.url, prijs: null, gratis: null,
      status: e.geannuleerd ? 'geannuleerd' : 'gepland', categorie: evenementCategorie(`${e.titel} ${e.beschrijving}`, config.categorie_hint), extra: {},
    }));
    return { items, info: `${items.length} agenda-items` };
  },
};

// ---------- schema.org JSON-LD (Event, Movie, ScreeningEvent, NewsArticle) ----------
export function jsonLdObjecten(html) {
  const uit = [];
  for (const m of String(html).matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1].trim());
      const plat = (x) => (Array.isArray(x) ? x.flatMap(plat) : x?.['@graph'] ? plat(x['@graph']) : [x]);
      // Ook geneste objecten (CollectionPage.mainEntity → ItemList, WebPage.mainEntity → Event); ListItem zelf niet.
      const genest = (o, diep = 0) => (diep > 3 || !o || typeof o !== 'object' ? [] : ['mainEntity', 'hasPart', 'about', 'subjectOf']
        .flatMap((k) => [].concat(o[k] ?? [])).filter((x) => x && typeof x === 'object' && x['@type']).flatMap((x) => [x, ...genest(x, diep + 1)]));
      for (const o of plat(v).filter(Boolean)) uit.push(o, ...genest(o));
    } catch { /* ongeldige JSON-LD overslaan */ }
  }
  return uit;
}
const isType = (o, re) => [].concat(o?.['@type'] ?? []).some((t) => re.test(String(t)));

function ldNaarItem(o, basis, config) {
  if (isType(o, /Movie/)) {
    return { soort: 'film', extern_id: String(o.url ?? o['@id'] ?? o.name).slice(0, 300), titel: tekst(o.name, 300), beschrijving: tekst(o.description),
      start: datumOf(o.datePublished ?? o.dateCreated), eind: null, hele_dag: true, locatie: config.locatie ?? null, plaats: config.plaats ?? null, lat: null, lon: null,
      url: absoluut(o.url, basis), prijs: null, gratis: null, status: 'gepland', categorie: 'release',
      extra: { genre: [].concat(o.genre ?? []).slice(0, 4), regie: tekst(o.director?.name ?? o.director?.[0]?.name, 100) || undefined } };
  }
  if (isType(o, /Event/)) {
    const loc = [].concat(o.location ?? [])[0] ?? {};
    const prijs = [].concat(o.offers ?? [])[0]?.price;
    const film = isType(o, /ScreeningEvent/);
    return { soort: film ? 'film' : 'evenement', extern_id: String(o['@id'] ?? o.url ?? `${o.name}|${o.startDate}`).slice(0, 300), titel: tekst(o.name, 500), beschrijving: tekst(o.description),
      start: datumOf(o.startDate), eind: datumOf(o.endDate), hele_dag: /^\d{4}-\d{2}-\d{2}$/.test(String(o.startDate ?? '')), locatie: tekst(loc.name, 200) || null,
      plaats: tekst(loc.address?.addressLocality, 100) || config.plaats || null, lat: Number(loc.geo?.latitude) || null, lon: Number(loc.geo?.longitude) || null,
      url: absoluut(o.url, basis), prijs: prijs != null ? String(prijs) : null, gratis: prijs != null ? Number(prijs) === 0 : null,
      status: /Cancelled/i.test(String(o.eventStatus ?? '')) ? 'geannuleerd' : /Rescheduled|Postponed/i.test(String(o.eventStatus ?? '')) ? 'verplaatst' : 'gepland',
      categorie: film ? 'speciale-vertoning' : evenementCategorie(`${o.name} ${o.description ?? ''} ${[].concat(o['@type']).join(' ')}`, config.categorie_hint), extra: {} };
  }
  if (isType(o, /NewsArticle|Article|BlogPosting/)) {
    return { soort: 'artikel', guid: String(o.url ?? o['@id'] ?? o.headline), url: absoluut(o.url, basis), titel: tekst(o.headline ?? o.name, 500), samenvatting: tekst(o.description, 600),
      gepubliceerd: datumOf(o.datePublished) ?? new Date().toISOString(), categorieen: [] };
  }
  return null;
}

const jsonld = {
  naam: 'Schema.org (JSON-LD)',
  async haal(config, ctx) {
    const { body, url } = await tekstVan(ctx, config.url, { accept: 'text/html' });
    const objecten = jsonLdObjecten(body);
    const items = objecten.map((o) => ldNaarItem(o, url, config)).filter((x) => x?.titel);
    // Een ItemList met links (bijvoorbeeld de films van een bioscoop): de pagina's volgen, begrensd.
    const lijstLinks = objecten.filter((o) => isType(o, /ItemList/)).flatMap((o) => [].concat(o.itemListElement ?? []).map((e) => e.url ?? e.item?.url)).filter(Boolean);
    for (const link of lijstLinks.slice(0, config.max_volgen ?? 25)) {
      try {
        const p = await tekstVan(ctx, absoluut(link, url), { accept: 'text/html' });
        for (const o of jsonLdObjecten(p.body)) { const it = ldNaarItem(o, p.url, config); if (it?.titel) items.push(it); }
      } catch { /* één pagina die faalt, stopt de rest niet */ }
    }
    const uniek = [...new Map(items.map((i) => [i.extern_id ?? i.guid, i])).values()];
    return { items: uniek, info: `${uniek.length} items uit JSON-LD${lijstLinks.length ? ` (${Math.min(lijstLinks.length, config.max_volgen ?? 25)} pagina's gevolgd)` : ''}` };
  },
};

// ---------- Algemene XML (item-element en veldnamen in de configuratie) ----------
const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true, trimValues: true });
const xml = {
  naam: 'XML',
  async haal(config, ctx) {
    const { body } = await tekstVan(ctx, config.url, { accept: 'application/xml, text/xml' });
    if (/<(\w+:)?situation[\s>]/.test(body) && /datex/i.test(body)) return datex2.verwerk(parseDatex(body), config);
    const doc = xmlParser.parse(body);
    const rijen = [].concat(pad(doc, config.items ?? vindLijst(doc) ?? '') ?? []);
    const v = { ...VELDEN_GOK, ...(config.velden ?? {}) };
    const items = rijen.map((r) => ({ soort: config.soort ?? 'evenement', extern_id: String(pad(r, v.id) ?? pad(r, v.titel)).slice(0, 300), titel: tekst(pad(r, v.titel), 500),
      beschrijving: tekst(pad(r, v.beschrijving)), start: datumOf(pad(r, v.start)), eind: datumOf(pad(r, v.eind)), hele_dag: false, locatie: tekst(pad(r, v.locatie), 200) || null,
      plaats: config.plaats ?? null, lat: null, lon: null, url: absoluut(pad(r, v.url), config.url), prijs: null, gratis: null, status: 'gepland',
      categorie: evenementCategorie(tekst(pad(r, v.titel)), config.categorie_hint), extra: {} })).filter((i) => i.titel);
    return { items, info: `${items.length} items` };
  },
};

// ---------- DATEX II (NDW) ----------
const datex2 = {
  naam: 'DATEX II (NDW)',
  verwerk(meldingen, config) {
    const bbox = config.bbox ?? null;
    const maxDagen = config.max_dagen_vooruit ?? 120;
    const grens = Date.now() + maxDagen * 86_400_000;
    const items = meldingen.filter((m) => binnenGebied(m, bbox, config.rijkswegen !== false) && (!m.start || new Date(m.start).getTime() < grens)).slice(0, config.max ?? 20000);
    return { items, info: `${meldingen.length} situaties, ${items.length} binnen het gebied`, momentopname: !!config.momentopname };
  },
  async haal(config, ctx) {
    if (config.stroom && ctx.ophalenStroom) {
      const r = await ctx.ophalenStroom(config.url, { headers: KOP, maxBytes: 80_000_000, timeoutMs: 120_000 });
      if (r.status !== 200) { r.stream?.resume?.(); throw new Error(`HTTP ${r.status}`); }
      const alle = [];
      const bbox = config.bbox ?? null;
      // Bij een test (max gezet) stopt het lezen zodra er genoeg situaties zijn bekeken.
      await leesStroom(r.stream, (m) => { if (binnenGebied(m, bbox, config.rijkswegen !== false)) alle.push(m); }, { max: config.max_lezen ?? Infinity });
      return datex2.verwerk(alle, { ...config, bbox: null });
    }
    const r = await ctx.ophalen(config.url, { headers: KOP, binair: true, maxBytes: 30_000_000, timeoutMs: 60_000 });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const { gunzipSync } = await import('node:zlib');
    const bytes = Buffer.from(r.body);
    const tekstXml = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 256_000_000 }) : bytes).toString('utf8');
    return datex2.verwerk(parseDatex(tekstXml), config);
  },
};

// ---------- NS Reisinformatie (storingen en werkzaamheden; key nodig) ----------
const ns = {
  naam: 'NS Reisinformatie',
  vereist: 'NS_API_KEY',
  async haal(config, ctx) {
    const key = ctx.env?.NS_API_KEY;
    if (!key) throw new Error('NS_API_KEY ontbreekt op de server (gratis aan te vragen via apiportal.ns.nl).');
    const { body } = await tekstVan(ctx, config.url ?? 'https://gateway.apiportal.ns.nl/reisinformatie-api/api/v3/disruptions?isActive=true', { 'Ocp-Apim-Subscription-Key': key, accept: 'application/json' });
    const data = JSON.parse(body);
    const items = [].concat(data ?? []).map((d) => {
      const span = [].concat(d.timespans ?? [])[0] ?? {};
      return { soort: 'verkeer', extern_id: String(d.id), type: 'trein', titel: tekst(d.title, 300) || 'Treinstoring', beschrijving: tekst(span.situation?.label ?? d.summaryAdditionalTravelTime?.label ?? ''),
        wegen: [], start: datumOf(span.start ?? d.start), eind: datumOf(span.end ?? d.end), bron_status: d.isActive ? 'actief' : null, geannuleerd: false, beeindigd: d.isActive === false,
        ernst: d.type === 'CALAMITY' ? 'hoog' : d.type === 'DISRUPTION' ? 'middel' : 'laag', lat: null, lon: null, plaats: null, beheerder: 'NS', versie: datumOf(d.registrationTime) ?? '',
        ontdubbel_sleutel: `ns:${d.id}`, plek_sleutel: null };
    });
    return { items, info: `${items.length} storingen en werkzaamheden`, momentopname: true };
  },
};

// ---------- TMDB (bioscoopreleases in Nederland; key nodig) ----------
const tmdb = {
  naam: 'The Movie Database',
  vereist: 'TMDB_API_KEY',
  async haal(config, ctx) {
    const key = ctx.env?.TMDB_API_KEY;
    if (!key) throw new Error('TMDB_API_KEY ontbreekt op de server.');
    const items = [];
    for (const lijstNaam of ['now_playing', 'upcoming']) {
      const { body } = await tekstVan(ctx, `https://api.themoviedb.org/3/movie/${lijstNaam}?region=NL&language=nl-NL&api_key=${encodeURIComponent(key)}`, { accept: 'application/json' });
      for (const f of JSON.parse(body).results ?? []) {
        items.push({ soort: 'film', extern_id: `tmdb:${f.id}`, titel: tekst(f.title, 300), beschrijving: tekst(f.overview), start: datumOf(f.release_date), eind: null, hele_dag: true,
          locatie: null, plaats: null, lat: null, lon: null, url: `https://www.themoviedb.org/movie/${f.id}`, prijs: null, gratis: null, status: 'gepland', categorie: 'release', extra: {} });
      }
    }
    return { items, info: `${items.length} films` };
  },
};

export const CONNECTOREN = { rss, json, ics, jsonld, xml, datex2, gtfsrt, ns, lab111, tmdb, ticketmaster };
export const CONNECTOR_NAMEN = Object.fromEntries(Object.entries(CONNECTOREN).map(([k, v]) => [k, v.naam]));
