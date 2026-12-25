// Tests voor bronnen, connectoren, routering, sync en agenda. Pure tests draaien altijd; de databasetests
// en de integratiestromen A, B en E draaien tegen de testdatabase (anders overgeslagen). Netwerk wordt
// nagebootst met echte NDW-data (test/fixtures), zodat de tests niets van buiten ophalen.
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bewaarKandidaten } from '../../scripts/bronnen/opslaan.mjs';
import { beoordeel, ontdek, zoekOrganisatie } from '../../scripts/bronnen/ontdekking.mjs';
import { standaardBronnen } from '../../scripts/bronnen/standaard.mjs';
import feedsJson from '../../data/feeds.json';
import registerJson from '../../data/bronnenregister.json';
import { aanbevelingen, routeer, STANDAARD_GEBIED } from '../../scripts/bronnen/routering.mjs';
import { bronnenAanDeBeurt, syncBron, wachtMinuten } from '../../scripts/bronnen/sync.mjs';
import { registerSuggesties, slaAiSuggestiesOp } from '../../scripts/bronnen/suggesties.mjs';
import { parseDatex, verkeerStatus, wegenUit } from '../../scripts/connectors/datex2.mjs';
import { CONNECTOREN, geblokkeerd, parseIcs } from '../../scripts/connectors/index.mjs';
import { feedStoringen } from '../../scripts/nieuws/feed-storingen.mjs';
import { meldBeheerders } from '../../scripts/nieuws/poort.mjs';
import { bereik, binnenStraal, inBereik, plaatsVan, plekTekst, straalVoor } from './agenda-filter';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const datex = (xml: string): any[] => parseDatex(xml);
const FIXTURE = readFileSync(new URL('../../test/fixtures/ndw-afsluitingen.xml', import.meta.url), 'utf8');
const A10_ID = 'RWS01_SP467807_D2';
const TIJDENS = new Date('2027-01-16T12:00:00Z'); // de A10-afsluiting loopt van 15 jan 21:00 tot 18 jan 04:00
const ERVOOR = new Date('2026-12-01T12:00:00Z');

/** Nagebootst netwerk: NDW-adressen geven de fixture (gzip als het adres .gz is), RSS-adressen een kleine feed. */
function nepNet(xml = FIXTURE, extra: Record<string, string> = {}) {
  const aanvragen: string[] = [];
  const body = (url: string) => {
    if (extra[url]) return Buffer.from(extra[url]);
    if (/ndw|opendata/i.test(url)) return /\.gz($|\?)/.test(url) ? gzipSync(Buffer.from(xml)) : Buffer.from(xml);
    return null;
  };
  return {
    aanvragen,
    ctx: {
      env: {}, nu: new Date(),
      ophalen: async (url: string, o: { binair?: boolean } = {}) => {
        aanvragen.push(url);
        const b = body(url);
        if (!b) return { status: 404, headers: {}, body: o.binair ? Buffer.alloc(0) : '', url };
        return { status: 200, headers: { 'content-type': extra[url] ? 'application/rss+xml' : 'application/xml' }, body: o.binair ? b : b.toString('utf8'), url };
      },
      ophalenStroom: async (url: string) => {
        aanvragen.push(url);
        const b = body(url);
        return b ? { status: 200, headers: {}, stream: Readable.from([b]) } : { status: 404, headers: {}, stream: Readable.from([]) };
      },
    },
  };
}

// ---------- puur ----------

describe('DATEX II (NDW)', () => {
  it('herkent gzip en reeds uitgepakte XML onafhankelijk van bestandsextensie, ook bij streaming', async () => {
    const xml = Buffer.from(FIXTURE);
    const verwacht = datex(FIXTURE).find((x) => x.extern_id === A10_ID);
    for (const body of [xml, gzipSync(xml)]) {
      for (const stroom of [false, true]) {
        const resultaat = await CONNECTOREN.datex2.haal(
          { url: 'https://example.org/planning.xml.gz', stroom, max_dagen_vooruit: 10000 },
          {
            ophalen: async () => ({ status: 200, body }),
            ophalenStroom: async () => ({ status: 200, stream: Readable.from([body.subarray(0, 1), body.subarray(1)]) }),
          },
        );
        expect(resultaat.items).toContainEqual(verwacht);
      }
    }
  });
  it('leest een echte A10-afsluiting: soort, wegen, ernst, tijden, plek', () => {
    const m = datex(FIXTURE);
    const a10 = m.find((x) => x.extern_id === A10_ID)!;
    expect(a10).toMatchObject({ type: 'afsluiting', wegen: ['A10'], ernst: 'hoog', start: '2027-01-15T21:00:00Z', eind: '2027-01-18T04:00:00Z' });
    expect(a10.lat).toBeCloseTo(52.338, 2);
    expect(m.find((x) => x.plaats === 'Utrecht')?.ontdubbel_sleutel).toMatch(/^ndw:/);
  });
  it('status volgt de tijd en wordt nooit verouderd actief', () => {
    const a10 = datex(FIXTURE).find((x) => x.extern_id === A10_ID)!;
    expect(verkeerStatus(a10, ERVOOR)).toBe('gepland');
    expect(verkeerStatus(a10, TIJDENS)).toBe('actief');
    expect(verkeerStatus(a10, new Date('2027-01-19T00:00:00Z'))).toBe('opgeheven');
    expect(verkeerStatus({ ...a10, opgeheven_at: '2027-01-16T00:00:00Z' }, TIJDENS)).toBe('opgeheven');
    expect(verkeerStatus({ ...a10, geannuleerd: true }, TIJDENS)).toBe('geannuleerd');
  });
  it('haalt wegnummers uit vrije tekst', () => {
    expect(wegenUit('Afsluiting A10 Ring Noord en de A1 richting Amersfoort, S116')).toEqual(['A10', 'A1', 'S116']);
    expect(wegenUit('Geen weg (A100 bestaat niet)')).toEqual([]);
  });
});

describe('routering', () => {
  const alles = new Set(['agenda-verkeer', 'vandaag-lokaal', 'vandaag-nederland']);
  const a10 = datex(FIXTURE).find((x) => x.extern_id === A10_ID)!;
  const item = { ...a10, soort: 'verkeer' };
  it('geplande A10-afsluiting alleen naar Agenda; actief ook naar Vandaag → Lokaal en Nederland', () => {
    expect(routeer(item, alles, { nu: ERVOOR })).toEqual(['agenda-verkeer']);
    expect(routeer(item, alles, { nu: new Date('2027-01-15T12:00:00Z') })).toEqual(['agenda-verkeer', 'vandaag-lokaal']); // binnen 24 uur
    expect(routeer(item, alles, { nu: TIJDENS })).toEqual(['agenda-verkeer', 'vandaag-lokaal', 'vandaag-nederland']);
  });
  it('een kleine afsluiting ver weg blijft in de Agenda', () => {
    const utrecht = { ...datex(FIXTURE).find((x) => x.plaats === 'Enschede')!, soort: 'verkeer', start: '2026-11-01T00:00:00Z', eind: '2027-12-01T00:00:00Z' };
    expect(routeer(utrecht, alles, { nu: TIJDENS })).toEqual(['agenda-verkeer']);
  });
  it('uitgeschakelde bestemmingen krijgen niets', () => {
    expect(routeer(item, new Set(['vandaag-lokaal']), { nu: ERVOOR })).toEqual([]);
  });
  it('artikelen: lokaal, Nederland of wereld op inhoud', () => {
    const b = new Set(['vandaag-nederland', 'vandaag-wereld', 'vandaag-lokaal']);
    expect(routeer({ soort: 'artikel', titel: 'Brand in Amsterdam-Noord', samenvatting: '' }, b, { taal: 'nl' })).toContain('vandaag-lokaal');
    expect(routeer({ soort: 'artikel', titel: 'Kabinet presenteert begroting', samenvatting: '' }, b, { taal: 'nl' })).toEqual(['vandaag-nederland']);
    expect(routeer({ soort: 'artikel', titel: 'Election results in Brazil', samenvatting: '' }, b, { taal: 'en' })).toEqual(['vandaag-wereld']);
  });
  it('evenementen: festival dichtbij ook op Vandaag, concert niet', () => {
    const b = new Set(['agenda-evenementen', 'vandaag-lokaal']);
    const plek = { lat: 52.37, lon: 4.9 };
    expect(routeer({ soort: 'evenement', categorie: 'festival', ...plek }, b)).toEqual(['agenda-evenementen', 'vandaag-lokaal']);
    expect(routeer({ soort: 'evenement', categorie: 'livemuziek', ...plek }, b)).toEqual(['agenda-evenementen']);
  });
  it('aanbevelingen tonen per bestemming voorbeelden', () => {
    const r = aanbevelingen('verkeer', [item], { nu: TIJDENS, gebied: STANDAARD_GEBIED });
    expect(r.find((x) => x.bestemming === 'agenda-verkeer')).toMatchObject({ aanbevolen: true, voorbeelden: ['Wegafsluiting A10'] });
  });
});

describe('agendafilters', () => {
  const nu = new Date('2026-11-28T10:00:00Z'); // zaterdag
  it('vandaag, weekend en eigen data', () => {
    expect(bereik('vandaag', nu)).toEqual({ van: '2026-11-28', tot: '2026-11-28' });
    expect(bereik('weekend', nu)).toEqual({ van: '2026-11-28', tot: '2026-11-29' });
    expect(bereik('eigen', nu, '2026-12-01', '2026-12-03')).toEqual({ van: '2026-12-01', tot: '2026-12-03' });
  });
  it('meerdaagse items vallen in het bereik; afgelopen niet', () => {
    const b = bereik('vandaag', nu);
    expect(inBereik({ start: '2026-11-27T10:00:00Z', eind: '2026-11-30T10:00:00Z' }, b, nu)).toBe(true);
    expect(inBereik({ start: '2026-11-20T10:00:00Z', eind: '2026-11-21T10:00:00Z' }, b, nu)).toBe(false);
  });
  it('straal rond een plaats', () => {
    const ams = { naam: 'Amsterdam', lat: 52.3676, lon: 4.9041 };
    expect(binnenStraal({ lat: 52.338, lon: 4.845 }, ams, 10)).toBe(true);
    expect(binnenStraal({ lat: 52.09, lon: 5.12 }, ams, 10)).toBe(false);
    const nl = plaatsVan('nederland');
    expect(binnenStraal({ lat: 50.85, lon: 5.69 }, nl, straalVoor(nl, '10'))).toBe(true); // Maastricht
    expect(binnenStraal({ lat: null, lon: null, plaats: 'Deventer' }, nl, 200)).toBe(true);
    expect(binnenStraal({ lat: 48.85, lon: 2.35 }, nl, 200)).toBe(false); // Parijs
    expect(plekTekst(nl, 200)).toBe('Heel Nederland');
  });
});

describe('connectoren en ontdekking (puur)', () => {
  it('iCalendar', () => {
    const e = parseIcs('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Open dag\r\nDTSTART:20261205T100000Z\r\nDTEND:20261205T160000Z\r\nLOCATION:Amsterdam\r\nEND:VEVENT\r\nEND:VCALENDAR');
    expect(e[0]).toMatchObject({ uid: '1', titel: 'Open dag', locatie: 'Amsterdam' });
  });
  it('organisatie en aanbieder: NDW verwijst naar Rijkswaterstaat', () => {
    expect(zoekOrganisatie({ naam: 'rijkswaterstaat', url: undefined })?.naam).toBe('Rijkswaterstaat');
    const ndw = zoekOrganisatie({ naam: 'NDW', url: undefined });
    expect(ndw?.naam).toBe('Rijkswaterstaat');
    expect(ndw?.via).toMatch(/^NDW/);
  });
  it('standaardbronnen in feeds.json verwijzen naar bestaande koppelingen met passende bestemmingen', () => {
    const lijst = standaardBronnen(feedsJson.standaardbronnen, registerJson.organisaties);
    expect(lijst.length).toBeGreaterThanOrEqual(6);
    expect(lijst.filter((s) => s.inhoudtype === 'verkeer').length).toBeGreaterThanOrEqual(3);
    expect(() => standaardBronnen([{ id: 'x', organisatie: 'Bestaat niet', feed: 'y', bestemmingen: [] }], registerJson.organisaties)).toThrow();
    expect(() => standaardBronnen([{ id: 'x', organisatie: 'Pathé', feed: 'Films in Pathé Tuschinski', bestemmingen: ['vandaag-wereld'] }], registerJson.organisaties)).toThrow();
  });
  it('exacte naam gaat voor een deel van een naam: I amsterdam is niet RAI Amsterdam', () => {
    expect(zoekOrganisatie({ naam: 'I amsterdam', url: undefined })?.naam).toBe('I amsterdam');
    expect(zoekOrganisatie({ naam: 'RAI', url: undefined })?.naam).toBe('RAI Amsterdam');
  });
  it('kwaliteit en versheid', () => {
    const nu = new Date('2026-11-28T00:00:00Z');
    expect(beoordeel([], nu).oordeel).toBe('leeg');
    expect(beoordeel([{ soort: 'artikel', titel: 'x', gepubliceerd: '2021-01-01T00:00:00Z', url: 'https://a' }], nu).oordeel).toBe('verouderd');
  });
  it('een botcontrole is een storing, geen lege lijst', () => {
    expect(geblokkeerd({ status: 202, headers: { 'x-amzn-waf-action': 'challenge' }, body: '<html>' })).toBe(true);
    expect(geblokkeerd({ status: 202, headers: {}, body: '' })).toBe(true);
    expect(geblokkeerd({ status: 200, headers: {}, body: '<rss/>' })).toBe(false);
  });
  it('backoff verdubbelt tot hooguit een dag', () => {
    expect([0, 1, 2, 3].map((n) => wachtMinuten(5, n))).toEqual([5, 10, 20, 40]);
    expect(wachtMinuten(60, 10)).toBe(1440);
  });
});

// ---------- database ----------

const URL_DB = process.env.TEST_DATABASE_URL ?? (process.env.CI ? process.env.DATABASE_URL : 'postgresql://newszoom:newszoom@localhost/newszoom_test');
let db: pg.Pool | null = null;
try {
  const p = new pg.Pool({ connectionString: URL_DB, max: 4, connectionTimeoutMillis: 2000 });
  await p.query(`SELECT 1 FROM nz_verkeer LIMIT 1`);
  db = p;
} catch { db = null; }
process.env.DATABASE_URL = URL_DB;

let LID: string, BEHEERDER: string;
const bron = async (id: string) => (await db!.query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  if (!db) return;
  await db.query(`TRUNCATE nz_gebruikers, nz_uitgevers, nz_feedbronnen, nz_feeditems, nz_bronontdekkingen, nz_meldingen, nz_verkeer, nz_evenementen CASCADE`);
  const g = await db.query(`INSERT INTO nz_gebruikers (email, rol) VALUES ('br-lid@x', 'lid'), ('br-beheer@x', 'beheerder') RETURNING id`);
  [LID, BEHEERDER] = g.rows.map((r) => r.id);
});
beforeEach(async () => {
  if (!db) return;
  await db.query(`TRUNCATE nz_uitgevers, nz_feedbronnen, nz_feeditems, nz_bronontdekkingen, nz_meldingen, nz_verkeer, nz_evenementen, nz_bronsuggesties CASCADE`);
});
afterAll(async () => { await db?.end(); });

async function ontdekEnBewaar(invoer: { naam?: string; url?: string }, net: ReturnType<typeof nepNet>, kies: (k: { naam: string }) => boolean, bestemmingen: string[], { goedkeuren = true, door = BEHEERDER } = {}) {
  const r = await ontdek(invoer, { ...net.ctx, nu: TIJDENS });
  const o = await db!.query(`INSERT INTO nz_bronontdekkingen (gebruiker, invoer, status, organisatie, kandidaten) VALUES ($1, $2, 'klaar', $3, $4) RETURNING id`,
    [door, invoer, r.organisatie, JSON.stringify(r.kandidaten)]);
  const ontdekking = { id: Number(o.rows[0].id), invoer, organisatie: r.organisatie };
  const ids = await bewaarKandidaten(db!, { ontdekking, gebruiker: door, goedkeuren, keuzes: r.kandidaten.filter(kies).map((kandidaat: unknown) => ({ kandidaat, bestemmingen })) });
  return { r, ids };
}

describe.skipIf(!db)('flow A: Rijkswaterstaat → ontdekken → voorbeelden → goedkeuren → Agenda → opslaan → sync → tonen', () => {
  it('werkt van begin tot eind met echte NDW-data', async () => {
    const net = nepNet();
    const { r, ids } = await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, net, (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer']);
    // Ontdekken: organisatie, aanbieder NDW, vier geteste koppelingen met echte voorbeelden en aanbevelingen.
    expect(r.organisatie).toMatchObject({ naam: 'Rijkswaterstaat', aanbieders: ['NDW'] });
    expect(r.kandidaten.length).toBe(4);
    const afs = r.kandidaten.find((k: { naam: string }) => /^Tijdelijke/.test(k.naam));
    expect(afs.status).toBe('werkt');
    expect(afs.voorbeelden.length).toBeGreaterThan(0);
    expect(afs.aanbevelingen.find((a: { bestemming: string }) => a.bestemming === 'agenda-verkeer').aanbevolen).toBe(true);
    // Opslaan: één bron, uitgever goedgekeurd door de beheerder, alleen de gekozen bestemming aan.
    expect(ids).toHaveLength(1);
    const b = await bron(ids[0]);
    expect(b).toMatchObject({ connector: 'datex2', inhoudtype: 'verkeer', interval_minuten: expect.any(Number) });
    const best = (await db!.query(`SELECT bestemming, aan FROM nz_bron_bestemmingen WHERE bron = $1 ORDER BY bestemming`, [ids[0]])).rows;
    expect(best.filter((x) => x.aan).map((x) => x.bestemming)).toEqual(['agenda-verkeer']);
    expect((await db!.query(`SELECT status FROM nz_uitgevers WHERE id = $1`, [b.uitgever_id])).rows[0].status).toBe('goedgekeurd');
    // Synchroniseren: de bron zit in de rij, wordt gesynchroniseerd, historie en gezondheid bijgewerkt.
    const beurt = await bronnenAanDeBeurt(db!, 5);
    expect(beurt.map((x: { id: string }) => x.id)).toContain(ids[0]);
    const s = await syncBron(db!, b, { ...net.ctx, nu: TIJDENS });
    expect(s.status).toBe('gelukt');
    expect((await bron(ids[0])).laatste_succes).not.toBeNull();
    expect((await db!.query(`SELECT status FROM nz_bron_syncs WHERE bron = $1`, [ids[0]])).rows[0].status).toBe('gelukt');
    // Tonen: de Agenda leest de A10-afsluiting, met de status van nu.
    const { verkeerItems } = await import('./agenda-db');
    const lijst = await verkeerItems(TIJDENS);
    const a10 = lijst.find((v) => v.wegen.includes('A10'));
    expect(a10).toMatchObject({ type: 'afsluiting', status: 'actief', ernst: 'hoog' });
    expect((await verkeerItems(ERVOOR)).find((v) => v.wegen.includes('A10'))?.status).toBe('gepland');
  });
});

describe.skipIf(!db)('flow B: nieuwe uitgever → melding → verborgen → goedkeuren → ingest → zichtbaar', () => {
  it('houdt een onbekende uitgever verborgen tot goedkeuring', async () => {
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Wijkkrant</title>
      <item><title>Nieuwe brug in Amsterdam-Noord geopend</title><link>https://wijkkrant-test.nl/a1</link><guid>a1</guid><pubDate>${new Date().toUTCString()}</pubDate><description>De gemeente Amsterdam opende de brug.</description></item>
      </channel></rss>`;
    const net = nepNet(FIXTURE, { 'https://wijkkrant-test.nl/rss': rss });
    const { r, ids } = await ontdekEnBewaar({ url: 'https://wijkkrant-test.nl/rss' }, net, () => true, ['vandaag-lokaal', 'vandaag-nederland'], { goedkeuren: false, door: LID });
    expect(r.kandidaten[0]).toMatchObject({ connector: 'rss', status: 'werkt' });
    const b = await bron(ids[0]);
    const u = (await db!.query(`SELECT status FROM nz_uitgevers WHERE id = $1`, [b.uitgever_id])).rows[0];
    expect(u.status).toBe('wachtend');
    // Melding voor beheerders, met link naar het beoordelingsscherm.
    await meldBeheerders(db!);
    const m = (await db!.query(`SELECT gebruiker, link FROM nz_meldingen WHERE groep_sleutel = 'bronnen-wachtend'`)).rows;
    expect(m).toEqual([{ gebruiker: BEHEERDER, link: '/beheer/bronnen' }]);
    // De bron synchroniseert wel (beoordeling op echte data), maar de app toont niets.
    expect((await syncBron(db!, b, net.ctx)).status).toBe('gelukt');
    const f = (await db!.query(`SELECT id, bestemmingen FROM nz_feeditems WHERE bron = $1`, [ids[0]])).rows;
    expect(f).toHaveLength(1);
    expect(f[0].bestemmingen).toEqual(['vandaag-lokaal']);
    const { inhoudMetFeeds } = await import('./feeds');
    expect((await inhoudMetFeeds()).items.some((x) => x.id === `feed-${f[0].id}`)).toBe(false);
    // Goedkeuren → zichtbaar.
    await db!.query(`UPDATE nz_uitgevers SET status = 'goedgekeurd' WHERE id = $1`, [b.uitgever_id]);
    const { unstable_noStore } = await import('next/cache').catch(() => ({ unstable_noStore: null }));
    void unstable_noStore;
    expect((await inhoudMetFeeds()).items.some((x) => x.id === `feed-${f[0].id}`)).toBe(true);
  });
});

describe.skipIf(!db)('flow E: A10 van NDW → ontdubbelen → Agenda → Vandaag → opgeheven', () => {
  it('één melding, op Vandaag zolang ze speelt, weg als ze is opgeheven', async () => {
    const net = nepNet();
    // Twee aanbieders met dezelfde afsluiting (de tweede met een eigen id, zelfde plek en dag).
    const tweede = FIXTURE.replace(A10_ID, 'ANDER_A10_1');
    const { ids: [eerste] } = await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, net, (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer', 'vandaag-lokaal']);
    const net2 = nepNet(tweede);
    const { ids: [andere] } = await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, net2, (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer', 'vandaag-lokaal']);
    await db!.query(`UPDATE nz_feedbronnen SET config = config || '{"momentopname": true}' WHERE id IN ($1, $2)`, [eerste, andere]);
    await syncBron(db!, await bron(eerste), net.ctx);
    await syncBron(db!, await bron(andere), net2.ctx);
    const rijen = (await db!.query(`SELECT id, bron, dubbel_van FROM nz_verkeer WHERE 'A10' = ANY(wegen) ORDER BY id`)).rows;
    expect(rijen).toHaveLength(2);
    expect(new Set(rijen.map(r => r.bron))).toEqual(new Set([eerste, andere]));
    // Een geo-sleutel (plaats + dag) bewijst geen identieke afsluiting. Beide ruwe meldingen
    // blijven zelfstandig; de weergave groepeert pas na controle van tekst, tijd en locatie.
    expect(rijen.every(r => r.dubbel_van === null)).toBe(true);
    const { verkeerItems, verkeerVoorVandaag } = await import('./agenda-db');
    const gebied = { naam: 'Amsterdam', lat: 52.3676, lon: 4.9041, straal_km: 25 };
    const agenda = (await verkeerItems(TIJDENS)).filter((v) => v.wegen.includes('A10'));
    expect(agenda).toHaveLength(1);
    expect(agenda[0]).toMatchObject({ status: 'actief', bronnen: 2, meldingen: 2 });
    expect(new Set(agenda[0].leden)).toEqual(new Set(rijen.map(r => Number(r.id))));
    // Gepland en ver weg in de tijd: niet op Vandaag. Actief: wel.
    expect((await verkeerVoorVandaag(gebied, ERVOOR)).some((v) => v.wegen.includes('A10'))).toBe(false);
    expect((await verkeerVoorVandaag(gebied, TIJDENS)).some((v) => v.wegen.includes('A10'))).toBe(true);
    // Vandaag → Nederland: alleen als die bestemming aan staat, en alleen zolang de snelwegafsluiting actief is.
    expect((await verkeerVoorVandaag(gebied, TIJDENS, 'vandaag-nederland')).length).toBe(0);
    await db!.query(`UPDATE nz_bron_bestemmingen SET aan = true WHERE bron = $1 AND bestemming = 'vandaag-nederland'`, [eerste]);
    expect((await verkeerVoorVandaag(gebied, TIJDENS, 'vandaag-nederland')).some((v) => v.wegen.includes('A10'))).toBe(true);
    expect((await verkeerVoorVandaag(gebied, ERVOOR, 'vandaag-nederland')).some((v) => v.wegen.includes('A10'))).toBe(false);
    // Opgeheven: beide aanbieders melden haar niet meer (momentopname) → niet meer actief, weg van Vandaag.
    const zonder = FIXTURE.replace(/<sit:situation [^>]*id="RWS01_SP467807_D2"[\s\S]*?<\/sit:situation>/, '');
    expect(zonder).not.toContain(A10_ID);
    await new Promise((r) => setTimeout(r, 5));
    await syncBron(db!, await bron(eerste), nepNet(zonder).ctx);
    const nogActief = (await verkeerItems(TIJDENS)).filter(v => v.wegen.includes('A10'));
    expect(nogActief).toHaveLength(1);
    expect(nogActief[0]).toMatchObject({ status: 'actief', bronnen: 1, meldingen: 1, bron: andere });
    expect((await verkeerVoorVandaag(gebied, TIJDENS)).some(v => v.wegen.includes('A10'))).toBe(true);
    await syncBron(db!, await bron(andere), nepNet(zonder.replace(A10_ID, 'x')).ctx);
    const na = (await verkeerItems(TIJDENS, { metOpgeheven: true })).filter((v) => v.wegen.includes('A10'));
    expect(na).toHaveLength(1);
    expect(na[0]).toMatchObject({status:'opgeheven', bronnen:2, meldingen:2});
    expect((await verkeerVoorVandaag(gebied, TIJDENS)).some((v) => v.wegen.includes('A10'))).toBe(false);
    expect((await verkeerVoorVandaag(gebied, TIJDENS, 'vandaag-nederland')).some((v) => v.wegen.includes('A10'))).toBe(false);
  });
});

describe.skipIf(!db)('sync: fouten, backoff, meldingen, evenementen', () => {
  it('na drie fouten op rij een melding voor beheerders; bij succes verdwijnt die', async () => {
    const net = nepNet();
    const { ids: [id] } = await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, net, (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer']);
    const kapot = { ...net.ctx, ophalen: async () => ({ status: 503, headers: {}, body: Buffer.alloc(0) }) };
    for (let n = 1; n <= 3; n++) {
      expect((await syncBron(db!, await bron(id), kapot)).status).toBe('mislukt');
      const b = await bron(id);
      expect(b.fouten_op_rij).toBe(n);
      const wacht = (new Date(b.volgende_sync_at).getTime() - Date.now()) / 60000;
      expect(wacht).toBeGreaterThan(b.interval_minuten * 2 ** n - 1);
    }
    expect((await db!.query(`SELECT gebruiker, link FROM nz_meldingen WHERE groep_sleutel = $1 AND gelezen_at IS NULL`, [`bron-fout:${id}`])).rows).toEqual([{ gebruiker: BEHEERDER, link: `/bronnen/${id}` }]);
    expect((await syncBron(db!, await bron(id), net.ctx)).status).toBe('gelukt');
    expect((await db!.query(`SELECT count(*)::int AS n FROM nz_meldingen WHERE groep_sleutel = $1 AND gelezen_at IS NULL`, [`bron-fout:${id}`])).rows[0].n).toBe(0);
    expect((await bron(id)).fouten_op_rij).toBe(0);
  });

  it('evenementen van twee aanbieders: één zichtbaar, afgelopen niet', async () => {
    const u = (await db!.query(`INSERT INTO nz_uitgevers (domein, naam, status) VALUES ('ev-test.nl', 'Ev', 'goedgekeurd') RETURNING id`)).rows[0].id;
    for (const id of ['ev-a', 'ev-b']) {
      await db!.query(`INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, connector, config, inhoudtype, uitgever_id, actief) VALUES ($1, $1, 'https://ev-test.nl', $2, 'journalistiek', 'ics', '{}', 'evenementen', $3, true)`,
        [id, `https://ev-test.nl/${id}.ics`, u]);
      await db!.query(`INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan) VALUES ($1, 'agenda-evenementen', true)`, [id]);
    }
    const ics = (uid: string) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:Kerstmarkt Westergas\r\nDTSTART:20271218T100000Z\r\nDTEND:20271218T180000Z\r\nLOCATION:Westergasfabriek Amsterdam\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:${uid}-oud\r\nSUMMARY:Oud evenement\r\nDTSTART:20200101T100000Z\r\nDTEND:20200101T120000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;
    const extra = { 'https://ev-test.nl/ev-a.ics': ics('a'), 'https://ev-test.nl/ev-b.ics': ics('b') };
    const net = nepNet(FIXTURE, extra);
    for (const id of ['ev-a', 'ev-b']) expect((await syncBron(db!, await bron(id), net.ctx)).status).toBe('gelukt');
    const { agendaItems } = await import('./agenda-db');
    const lijst = await agendaItems('evenement', new Date('2027-12-01T00:00:00Z'));
    expect(lijst.map((e) => e.titel)).toEqual(['Kerstmarkt Westergas']);
    expect(lijst[0].categorie).toBe('markt');
  });
});

describe.skipIf(!db)('RLS', () => {
  it('alle eigen tabellen hebben RLS (FORCE bij persoonlijke tabellen)', async () => {
    const { rows } = await db!.query(`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname LIKE 'nz\\_%' AND relkind = 'r'`);
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
    for (const t of ['nz_meldingen', 'nz_verhaallijnen', 'nz_signalen', 'nz_gevolgde_wegen', 'nz_ai_instructies']) expect(rows.find((r) => r.relname === t)?.relforcerowsecurity).toBe(true);
  });
  it('namens een lezer zie je alleen je eigen rijen, ook zonder WHERE', async () => {
    await db!.query(`INSERT INTO nz_meldingen (gebruiker, soort, titel) VALUES ($1, 'x', 'van lid'), ($2, 'x', 'van beheerder')`, [LID, BEHEERDER]);
    // Een superuser of BYPASSRLS-rol (zoals in CI) negeert RLS; test dan met een gewone rol zonder die rechten.
    const rol = (await db!.query(`SELECT rolsuper OR rolbypassrls AS omzeilt FROM pg_roles WHERE rolname = current_user`)).rows[0];
    let wissel = '';
    if (rol.omzeilt) {
      await db!.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nz_rls_test') THEN CREATE ROLE nz_rls_test NOLOGIN; END IF; END $$`);
      await db!.query(`GRANT USAGE ON SCHEMA ${(await db!.query(`SELECT current_schema() AS s`)).rows[0].s} TO nz_rls_test`);
      await db!.query(`GRANT SELECT, INSERT ON nz_meldingen TO nz_rls_test`);
      await db!.query(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA ${(await db!.query(`SELECT current_schema() AS s`)).rows[0].s} TO nz_rls_test`);
      wissel = 'SET LOCAL ROLE nz_rls_test';
    }
    const namens = async <T,>(sql: string, args: unknown[] = []) => {
      const c = await db!.connect();
      try {
        await c.query('BEGIN');
        if (wissel) await c.query(wissel);
        await c.query(`SELECT set_config('nz.gebruiker', $1, true)`, [LID]);
        const r = await c.query(sql, args);
        await c.query('COMMIT');
        return r.rows as T[];
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    };
    expect((await namens<{ titel: string }>(`SELECT titel FROM nz_meldingen`)).map((r) => r.titel)).toEqual(['van lid']);
    await expect(namens(`INSERT INTO nz_meldingen (gebruiker, soort, titel) VALUES ($1, 'x', 'vals')`, [BEHEERDER])).rejects.toThrow(/row-level security/);
    // De helper in de app doet hetzelfde (zonder rolwissel; in productie is de app-rol geen superuser).
    if (!rol.omzeilt) {
      const { alsGebruiker } = await import('./db');
      expect((await alsGebruiker(LID, (c) => c.query(`SELECT titel FROM nz_meldingen`))).rows.map((r) => r.titel)).toEqual(['van lid']);
    }
    // Zonder lezer (worker, beheer) blijft alles zichtbaar.
    expect((await db!.query(`SELECT count(*)::int AS n FROM nz_meldingen`)).rows[0].n).toBe(2);
  });
});

describe.skipIf(!db)('storing in nieuwsfeeds', () => {
  it('één gebundelde melding bij de derde mislukking, niet bij de eerste en niet opnieuw', async () => {
    const zet = (n: number) => db!.query(`UPDATE nz_feedbronnen SET rss_fouten = $1, laatste_fout = 'HTTP 403', laatste_controle = now() WHERE id LIKE 'rss-kapot%'`, [n]);
    await db!.query(`INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, connector) VALUES ('rss-kapot-a', 'A', 'https://a.nl', 'https://a.nl/rss', 'rss', 'rss'), ('rss-kapot-b', 'B', 'https://b.nl', 'https://b.nl/rss', 'rss', 'rss')`);
    const begin = new Date(Date.now() - 5000);
    await zet(1); expect(await feedStoringen(db!, begin)).toBe(0);
    await zet(3); expect(await feedStoringen(db!, begin)).toBe(2);
    expect((await db!.query(`SELECT titel, link, aantal FROM nz_meldingen WHERE groep_sleutel = 'bron-fout:rss'`)).rows).toEqual([{ titel: '2 nieuwsbronnen werken niet', link: '/bronnen', aantal: 2 }]);
    await zet(4); expect(await feedStoringen(db!, begin)).toBe(0);
  });
});

describe.skipIf(!db)('bronsuggesties', () => {
  it('register: bekende bronnen die nog niet gekoppeld zijn, één per organisatie, idempotent; afgewezen blijft afgewezen', async () => {
    expect(await registerSuggesties(db!, 'evenementen')).toBeGreaterThanOrEqual(2);
    expect(await registerSuggesties(db!, 'evenementen')).toBe(0);
    const namen = (await db!.query(`SELECT naam FROM nz_bronsuggesties WHERE inhoudtype = 'evenementen' ORDER BY naam`)).rows.map((r) => r.naam);
    expect(namen).toEqual(expect.arrayContaining(['Melkweg', 'RAI Amsterdam']));
    await db!.query(`UPDATE nz_bronsuggesties SET status = 'afgewezen' WHERE naam = 'Melkweg'`);
    await registerSuggesties(db!, 'evenementen');
    expect((await db!.query(`SELECT status FROM nz_bronsuggesties WHERE naam = 'Melkweg'`)).rows[0].status).toBe('afgewezen');
    // Een gekoppelde bron wordt niet voorgesteld.
    await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, nepNet(), (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer']);
    await db!.query(`INSERT INTO nz_bronsuggesties (inhoudtype, naam, url, waarom, herkomst, test) VALUES ('verkeer', 'Rijkswaterstaat', 'https://' || (SELECT domein FROM nz_uitgevers WHERE naam = 'Rijkswaterstaat'), '', 'register', '{}')`);
    await registerSuggesties(db!, 'verkeer'); // een eerder voorstel verdwijnt zodra de bron gekoppeld is
    expect((await db!.query(`SELECT naam FROM nz_bronsuggesties WHERE inhoudtype = 'verkeer'`)).rows.map((r) => r.naam)).not.toContain('Rijkswaterstaat');
  });
  it('AI-voorstellen worden getest; al gekoppelde en ongeldige adressen vallen weg', async () => {
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Jazz in het park\r\nDTSTART:20271218T190000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const net = nepNet(FIXTURE, { 'https://podium-test.nl/agenda.ics': ics });
    await ontdekEnBewaar({ naam: 'Rijkswaterstaat' }, nepNet(), (k) => /^Tijdelijke/.test(k.naam), ['agenda-verkeer']);
    const r = await slaAiSuggestiesOp(db!, 'evenementen', [
      { naam: 'Podium Test', url: 'https://podium-test.nl/agenda.ics', waarom: 'Eigen agenda' },
      { naam: 'Kapot', url: 'https://bestaat-niet-test.nl/x' },
      { naam: 'Al gekoppeld', url: 'https://www.rijkswaterstaat.nl/agenda' },
      { naam: 'Geen adres', url: 'javascript:alert(1)' },
    ], net.ctx);
    expect(r.map((x) => x.status)).toEqual(['werkt', 'fout']);
    const t = (await db!.query(`SELECT herkomst, test FROM nz_bronsuggesties WHERE url = 'https://podium-test.nl/agenda.ics'`)).rows[0];
    expect(t).toMatchObject({ herkomst: 'ai', test: { status: 'werkt', voorbeelden: ['Jazz in het park'] } });
  });
});
