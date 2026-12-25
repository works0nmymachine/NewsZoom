import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cache } from 'react';
import { negeren } from '../../scripts/feed-parser.mjs';
import { pool } from './db';
import { herkenOnderwerpen, koppelVerhaal, zonderAccenten, type Herkomst } from './herkenning';
import { pasAanpassingenToe, type Aanpassing } from './verhalen-beheer';
import { inhoud, type Item, type Samengevoegd } from './inhoud';

type FeedBron = {
  id: string; naam: string; homepage: string; soort: string; reikwijdte: Item['reikwijdte']; gebied: string | null;
  onderwerpen: string[]; laatste_controle: Date | null; laatste_succes: Date | null; laatste_fout: string | null;
  taal: 'nl' | 'en'; uitgever: string | null; laatste_aantal: number | null;
};

type FeedConfig = { id: string; uitgever?: string; negeer?: { titels?: string[]; categorieen?: string[] }; vak?: boolean };

/** data/feeds.json zelf: uitgever en ruisfilter gelden zo ook voor berichten van vóór een wijziging. */
function feedConfig(): Map<string, FeedConfig> {
  try {
    const { bronnen } = JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'feeds.json'), 'utf8')) as { bronnen: FeedConfig[] };
    return new Map(bronnen.map((b) => [b.id, b]));
  } catch {
    return new Map();
  }
}

const feedBronnen = cache(async (): Promise<FeedBron[]> => {
  try {
    const { rows } = await pool().query(`SELECT * FROM nz_feedbronnen WHERE actief ORDER BY naam`);
    return rows;
  } catch {
    return []; // tabel bestaat nog niet (migratie niet gedraaid): alleen voorbeeldset
  }
});

/** Zet een numerieke entiteit om, maar alleen bij een geldig teken (geen NUL, geen surrogaat, niet boven U+10FFFF). */
const teken = (n: number, origineel: string) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : origineel);

/** Numerieke HTML-entiteiten die oudere ingestrondes niet omzetten (&#039;, &#8216;). */
const ontsleutel = (t: string) => t
  .replace(/&#(\d+);/g, (m, n) => teken(Number(n), m))
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => teken(parseInt(n, 16), m));

// Herkenning per feedbericht hoeft maar één keer: dezelfde id en kop geven dezelfde uitkomst.
// Leeg zodra de voorbeeldset (met de koppel-trefwoorden) opnieuw is ingelezen.
const herkend = new Map<string, { onderwerpen: Herkomst[]; verhaal?: string }>();
let herkendVoor: Samengevoegd | null = null;
let aangepast: { bron: Samengevoegd; sleutel: string; waarde: Samengevoegd } | null = null;

/** Voorbeeldset met de bewerkingen en verwijderingen uit Verhalen beheren; hetzelfde object zolang niets verandert. */
async function verhalenAangepast(bron: Samengevoegd): Promise<Samengevoegd> {
  const rijen = (await pool().query(`SELECT * FROM nz_verhaal_aanpassingen`).catch(() => ({ rows: [] }))).rows as Aanpassing[];
  const sleutel = rijen.map((r) => `${r.verhaal}:${new Date(r.gewijzigd_at).getTime()}`).sort().join('|');
  if (aangepast?.bron === bron && aangepast.sleutel === sleutel) return aangepast.waarde;
  aangepast = { bron, sleutel, waarde: pasAanpassingenToe(bron, rijen) };
  return aangepast.waarde;
}

/** Alle verhalen met bewerkingen en eigen verhalen, zonder de feedberichten te laden. */
export const verhalenNu = async () => (await verhalenAangepast(inhoud())).verhalen;

/**
 * Oudere berichten bij een verhaal (vóór de laatste 7 dagen, zolang ze bewaard zijn), met dezelfde trefwoordregel
 * als het label. De database zoekt grof op één woord per groep; koppelVerhaal beslist.
 */
export async function eerderBijVerhaal(id: string, maximaal = 60): Promise<{ id: string; titel: string; uitgever: string; gepubliceerd: string }[]> {
  const verhalen = await verhalenNu();
  const koppelbaar = [...verhalen.values()].filter((v) => v.koppel?.length);
  const groepen = verhalen.get(id)?.koppel ?? [];
  if (!groepen.length) return [];
  // Klinkers als jokerteken: "Oekraine" vindt zo ook "Oekraïne". Grof, want koppelVerhaal beslist hierna.
  const zoek = [...new Set(groepen.map((g) => [...g].sort((a, b) => b.length - a.length)[0].replace(/\$$/, '')))]
    .map((t) => `%${zonderAccenten(t).replace(/[\\%]/g, '\\$&').replace(/[aeiouy]/gi, '_')}%`);
  const { rows } = await pool().query(
    `SELECT f.id, f.titel, coalesce(f.samenvatting, '') AS samenvatting, f.gepubliceerd, u.naam AS uitgever FROM nz_feeditems f
     JOIN nz_feedbronnen b ON b.id = f.bron AND b.actief
     JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
     WHERE f.gepubliceerd <= now() - interval '7 days' AND f.syndicatie_van IS NULL AND (f.titel ILIKE ANY($1::text[]) OR f.samenvatting ILIKE ANY($1::text[]))
     ORDER BY f.gepubliceerd DESC LIMIT 1500`, [zoek],
  ).catch(() => ({ rows: [] }));
  const gezien = new Set<string>();
  const uit = [];
  for (const r of rows) {
    const titel = ontsleutel(r.titel);
    const k = zonderAccenten(titel).toLowerCase();
    if (gezien.has(k) || koppelVerhaal({ titel, samenvatting: ontsleutel(r.samenvatting) }, koppelbaar) !== id) continue;
    gezien.add(k);
    uit.push({ id: `feed-${r.id}`, titel, uitgever: r.uitgever as string, gepubliceerd: new Date(r.gepubliceerd).toISOString() });
    if (uit.length >= maximaal) break;
  }
  return uit;
}

type Rij = {
  id: string; bron: string | null; url: string; titel: string; samenvatting: string; gepubliceerd: Date; opgehaald_at: Date; afbeelding: string | null;
  categorieen: string[] | null; taal: string | null; land: string | null; syndicatie_van: string | null; uitgever_id: string; uitgever_naam: string;
  uitgever_domein: string; vertrouwen: number; ai_onderwerpen: string[] | null; ai_belang: string | null; breaking: boolean | null;
  breaking_reden: string | null; ai_samenvatting: string | null; gebeurtenis: string | null; gebeurtenis_versie: number | null;
};

/**
 * Voorbeeldset plus berichten van de afgelopen 7 dagen, met onderwerpen en verhalen. Alleen berichten van
 * goedgekeurde uitgevers (bronpoort). Lukt het laden niet, dan staat dat in liveFout: geen stille terugval.
 */
export const inhoudMetFeeds = cache(async (zoekterm = '', gebeurtenis = ''): Promise<Samengevoegd> => {
  const start = performance.now();
  const basisLaden = verhalenAangepast(inhoud());
  let bronnen: FeedBron[];
  let rows: Rij[];
  let queryMs = 0;
  try {
    const queryStart = performance.now();
    const [bronRijen, artikelRijen] = await Promise.all([feedBronnen(),pool().query(
      `SELECT f.id, f.bron, f.url, f.titel, f.samenvatting, f.gepubliceerd, f.opgehaald_at, f.afbeelding, f.categorieen, f.taal, f.land,
         f.syndicatie_van, m.gebeurtenis, g.versie AS gebeurtenis_versie, u.id AS uitgever_id, u.naam AS uitgever_naam, u.domein AS uitgever_domein, u.vertrouwen,
         a.onderwerpen AS ai_onderwerpen, a.belang AS ai_belang, a.breaking, a.breaking_reden, a.samenvatting AS ai_samenvatting
       FROM nz_feeditems f
       JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
       LEFT JOIN nz_artikel_analyse a ON a.artikel = f.id
       LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel = f.id
       LEFT JOIN nz_gebeurtenissen g ON g.id=m.gebeurtenis
       WHERE f.gepubliceerd < now() + interval '1 hour' AND (($2 <> '' AND m.gebeurtenis = nullif($2,'')::bigint) OR ($2 = '' AND (($1 = '' AND f.gepubliceerd > now() - interval '7 days') OR ($1 <> '' AND to_tsvector('simple'::regconfig,f.titel || ' ' || coalesce(f.samenvatting,'')) @@ websearch_to_tsquery('simple'::regconfig,$1)))))
       ORDER BY f.gepubliceerd DESC LIMIT 2500`, [zoekterm, gebeurtenis],
    )]);
    queryMs = performance.now() - queryStart;
    bronnen=bronRijen; rows=artikelRijen.rows;
  } catch (e) {
    const basis=await basisLaden;
    return { ...basis, liveFout: `Live nieuws kon niet worden geladen (${String((e as Error)?.message ?? e).slice(0, 120)}). Je ziet alleen de voorbeeldset.` };
  }
  const basis=await basisLaden;
  const verwerkingStart = performance.now();
  let cacheMisses = 0;
  const config = feedConfig();
  const perBron = new Map(bronnen.map((b) => [b.id, { ...b, uitgever: config.get(b.id)?.uitgever ?? b.uitgever }]));
  const koppelbaar = [...basis.verhalen.values()].filter((v) => v.koppel?.length);
  const bekend = new Set(basis.items.map((i) => i.url));
  const zelfdeRedactie = new Set<string>();
  const items: Item[] = [];
  const alleBronnen = new Map(basis.bronnen);
  const vertrouwen = new Map<string, number>();
  if (herkend.size > 20000 || herkendVoor !== basis) { herkend.clear(); herkendVoor = basis; }
  for (const r of rows) {
    r.titel = ontsleutel(r.titel);
    r.samenvatting = ontsleutel(r.samenvatting ?? '');
    // Feedbericht: eigenschappen van de feed. Zonder feed (GDELT): een bron per uitgever.
    const feed = r.bron ? perBron.get(r.bron) : undefined;
    if (r.bron && !feed) continue;
    const bronId = feed ? feed.id : `u-${r.uitgever_id}`;
    const b = feed ?? {
      id: bronId, naam: r.uitgever_naam, homepage: `https://${r.uitgever_domein}`, soort: 'journalistiek', gebied: null, onderwerpen: [],
      reikwijdte: (r.land === 'Netherlands' || r.land === 'NL' ? 'nederland' : 'wereld') as Item['reikwijdte'], taal: (r.taal === 'en' ? 'en' : 'nl') as 'nl' | 'en',
      uitgever: r.uitgever_naam,
    };
    if (!alleBronnen.has(bronId)) alleBronnen.set(bronId, { id: bronId, naam: b.naam, url: b.homepage, soort: b.soort as never, gebied: b.gebied ?? undefined });
    vertrouwen.set(bronId, Number(r.vertrouwen ?? 0));
    if (bekend.has(r.url)) continue;
    if (feed && negeren({ titel: r.titel, categorieen: r.categorieen ?? [] }, config.get(feed.id)?.negeer)) continue;
    // Dezelfde kop van dezelfde redactie in twee feeds (NOS en NOS Buitenland): één keer tonen.
    const sleutel = `${r.uitgever_id}|${zonderAccenten(r.titel).toLowerCase()}`;
    if (zelfdeRedactie.has(sleutel)) continue;
    zelfdeRedactie.add(sleutel);
    bekend.add(r.url);
    const cacheSleutel = [r.id, r.titel, r.samenvatting, (r.categorieen ?? []).join(','), b.reikwijdte, b.taal, b.onderwerpen.join(','), (r.ai_onderwerpen ?? []).join(',')].join('|');
    let h = herkend.get(cacheSleutel);
    if (!h) {
      cacheMisses++;
      const verhaal = koppelVerhaal({ titel: r.titel, samenvatting: r.samenvatting }, koppelbaar);
      const v = verhaal ? basis.verhalen.get(verhaal) : undefined;
      const eigen = herkenOnderwerpen({
        titel: r.titel, samenvatting: r.samenvatting, categorieen: r.categorieen ?? [], reikwijdte: b.reikwijdte,
        bronOnderwerpen: b.onderwerpen, taal: b.taal,
      });
      // AI-classificatie vult aan waar de trefwoorden niets herkenden; de regels gaan voor.
      const viaAi: Herkomst[] = (r.ai_onderwerpen ?? []).filter((o) => !eigen.some((e) => e.id === o)).map((id) => ({ id, via: 'ai' }));
      const viaVerhaal: Herkomst[] = (v?.onderwerpen ?? []).filter((o) => !eigen.some((e) => e.id === o) && !viaAi.some((e) => e.id === o)).map((id) => ({ id, via: 'verhaal' }));
      h = { onderwerpen: [...eigen, ...viaAi, ...viaVerhaal], verhaal };
      herkend.set(cacheSleutel, h);
    }
    const aiBelang = r.ai_belang != null ? Number(r.ai_belang) : null;
    items.push({
      id: `feed-${r.id}`, gebeurtenis: r.gebeurtenis ?? undefined, gebeurtenisVersie: r.gebeurtenis_versie ?? undefined, titel: r.titel, bron: bronId, uitgever: r.uitgever_naam, url: r.url,
      gepubliceerd: new Date(r.gepubliceerd).toISOString(), samenvatting: r.samenvatting,
      soort: b.soort === 'overheid' || b.soort === 'bedrijf' ? 'mededeling' : 'journalistiek',
      belang: feedBelang(h) + (aiBelang ? (aiBelang - 1) * 0.5 : 0), reikwijdte: b.reikwijdte, gebied: b.gebied ?? undefined,
      onderwerpen: h.onderwerpen.map((o) => o.id), herkomst: 'feed', taal: b.taal ?? 'nl', afbeelding: r.afbeelding ?? undefined,
      waaromOnderwerp: h.onderwerpen, verhaal: h.verhaal, gekoppeld: !!h.verhaal, uitgeverId: Number(r.uitgever_id),
      syndicatie: !!r.syndicatie_van, breaking: r.breaking ? (r.breaking_reden ?? 'Breaking') : undefined,
      aiSamenvatting: r.ai_samenvatting ?? undefined, opgehaald: new Date(r.opgehaald_at).toISOString(),
      vak: feed ? !!config.get(feed.id)?.vak : false,
    });
  }
  for (const b of bronnen) {
    if (!alleBronnen.has(b.id)) alleBronnen.set(b.id, { id: b.id, naam: b.naam, url: b.homepage, soort: b.soort as never, gebied: b.gebied ?? undefined });
  }
  const einde = performance.now();
  if (einde - start > 250) console.info('[nz-perf] feeds', JSON.stringify({
    query_ms: Math.round(queryMs), voorbereiding_ms: Math.round(verwerkingStart - start),
    verwerking_ms: Math.round(einde - verwerkingStart), totaal_ms: Math.round(einde - start),
    rijen: rows.length, items: items.length, herkenning_cache_missers: cacheMisses,
  }));
  return { ...basis, bronnen: alleBronnen, items: [...basis.items, ...items], vertrouwen };
});

/**
 * Belang van een feedbericht: 1, plus 0,5 als het bij een lopend verhaal hoort en 0,5 als er een onderwerp is
 * herkend (niet alleen via de bron). Berichten zonder herkenbaar onderwerp zijn vaak achtergrond of vermaak.
 */
export function feedBelang(h: { onderwerpen: Herkomst[]; verhaal?: string }): number {
  return 1 + (h.verhaal ? 0.5 : 0) + (h.onderwerpen.some((o) => o.via !== 'bron') ? 0.5 : 0);
}

export type Versheid = { laatsteSucces: string | null; bronnen: number; ok: number; mislukt: string[] };

/** Wanneer is er voor het laatst nieuws opgehaald, en hoeveel bronnen werken? Voor "Bijgewerkt … geleden". */
export const versheid = cache(async (): Promise<Versheid> => {
  const bronnen = await feedBronnen();
  const succes = bronnen.map((b) => b.laatste_succes).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime());
  const mislukt = bronnen.filter((b) => b.laatste_fout).map((b) => b.naam);
  return { laatsteSucces: succes[0]?.toISOString() ?? null, bronnen: bronnen.length, ok: bronnen.length - mislukt.length, mislukt };
});

export type BronStatus = {
  id: string; naam: string; url: string; soort: string; reikwijdte?: Item['reikwijdte']; taal?: string; gebied?: string;
  controle?: 'ok' | 'mislukt'; laatsteControle?: string; laatsteSucces?: string; fout?: string; aantal?: number;
  laatsteBericht?: string; berichten7d?: number;
};

/** Alle bronnen: automatisch gecontroleerde feeds met hun status, plus handmatig verzamelde bronnen. */
export async function alleBronnen(): Promise<BronStatus[]> {
  const i = await inhoudMetFeeds();
  const feeds = await feedBronnen();
  const telling = new Map<string, number>();
  for (const x of i.items) if (x.herkomst === 'feed') telling.set(x.bron, (telling.get(x.bron) ?? 0) + 1);
  const uit: BronStatus[] = feeds.map((b) => ({
    id: b.id, naam: b.naam, url: b.homepage, soort: b.soort, reikwijdte: b.reikwijdte, taal: b.taal, gebied: b.gebied ?? undefined,
    controle: b.laatste_controle ? (b.laatste_fout ? 'mislukt' : 'ok') : undefined,
    laatsteControle: b.laatste_controle?.toISOString(),
    laatsteSucces: b.laatste_succes?.toISOString(),
    fout: b.laatste_fout ?? undefined,
    aantal: b.laatste_aantal ?? undefined,
    berichten7d: telling.get(b.id) ?? 0,
  }));
  const metFeed = new Set(feeds.map((b) => b.id));
  for (const b of i.bronnen.values()) {
    if (metFeed.has(b.id)) continue;
    const eigen = i.items.filter((x) => x.bron === b.id);
    if (!eigen.length && !b.gebied) continue;
    uit.push({
      id: b.id, naam: b.naam, url: b.url, soort: b.soort, gebied: b.gebied,
      laatsteBericht: eigen.map((x) => x.gepubliceerd).sort().at(-1),
    });
  }
  return uit;
}

/** Bronnen voor een gebied. */
export async function bronnenInGebied(gebied: string): Promise<BronStatus[]> {
  return (await alleBronnen()).filter((b) => b.gebied === gebied);
}

export type IngestRonde = { gestart: string; klaar: string | null; bronnen: number; gelukt: number; mislukt: number; nieuw: number; fouten: { bron: string; fout: string }[] };

export async function ingestRondes(n = 12): Promise<IngestRonde[]> {
  try {
    const { rows } = await pool().query(
      `SELECT gestart_at, klaar_at, bronnen, gelukt, mislukt, nieuw, fouten FROM nz_ingest_rondes ORDER BY gestart_at DESC LIMIT $1`, [n],
    );
    return rows.map((r) => ({
      gestart: r.gestart_at.toISOString(), klaar: r.klaar_at?.toISOString() ?? null, bronnen: r.bronnen, gelukt: r.gelukt,
      mislukt: r.mislukt, nieuw: r.nieuw, fouten: r.fouten ?? [],
    }));
  } catch {
    return [];
  }
}

/** Eén bericht op id; feedberichten ouder dan 7 dagen komen rechtstreeks uit de database. */
export async function itemOpId(id: string): Promise<{ item: Item; inhoud: Samengevoegd } | null> {
  const lid = /^feed-(\d{1,18})$/.exec(id);
  const gekoppeld = lid ? (await pool().query('SELECT gebeurtenis FROM nz_gebeurtenis_artikelen WHERE artikel=$1',[lid[1]]).catch(() => ({rows:[]}))).rows[0]?.gebeurtenis : null;
  const i = gekoppeld ? await inhoudMetFeeds('',String(gekoppeld)) : await inhoudMetFeeds();
  const gevonden = i.items.find((x) => x.id === id);
  if (gevonden) return { item: gevonden, inhoud: i };
  const m = /^feed-(\d{1,18})$/.exec(id);
  if (!m) return null;
  const { rows } = await pool().query(
    `SELECT f.id, f.bron, f.url, f.titel, f.samenvatting, f.gepubliceerd, f.afbeelding, b.soort, b.reikwijdte, b.gebied, b.onderwerpen, b.taal, u.naam AS uitgever
     FROM nz_feeditems f JOIN nz_feedbronnen b ON b.id = f.bron AND b.actief JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE f.id = $1`, [m[1]],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    inhoud: i,
    item: {
      id, titel: r.titel, bron: r.bron, url: r.url, gepubliceerd: new Date(r.gepubliceerd).toISOString(), samenvatting: r.samenvatting,
      soort: r.soort === 'overheid' || r.soort === 'bedrijf' ? 'mededeling' : 'journalistiek', belang: 1, reikwijdte: r.reikwijdte,
      gebied: r.gebied ?? undefined, onderwerpen: r.onderwerpen, herkomst: 'feed', taal: r.taal ?? 'nl',
      afbeelding: r.afbeelding ?? undefined, uitgever: r.uitgever ?? undefined,
    },
  };
}
