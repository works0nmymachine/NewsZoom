// Bronontdekking: van een naam, website, RSS-adres of API-endpoint naar geteste koppelingen met echte
// voorbeelden, versheid, kwaliteit en aanbevolen bestemmingen. Niets wordt aangenomen zonder test.
// Volgorde: bekend register → het opgegeven adres zelf → wat de pagina aanbiedt (feeds, iCal, JSON-LD,
// ingebedde JSON) → gangbare paden. Zonder kandidaten kan de AI-functie Diepgaand onderzoek zoeken (op verzoek).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CONNECTOREN, geblokkeerd, jsonLdObjecten, vindLijst } from '../connectors/index.mjs';
import { lijktFeed, vindFeedLinks } from '../veilig-ophalen.mjs';
import { domeinVan } from '../nieuws/normaliseer.mjs';
import { aanbevelingen } from './routering.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const normaal = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function register() {
  return JSON.parse(readFileSync(path.join(ROOT, 'data', 'bronnenregister.json'), 'utf8')).organisaties;
}

/** Organisatie in het register op naam, alias of domein (een verwijzing, bv. NDW → Rijkswaterstaat, wordt gevolgd). */
export function zoekOrganisatie({ naam, url }, lijst = register()) {
  const d = url ? domeinVan(url) : null;
  const n = normaal(naam);
  const namen = (o) => [o.naam, ...(o.alias ?? [])].map(normaal);
  // Domein, dan exacte naam, pas daarna een deel van een naam ("iamsterdam" zit ook in "raiamsterdam").
  const org = (d && lijst.find((o) => d === o.domein || d.endsWith(`.${o.domein}`)))
    || (n && lijst.find((o) => namen(o).includes(n)))
    || (n && n.length >= 4 && lijst.find((o) => namen(o).some((a) => a.includes(n))))
    || undefined;
  if (org?.verwijs) return { ...lijst.find((o) => o.naam === org.verwijs), via: org.naam };
  return org ?? null;
}

const SOORT_TYPE = { artikel: 'nieuws', evenement: 'evenementen', film: 'films', verkeer: 'verkeer' };

/** Kwaliteit: aandeel items met titel, datum en link; versheid: nieuwste datum en ouderdom in dagen. */
export function beoordeel(items, nu = new Date()) {
  if (!items.length) return { kwaliteit: 0, versheid: null, oordeel: 'leeg' };
  const datum = (i) => i.gepubliceerd ?? i.start ?? i.versie ?? null;
  const compleet = items.filter((i) => i.titel && datum(i) && (i.url || i.soort === 'verkeer')).length / items.length;
  const datums = items.map(datum).filter(Boolean).map((d) => new Date(d).getTime()).filter(Number.isFinite);
  const relevant = datums.filter((t) => t <= nu.getTime() + 400 * 86_400_000);
  const nieuwste = relevant.length ? Math.max(...relevant) : null;
  const toekomst = datums.filter((t) => t >= nu.getTime() - 86_400_000).length;
  const dagen = nieuwste ? Math.round((nu.getTime() - nieuwste) / 86_400_000) : null;
  const soort = items[0].soort;
  // Agenda en verkeer: actueel als er komende of lopende items zijn; nieuws: als het nieuwste item recent is.
  const actueel = soort === 'artikel' ? dagen !== null && dagen <= 7 : toekomst > 0 || items.some((i) => !i.eind || new Date(i.eind).getTime() > nu.getTime());
  return {
    kwaliteit: Math.round(compleet * 100), versheid: nieuwste ? { nieuwste: new Date(nieuwste).toISOString(), dagen, komend: toekomst } : null,
    oordeel: !actueel ? 'verouderd' : compleet < 0.5 ? 'onvolledig' : 'goed',
  };
}

/** Test één kandidaat met zijn connector; geeft voorbeelden, beoordeling en aanbevolen bestemmingen. */
export async function testKandidaat(k, ctx) {
  const connector = CONNECTOREN[k.connector];
  if (!connector) return { ...k, status: 'fout', fout: `Geen connector ${k.connector}` };
  if (connector.vereist && !ctx.env?.[connector.vereist]) return { ...k, status: 'key-nodig', fout: `Vraagt een API-key (${connector.vereist}) op de server.` };
  try {
    const r = await connector.haal({ ...k.config, max: 200, max_paginas: 1, max_volgen: Math.min(8, k.config.max_volgen ?? 8), max_lezen: 3000 }, ctx);
    const items = r.items;
    const inhoudtype = k.inhoudtype ?? SOORT_TYPE[items[0]?.soort] ?? 'nieuws';
    const b = beoordeel(items, ctx.nu);
    const voorbeelden = items.slice().sort((a, z) => String(z.gepubliceerd ?? z.start ?? '').localeCompare(String(a.gepubliceerd ?? a.start ?? ''))).slice(0, 40);
    return {
      ...k, status: items.length ? 'werkt' : 'leeg', inhoudtype, aantal: items.length, info: r.info, ...b,
      voorbeelden: voorbeelden.slice(0, 5).map((i) => ({ soort: i.soort, titel: i.titel, datum: i.gepubliceerd ?? i.start ?? null, url: i.url ?? null, plaats: i.plaats ?? null, categorie: i.categorie ?? i.type ?? null })),
      aanbevelingen: aanbevelingen(inhoudtype, voorbeelden, { nu: ctx.nu }),
    };
  } catch (e) {
    return { ...k, status: 'fout', fout: String(e?.message ?? e).slice(0, 300) };
  }
}

/** Wat biedt een adres aan? Detecteert het formaat en, bij HTML, de koppelingen op de pagina. */
export async function kandidatenUitAdres(url, ctx) {
  const r = await ctx.ophalen(url, { headers: { accept: '*/*' }, maxBytes: 4_000_000 });
  if (r.status >= 400) throw new Error(`HTTP ${r.status} bij ${url}`);
  if (geblokkeerd(r)) throw new Error('De site blokkeert automatische toegang (botcontrole); NewsZoom omzeilt dat niet');
  const body = String(r.body ?? '');
  const type = String(r.headers?.['content-type'] ?? '');
  const basis = r.url ?? url;
  const uit = [];
  const voeg = (k) => { if (!uit.some((x) => x.connector === k.connector && x.config.url === k.config.url && !!x.config.html === !!k.config.html)) uit.push(k); };
  if (lijktFeed(body)) voeg({ naam: 'RSS/Atom-feed', connector: 'rss', config: { url: basis }, bron: 'adres' });
  else if (/BEGIN:VCALENDAR/.test(body)) voeg({ naam: 'Agenda (iCalendar)', connector: 'ics', config: { url: basis }, bron: 'adres' });
  else if (/^\s*<\?xml|^\s*</.test(body) && /datex|situationPublication/i.test(body.slice(0, 3000))) voeg({ naam: 'Verkeersdata (DATEX II)', connector: 'datex2', config: { url: basis }, inhoudtype: 'verkeer', bron: 'adres' });
  else if (/json/.test(type) || /^\s*[[{]/.test(body)) {
    try { const data = JSON.parse(body); if (vindLijst(data) !== null || Array.isArray(data)) voeg({ naam: 'JSON-API', connector: 'json', config: { url: basis }, bron: 'adres' }); } catch { /* geen JSON */ }
  } else if (/^\s*<\?xml/.test(body)) voeg({ naam: 'XML', connector: 'xml', config: { url: basis }, bron: 'adres' });
  if (/<html|<!doctype html/i.test(body.slice(0, 2000))) {
    for (const f of vindFeedLinks(body, basis).slice(0, 3)) voeg({ naam: 'RSS/Atom-feed (aangeboden op de pagina)', connector: 'rss', config: { url: f }, bron: 'pagina' });
    for (const m of [...body.matchAll(/href="([^"]+\.ics(?:\?[^"]*)?)"/gi)].slice(0, 2)) voeg({ naam: 'Agenda (iCalendar)', connector: 'ics', config: { url: new URL(m[1].replace(/&amp;/g, '&'), basis).toString() }, bron: 'pagina' });
    const ld = jsonLdObjecten(body);
    if (ld.some((o) => /Event|Movie|ItemList|NewsArticle/.test(JSON.stringify(o['@type'] ?? '')))) voeg({ naam: 'Gestructureerde gegevens (schema.org)', connector: 'jsonld', config: { url: basis }, bron: 'pagina' });
    if (/__NEXT_DATA__|window\.__NUXT__/.test(body)) voeg({ naam: 'Ingebedde agendagegevens (JSON in de pagina)', connector: 'json', config: { url: basis, html: true, url_basis: new URL(basis).origin }, bron: 'pagina' });
  }
  return uit;
}

const GANGBAAR = ['/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/agenda.ics', '/events.ics', '/nieuws/rss'];

/**
 * Ontdekt en test koppelingen voor een invoer { naam?, url? }. ctx: { ophalen, env, nu }.
 * Geeft { organisatie, kandidaten, meldingen, ai_nodig }.
 */
export async function ontdek(invoer, ctx) {
  const meldingen = [];
  const org = zoekOrganisatie(invoer);
  const kandidaten = [];
  if (org) {
    if (org.via) meldingen.push(`${org.via} publiceert de data van ${org.naam}; ze zijn samen getoond.`);
    for (const f of org.feeds ?? []) kandidaten.push({ naam: f.naam, aanbieder: f.aanbieder, connector: f.connector, config: f.config, inhoudtype: f.inhoudtype, interval: f.interval, bron: 'register' });
    meldingen.push(...(org.meldingen ?? []));
  }
  const url = invoer.url?.trim();
  if (url) {
    try {
      kandidaten.push(...(await kandidatenUitAdres(url, ctx)));
      if (!kandidaten.some((k) => k.bron !== 'register')) {
        const origin = new URL(url).origin;
        for (const p of GANGBAAR) {
          try {
            const extra = await kandidatenUitAdres(origin + p, ctx);
            kandidaten.push(...extra.filter((k) => k.connector === 'rss' || k.connector === 'ics').map((k) => ({ ...k, bron: 'gangbaar pad' })));
            if (kandidaten.some((k) => k.bron === 'gangbaar pad')) break;
          } catch { /* pad bestaat niet */ }
        }
      }
    } catch (e) {
      meldingen.push(`Het adres kon niet worden gelezen: ${String(e?.message ?? e).slice(0, 200)}`);
    }
  }
  const getest = [];
  for (const [n, k] of kandidaten.entries()) getest.push({ id: `k${n + 1}`, ...(await testKandidaat(k, ctx)) });
  const organisatie = org
    ? { naam: org.naam, domein: org.domein, land: org.land, taal: org.taal, aanbieders: [...new Set((org.feeds ?? []).map((f) => f.aanbieder))], uit_register: true }
    : { naam: invoer.naam || (url ? domeinVan(url) : ''), domein: url ? domeinVan(url) : null, land: null, taal: null, aanbieders: [], uit_register: false };
  if (!getest.length) meldingen.push(org ? 'Voor deze organisatie zijn geen bruikbare koppelingen bekend.' : 'Geen koppelingen gevonden. Geef een website of feedadres op, of laat AI zoeken naar officiële databronnen.');
  return { organisatie, kandidaten: getest, meldingen, ai_nodig: !getest.some((k) => k.status === 'werkt') && !org };
}
