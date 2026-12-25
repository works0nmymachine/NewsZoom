// Ingest-worker: haalt de bronnen uit data/feeds.json periodiek op (RSS/Atom), optioneel GDELT als brede
// ontdekstroom, en bewaart genormaliseerde artikelen. Houdt per bron de laatste controle bij en haalt koersen op.
// Daarnaast, los van de ingest: de planner (regels en automatische AI-taken) en de AI-wachtrij. Een AI-fout
// stopt de ingest nooit. Gebruik: node scripts/ingest-worker.mjs [--once]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { haal as haalGdelt } from './adapters/gdelt.mjs';
import { plan } from './ai/planner.mjs';
import { voerTaakUit } from './ai/uitvoeren.mjs';
import { pakVolgende } from './ai/wachtrij.mjs';
import { planVasteRonde, verwerkRonde } from './ai/samenvatting-rondes.mjs';
import { negeren, parseFeed } from './feed-parser.mjs';
import { slaItemsOp } from './feed-opslaan.mjs';
import { haalAlles, haalInstrument } from './koersen-ophalen.mjs';
import { domeinVan } from './nieuws/normaliseer.mjs';
import { feedStoringen } from './nieuws/feed-storingen.mjs';
import { uitgeverVoor } from './nieuws/poort.mjs';
import { routeer } from './bronnen/routering.mjs';
import { standaardBronnenBijwerken } from './bronnen/standaard.mjs';
import { adressenAanvullen } from './nieuws/adres.mjs';
import { uitgeverNaam, uitgeverNamenBijwerken } from './nieuws/uitgevernamen.mjs';
import { bronnenAanDeBeurt, syncBron } from './bronnen/sync.mjs';
import { ruimEngineOp } from './nieuws/retentie.mjs';
import { werkGebeurtenissenBij } from './nieuws/engine.mjs';
import { veiligOphalen } from './veilig-ophalen.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const MINUTEN = Math.max(5, Number(process.env.NZ_INGEST_MINUTEN ?? 20) || 20);
const POLL_MINUTEN = Math.min(5, MINUTEN);
const KOERS_UREN = Number(process.env.NZ_KOERS_UREN ?? 6);
const BEWAAR_DAGEN = Number(process.env.NZ_BEWAAR_DAGEN ?? 60);
const UA = process.env.NZ_USER_AGENT ?? 'Mozilla/5.0 (compatible; NewsZoom/0.1; +https://newszoom.craftstudio.work)';
const eenmalig = process.argv.includes('--once');

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
const log = (...a) => console.log(new Date().toISOString(), ...a);
const VERSIE = process.env.APP_COMMIT ?? 'onbekend';

async function hartslag(naam, info = {}) {
  await db.query(
    `INSERT INTO nz_worker_status (naam, versie, info) VALUES ($1, $2, $3)
     ON CONFLICT (naam) DO UPDATE SET hartslag_at = now(), versie = EXCLUDED.versie, info = nz_worker_status.info || EXCLUDED.info`,
    [naam, VERSIE, info],
  ).catch(() => {});
}

async function bronnenBijwerken() {
  const { bronnen, standaardbronnen = [] } = JSON.parse(await readFile(path.join(ROOT, 'data', 'feeds.json'), 'utf8'));
  for (const b of bronnen) {
    await db.query(
      `INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, reikwijdte, gebied, onderwerpen, taal, uitgever, actief)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
       ON CONFLICT (id) DO UPDATE SET naam = $2, homepage = $3, feed_url = CASE WHEN nz_feedbronnen.handmatig THEN nz_feedbronnen.feed_url ELSE $4 END, soort = $5, reikwijdte = $6,
         gebied = $7, onderwerpen = $8, taal = $9, uitgever = $10, actief = true`,
      [b.id, b.naam, b.homepage, b.feed, b.soort, b.reikwijdte, b.gebied ?? null, b.onderwerpen ?? [], b.taal ?? 'nl', b.uitgever ?? null],
    );
  }
  // Uitgevers van geconfigureerde feeds: vastgelegd in de repo door de eigenaar, dus goedgekeurd met besluit_bron
  // 'configuratie'. Bestaande uitgevers houden hun status (een afwijzing blijft staan).
  for (const b of bronnen) {
    const domein = domeinVan(b.homepage);
    if (!domein) continue;
    await db.query(
      `INSERT INTO nz_uitgevers (domein, naam, taal, status, ontdekt_via, besluit_bron, besluit_at) VALUES ($1, $2, $3, 'goedgekeurd', 'configuratie', 'configuratie', now())
       ON CONFLICT (domein) DO NOTHING`,
      [domein, b.uitgever ? uitgeverNaam(b.uitgever) : b.naam, b.taal ?? 'nl'],
    );
    await db.query(`UPDATE nz_feedbronnen SET uitgever_id = (SELECT id FROM nz_uitgevers WHERE domein = $2) WHERE id = $1 AND uitgever_id IS NULL`, [b.id, domein]);
  }
  await uitgeverNamenBijwerken(db).catch((e) => log('uitgevernamen', 'MISLUKT', e?.message ?? e));
  // Standaardbronnen voor verkeer, evenementen en films (koppeling uit het bronnenregister).
  const { organisaties } = JSON.parse(await readFile(path.join(ROOT, 'data', 'bronnenregister.json'), 'utf8'));
  const standaard = await standaardBronnenBijwerken(db, standaardbronnen, organisaties).catch((e) => { log('standaardbronnen', 'MISLUKT', e?.message ?? e); return null; });
  // Alleen bronnen uit het bestand uitzetten; bronnen die gebruikers toevoegden blijven staan.
  const houden = [...bronnen.map((b) => b.id), ...(standaard ?? standaardbronnen.map((s) => s.id))];
  await db.query(`UPDATE nz_feedbronnen SET actief = false WHERE herkomst = 'bestand' AND NOT (id = ANY($1))`, [houden]);
  return new Map(bronnen.map((b) => [b.id, b]));
}

async function haalBron(b, config) {
  const kop = { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5' };
  if (b.etag) kop['if-none-match'] = b.etag;
  if (b.last_modified) kop['if-modified-since'] = b.last_modified;
  try {
    // Bronnen van gebruikers via de SSRF-veilige ophaler; de vaste bronnen uit het bestand via fetch.
    const r = b.herkomst === 'gebruiker'
      ? await veiligOphalen(b.feed_url, { headers: kop, timeoutMs: 20000 }).then((x) => ({
          status: x.status, ok: x.status >= 200 && x.status < 300, text: async () => x.body, headers: { get: (k) => x.headers[k] ?? null },
        }))
      : await fetch(b.feed_url, { headers: kop, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    if (r.status === 304) {
      await db.query(`UPDATE nz_feedbronnen SET laatste_controle = now(), laatste_succes = now(), laatste_fout = NULL, fouten_op_rij=0, rss_fouten = 0 WHERE id = $1`, [b.id]);
      return { nieuw: 0, ongewijzigd: true };
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const tekst = await r.text();
    if (tekst.length > 5_000_000) throw new Error('Feed te groot');
    // Routering per bericht: alleen naar de bestemmingen die bij de inhoud passen (en die aan staan).
    const aan = new Set((await db.query(`SELECT bestemming FROM nz_bron_bestemmingen WHERE bron = $1 AND aan`, [b.id])).rows.map((x) => x.bestemming));
    const items = parseFeed(tekst).filter((i) => !negeren(i, config?.negeer)).map((i) => ({ ...i, soort: 'artikel', bestemmingen: routeer({ ...i, soort: 'artikel' }, aan, { taal: b.taal }) }));
    if(b.config?.uitgever_per_artikel){
      // De tussenliggende feedservice is geen uitgever. Elk origineel houdt zijn eigen bronpoort.
      const perDomein=new Map();
      for(const i of items){
        const d=domeinVan(i.url);
        if(!d||d===domeinVan(b.feed_url)){i.uitgever_id=null;continue;}
        if(!perDomein.has(d))perDomein.set(d,await uitgeverVoor(db,{url:i.url,naam:d,via:'bridge'}));
        i.uitgever_id=perDomein.get(d)?.id??null;
      }
    }
    const nieuw = await slaItemsOp(db, b.id, b.config?.uitgever_per_artikel?items.filter(i=>i.uitgever_id):items, { uitgever_id: b.config?.uitgever_per_artikel?null:b.uitgever_id, taal: b.taal });
    await db.query(
      `UPDATE nz_feedbronnen SET laatste_controle = now(), laatste_succes = now(), laatste_fout = NULL, etag = $2, last_modified = $3,
         laatste_aantal = $4, fouten_op_rij=0, rss_fouten = 0 WHERE id = $1`,
      [b.id, r.headers.get('etag'), r.headers.get('last-modified'), items.length],
    );
    return { nieuw, totaal: items.length };
  } catch (e) {
    const fout = String(e?.name === 'TimeoutError' ? 'time-out' : e?.message ?? e).slice(0, 200);
    await db.query(`UPDATE nz_feedbronnen SET laatste_controle = now(), laatste_fout = $2, rss_fouten = least(rss_fouten + 1, 30), fouten_op_rij=least(fouten_op_rij+1,30) WHERE id = $1`, [b.id, fout]);
    return { fout };
  }
}

let feedsBezig = null;
let laatsteFeeds = 0;

async function rondeFeeds() {
  const config = await bronnenBijwerken();
  const ronde = await db.query(`INSERT INTO nz_ingest_rondes DEFAULT VALUES RETURNING id, gestart_at`);
  const { rows } = await db.query(`SELECT b.* FROM nz_feedbronnen b WHERE actief AND NOT gepauzeerd AND connector = 'rss' AND (laatste_controle IS NULL OR laatste_controle < now() - make_interval(mins => least(10080, coalesce(interval_minuten, CASE WHEN (SELECT count(*) FROM nz_feeditems f WHERE f.bron=b.id AND f.gepubliceerd > now()-interval '24 hours') >= 40 THEN least(10,$1::int) WHEN laatste_succes IS NOT NULL AND NOT EXISTS (SELECT 1 FROM nz_feeditems f WHERE f.bron=b.id AND f.gepubliceerd > now()-interval '24 hours') THEN greatest(60,$1::int) ELSE $1::int END) * (2 ^ least(rss_fouten, 5))::int))) ORDER BY laatste_controle NULLS FIRST`, [MINUTEN]);
  const telling = { gelukt: 0, mislukt: 0, nieuw: 0, fouten: [] };
  for (let start=0; start<rows.length; start+=4) {
    const batch=rows.slice(start,start+4);
    const resultaten=await Promise.all(batch.map(b=>haalBron(b,config.get(b.id))));
    for (const [index,b] of batch.entries()) {
    const uitkomst=resultaten[index];
    log(b.id, JSON.stringify(uitkomst));
    if (uitkomst.fout) {
      telling.mislukt++;
      telling.fouten.push({ bron: b.id, fout: uitkomst.fout });
    } else {
      telling.gelukt++;
      telling.nieuw += uitkomst.nieuw;
    }
    }
  }
  await db.query(
    `UPDATE nz_ingest_rondes SET klaar_at = now(), bronnen = $2, gelukt = $3, mislukt = $4, nieuw = $5, fouten = $6 WHERE id = $1`,
    [ronde.rows[0].id, rows.length, telling.gelukt, telling.mislukt, telling.nieuw, JSON.stringify(telling.fouten)],
  );
  await feedStoringen(db, ronde.rows[0].gestart_at).catch((e) => log('feedstoringen', 'MISLUKT', e?.message ?? e));
  await db.query(`DELETE FROM nz_feeditems f WHERE gepubliceerd < now() - make_interval(days => $1) AND NOT EXISTS (SELECT 1 FROM nz_gebeurtenis_artikelen m JOIN nz_gebeurtenis_bewaard b ON b.gebeurtenis=m.gebeurtenis OR b.gebeurtenis IN (SELECT id FROM nz_gebeurtenissen WHERE samengevoegd_naar=m.gebeurtenis) WHERE m.artikel=f.id) AND NOT EXISTS(SELECT 1 FROM nz_artikel_koppelingen k JOIN nz_verhaallijnen l ON l.id=k.verhaallijn WHERE k.artikel=f.id AND k.status='actief' AND l.status='opgeslagen')`, [BEWAAR_DAGEN]);
  await ruimEngineOp(db);
  await db.query(`DELETE FROM nz_ingest_rondes WHERE gestart_at < now() - interval '14 days'`);
}

/** Eén feedronde tegelijk: de ochtend-/middag-/avondrun haalt zo eerst de nieuwste bronnen op. */
async function feedsVernieuwen() {
  if (feedsBezig) return feedsBezig;
  feedsBezig = rondeFeeds().then(() => { laatsteFeeds = Date.now(); }).finally(() => { feedsBezig = null; });
  return feedsBezig;
}

async function voorSamenvattingen() {
  if (Date.now() - laatsteFeeds > 5 * 60_000) await feedsVernieuwen();
  await werkGebeurtenissenBij(db);
}

async function rondeKoersen() {
  const { reeksen } = await haalAlles();
  for (const [reeks, r] of Object.entries(reeksen)) {
    for (const k of r.koersen) {
      await db.query(
        `INSERT INTO nz_koersen (reeks, datum, slot) VALUES ($1, $2, $3) ON CONFLICT (reeks, datum) DO UPDATE SET slot = EXCLUDED.slot`,
        [reeks, k.datum, k.slot],
      );
    }
    await db.query(
      `INSERT INTO nz_koersbronnen (reeks, bron, laatste_controle, laatste_fout) VALUES ($1, $2, now(), $3)
       ON CONFLICT (reeks) DO UPDATE SET bron = $2, laatste_controle = now(), laatste_fout = $3`,
      [reeks, r.bron, r.fout ?? null],
    );
    log('koersen', reeks, r.koersen.length, r.fout ?? '');
  }
  // Zelf toegevoegde instrumenten: zelfde opslag, reeks = instrument-id.
  const { rows: eigen } = await db.query(`SELECT * FROM nz_instrumenten`).catch(() => ({ rows: [] }));
  for (const i of eigen) {
    let fout = null;
    try {
      for (const k of await haalInstrument(i, 30)) {
        await db.query(`INSERT INTO nz_koersen (reeks, datum, slot) VALUES ($1, $2, $3) ON CONFLICT (reeks, datum) DO UPDATE SET slot = EXCLUDED.slot`, [i.id, k.datum, k.slot]);
      }
    } catch (e) { fout = String(e?.message ?? e).slice(0, 200); }
    await db.query(
      `INSERT INTO nz_koersbronnen (reeks, bron, laatste_controle, laatste_fout) VALUES ($1, $2, now(), $3)
       ON CONFLICT (reeks) DO UPDATE SET bron = $2, laatste_controle = now(), laatste_fout = $3`,
      [i.id, i.bron === 'coingecko' ? 'CoinGecko' : i.bron === 'yahoo' ? 'Yahoo Finance' : 'Nasdaq', fout],
    );
  }
}

// GDELT: alleen als een beheerder de adapter heeft aangezet (nz_adapter_status). Begrensd en hervatbaar.
async function rondeGdelt() {
  const st = (await db.query(`SELECT * FROM nz_adapter_status WHERE adapter = 'gdelt'`)).rows[0];
  if (!st?.aan) return;
  try {
    const ophalen = (url) => veiligOphalen(url, { headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 30000, maxBytes: 5_000_000 });
    const r = await haalGdelt(st.checkpoint, st.instellingen, { ophalen });
    let nieuw = 0;
    for (const a of r.artikelen) {
      const u = await uitgeverVoor(db, { url: a.canonieke_url, naam: a.domein, land: a.land, taal: a.taal, via: 'gdelt' });
      if (!u || u.status === 'afgewezen') continue; // afgewezen uitgevers blijven buiten
      await db.query(`UPDATE nz_uitgevers SET aantal_artikelen = aantal_artikelen + 1 WHERE id = $1`, [u.id]);
      nieuw += await slaItemsOp(db, null, [{ ...a, uitgever_id: u.id }], { adapter: 'gdelt' });
    }
    await db.query(
      `UPDATE nz_adapter_status SET checkpoint = $1, laatste_run_at = now(), laatste_fout = NULL, laatste_aantal = $2, totaal = totaal + $2 WHERE adapter = 'gdelt'`,
      [r.checkpoint, nieuw],
    );
    log('gdelt', r.info, `nieuw ${nieuw}`);
  } catch (e) {
    await db.query(`UPDATE nz_adapter_status SET laatste_run_at = now(), laatste_fout = $1 WHERE adapter = 'gdelt'`, [String(e?.message ?? e).slice(0, 300)]);
    log('gdelt', 'MISLUKT', e?.message ?? e);
  }
}

// Overige bronnen (JSON, iCal, JSON-LD, DATEX II, API's): elk volgens zijn eigen interval, met historie en backoff.
const bronCtx = {
  ophalen: (url, o = {}) => veiligOphalen(url, { timeoutMs: 30000, ...o, headers: { 'user-agent': UA, ...(o.headers ?? {}) } }),
  ophalenStroom: (url, o = {}) => veiligOphalen(url, { ...o, stroom: true, headers: { 'user-agent': UA, ...(o.headers ?? {}) } }),
  env: process.env,
};
async function rondeBronnen() {
  for (const b of await bronnenAanDeBeurt(db, 4)) {
    const r = await syncBron(db, b, bronCtx);
    log('bron', b.id, r.status, r.info ?? r.fout ?? '');
  }
  // Straat en plaats bij verkeersmeldingen met alleen coördinaten (rustig, hooguit twintig per ronde).
  const n = await adressenAanvullen(db, { max: 20 }).catch(() => 0);
  if (n) log('adressen', n);
}

async function lusBronnen() {
  while (!gestopt) {
    await veilig('bronnen', rondeBronnen);
    await hartslag('bronnen');
    for (let s = 0; s < 30 && !gestopt; s++) await new Promise((r) => setTimeout(r, 1000));
  }
}

// AI-wachtrij: één taak tegelijk, los van de ingest. Zonder taak: 5 seconden wachten.
async function lusAi() {
  const { vraagOpenAI } = await import('./llm/openai.mjs');
  const { vraagAnthropic } = await import('./llm/anthropic.mjs');
  const aanroepen = { openai: vraagOpenAI, anthropic: vraagAnthropic };
  let laatstePlan = 0;
  while (!gestopt) {
    try {
      if (Date.now() - laatstePlan > 60_000) {
        await planVasteRonde(db);
        const samengevat = await verwerkRonde(db, { vooraf: voorSamenvattingen });
        if (samengevat) log('samenvattingsronde', JSON.stringify(samengevat));
        const gepland = await plan(db);
        if (gepland.length) log('planner', gepland.join(', '));
        laatstePlan = Date.now();
        await hartslag('ai', { laatste_plan: new Date().toISOString() });
      }
      const taak = await pakVolgende(db);
      if (!taak) { await new Promise((r) => setTimeout(r, 5000)); continue; }
      const r = await voerTaakUit(db, taak, { aanroepen });
      log('ai', taak.taak, taak.sleutel, r.status, r.kosten_usd != null ? `$${r.kosten_usd}` : '', r.fout ?? '');
    } catch (e) {
      log('ai', 'MISLUKT', e?.message ?? e);
      await new Promise((r) => setTimeout(r, 10000));
    }
  }
}

const veilig = (naam, fn) => fn().catch((e) => log(naam, 'MISLUKT', e?.message ?? e));

let gestopt = false;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { gestopt = true; });

await hartslag('ingest', { gestart: new Date().toISOString() });
const ai = eenmalig ? Promise.resolve() : lusAi();
const overigeBronnen = eenmalig ? Promise.resolve() : lusBronnen();

let laatsteKoers = 0;
do {
  await veilig('feeds', feedsVernieuwen);
  await veilig('gdelt', rondeGdelt);
  await veilig('news-engine', () => werkGebeurtenissenBij(db));
  if (eenmalig) await veilig('bronnen', rondeBronnen);
  await hartslag('ingest', { laatste_ronde: new Date().toISOString() });
  if (eenmalig) {
    await veilig('samenvattingen', async () => { await planVasteRonde(db); await verwerkRonde(db, { vooraf: voorSamenvattingen }); });
    await veilig('planner', () => plan(db));
  }
  if (Date.now() - laatsteKoers > KOERS_UREN * 3600_000) {
    await veilig('koersen', rondeKoersen);
    laatsteKoers = Date.now();
  }
  if (eenmalig) break;
  for (let s = 0; s < POLL_MINUTEN * 60 && !gestopt; s++) await new Promise((r) => setTimeout(r, 1000));
} while (!gestopt);
await ai;
await overigeBronnen;
await db.end();
