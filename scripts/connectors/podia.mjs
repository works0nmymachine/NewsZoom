// Koppelingen met een eigen formaat: het filmrooster van LAB111 (XML met echte voorstellingstijden) en
// Ticketmaster Discovery (concerten en voorstellingen bij veel grote zalen; gratis sleutel nodig).
import { XMLParser } from 'fast-xml-parser';
import { evenementCategorie } from './categorie.mjs';

const lijst = (x) => (x == null || x === '' ? [] : [].concat(x));
const ontHtml = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** Inkorten op een zinseinde. */
const heleZinnen = (t, max) => { if (t.length <= max) return t; const k = t.slice(0, max); const n = Math.max(k.lastIndexOf('. '), k.lastIndexOf('! '), k.lastIndexOf('? ')); return n > max / 3 ? k.slice(0, n + 1) : `${k.trimEnd()}…`; };

/** Lokale tijd in Amsterdam ("2027-02-10", "21:00") → ISO in UTC, ook rond zomer- en wintertijd. */
export function amsterdamIso(dag, tijd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dag)) || !/^\d{1,2}:\d{2}$/.test(String(tijd))) return null;
  const gok = Date.parse(`${dag}T${String(tijd).padStart(5, '0')}:00Z`);
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Amsterdam', timeZoneName: 'longOffset' });
  const uren = (ms) => { const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(f.format(new Date(ms))); return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : 60; };
  const eerste = gok - uren(gok) * 60_000;
  return new Date(gok - uren(eerste) * 60_000).toISOString();
}

export function filmsUitLab111(xml, nu = new Date()) {
  const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', trimValues: true, parseTagValue: false, isArray: (n) => n === 'film' || n === 'showtime' || n === 'cinema' }).parse(xml);
  if (!doc?.schedule) throw new Error('LAB111: onverwacht formaat');
  return lijst(doc.schedule.film).flatMap((f) => {
    const voorstellingen = lijst(f.cinema).flatMap((c) => lijst(c.showtime)).map((s) => ({
      start: amsterdamIso(s.day, s.time), zaal: ontHtml(s.screen) || null, url: /^https:\/\//.test(String(s.bookinglink ?? '')) ? String(s.bookinglink) : null,
    })).filter((s) => s.start && new Date(s.start) > nu).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 60);
    const titel = ontHtml(f.title);
    if (!titel || !voorstellingen.length) return [];
    const special = /\b(festival|imagine|special|marathon|Q&A|inleiding|sneak|premi[eè]re)\b/i.test(`${titel} ${ontHtml(f.movie_tags)}`);
    return [{
      soort: 'film', extern_id: `lab111:${f.id}`, titel, beschrijving: heleZinnen(ontHtml(f.starring), 900), start: voorstellingen[0].start, eind: null, hele_dag: false,
      locatie: 'LAB111', plaats: 'Amsterdam', lat: 52.3653, lon: 4.8637, url: String(f.permalink ?? 'https://www.lab111.nl/'), prijs: null, gratis: null, status: 'gepland',
      categorie: special ? 'speciale-vertoning' : 'voorstelling',
      extra: { genre: ontHtml(f.genre).split(',').map((g) => g.trim()).filter(Boolean).slice(0, 4), regie: ontHtml(f.director).slice(0, 100) || undefined, duur: ontHtml(f.length) || undefined, voorstellingen },
    }];
  });
}

export const lab111 = {
  naam: 'LAB111 (filmrooster)',
  async haal(config, ctx) {
    const r = await ctx.ophalen(config.url, { headers: { accept: 'text/xml, application/xml' }, maxBytes: 8_000_000, timeoutMs: 30_000 });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const items = filmsUitLab111(r.body, ctx.nu ?? new Date());
    return { items, info: `${items.length} films, ${items.reduce((n, i) => n + i.extra.voorstellingen.length, 0)} voorstellingen` };
  },
};

const SEGMENT = { Music: 'livemuziek', 'Arts & Theatre': 'theater', Sports: 'sport' };
export function evenementUitTicketmaster(e) {
  const v = e?._embedded?.venues?.[0] ?? {};
  const d = e?.dates?.start ?? {};
  const c = e?.classifications?.[0] ?? {};
  const p = e?.priceRanges?.[0];
  const code = e?.dates?.status?.code;
  if (!e?.name || !(d.dateTime || d.localDate)) return null;
  return {
    soort: 'evenement', extern_id: `tm:${e.id}`, titel: String(e.name).slice(0, 500), beschrijving: String(e.info ?? '').slice(0, 1500),
    start: d.dateTime ? new Date(d.dateTime).toISOString() : amsterdamIso(d.localDate, d.localTime?.slice(0, 5) ?? '00:00'), eind: null, hele_dag: !d.dateTime && !d.localTime,
    locatie: v.name ? String(v.name).slice(0, 200) : null, plaats: v.city?.name ?? null, lat: Number(v.location?.latitude) || null, lon: Number(v.location?.longitude) || null,
    url: /^https:\/\//.test(String(e.url ?? '')) ? e.url : null, prijs: p?.min != null ? `vanaf ${Number(p.min).toLocaleString('nl-NL', { style: 'currency', currency: p.currency ?? 'EUR' })}` : null, gratis: null,
    status: code === 'cancelled' || code === 'canceled' ? 'geannuleerd' : code === 'postponed' || code === 'rescheduled' ? 'verplaatst' : code === 'offsale' ? 'uitverkocht' : 'gepland',
    categorie: c.family === true ? 'kinderen' : SEGMENT[c.segment?.name] ?? evenementCategorie(`${e.name} ${c.genre?.name ?? ''}`),
    extra: { genre: [c.genre?.name, c.subGenre?.name].filter((g) => g && g !== 'Undefined' && g !== 'Other') },
  };
}

export const ticketmaster = {
  naam: 'Ticketmaster',
  vereist: 'TICKETMASTER_API_KEY',
  async haal(config, ctx) {
    const key = ctx.env?.TICKETMASTER_API_KEY;
    if (!key) throw new Error('TICKETMASTER_API_KEY ontbreekt op de server (gratis via developer.ticketmaster.com).');
    const items = new Map();
    const van = `${new Date(ctx.nu ?? Date.now()).toISOString().slice(0, 19)}Z`;
    for (let n = 0; n < (config.max_paginas ?? 5); n++) {
      const q = new URLSearchParams({ apikey: key, countryCode: 'NL', latlong: `${config.lat ?? 52.3676},${config.lon ?? 4.9041}`, radius: String(config.straal_km ?? 30), unit: 'km', sort: 'date,asc', size: '200', page: String(n), startDateTime: van, locale: '*' });
      const r = await ctx.ophalen(`https://app.ticketmaster.com/discovery/v2/events.json?${q}`, { headers: { accept: 'application/json' }, maxBytes: 12_000_000, timeoutMs: 30_000 });
      // Nooit het adres in een foutmelding: daar staat de sleutel in.
      if (r.status === 401 || r.status === 403) throw new Error(`HTTP ${r.status}: Ticketmaster weigert de sleutel (TICKETMASTER_API_KEY)`);
      if (r.status === 429) throw new Error('HTTP 429: te veel verzoeken (limiet van de aanbieder)');
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      const j = JSON.parse(r.body);
      for (const e of j?._embedded?.events ?? []) { const x = evenementUitTicketmaster(e); if (x) items.set(x.extern_id, x); }
      if (n + 1 >= (j?.page?.totalPages ?? 1)) break;
    }
    return { items: [...items.values()], info: `${items.size} evenementen` };
  },
};
