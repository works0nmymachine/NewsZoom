// Bronsuggesties: bronnen die nog niet gekoppeld zijn, per onderdeel (nieuws, evenementen, films, verkeer).
// Uit het register (gratis, direct) of gevonden door AI op het web (alleen op verzoek). Wat AI vindt, wordt
// eerst echt getest met de connectoren; toevoegen gaat daarna via de gewone ontdekking met expliciet opslaan.
import { domeinVan } from '../nieuws/normaliseer.mjs';
import { kandidatenUitAdres, register, testKandidaat } from './ontdekking.mjs';

export const SOORTEN = ['evenementen', 'films', 'verkeer', 'nieuws'];

/** Domeinen die al gekoppeld zijn (feeds en bronnen), zodat we die niet opnieuw voorstellen. */
export async function gekoppeldeDomeinen(db) {
  const { rows } = await db.query(`SELECT homepage, feed_url, config->>'url' AS url FROM nz_feedbronnen`);
  const uit = new Set();
  for (const r of rows) for (const u of [r.homepage, r.feed_url, r.url]) { const d = u ? domeinVan(u) : null; if (d) uit.add(d); }
  return uit;
}

/**
 * Zet bekende bronnen uit het register als suggestie klaar (één per organisatie), als ze nog niet gekoppeld
 * zijn. Idempotent; afgewezen suggesties blijven afgewezen.
 */
export async function registerSuggesties(db, inhoudtype) {
  const al = await gekoppeldeDomeinen(db);
  let n = 0;
  for (const o of register()) {
    const feeds = (o.feeds ?? []).filter((f) => f.inhoudtype === inhoudtype);
    if (!feeds.length || !o.domein) continue;
    const gekoppeld = feeds.every((f) => al.has(domeinVan(f.config?.url ?? '')) && al.has(o.domein));
    if (gekoppeld || al.has(o.domein)) {
      // Intussen toegevoegd (of standaard geworden): dan is het geen bron meer die je nog niet hebt.
      await db.query(`DELETE FROM nz_bronsuggesties WHERE inhoudtype = $1 AND url = $2 AND herkomst = 'register' AND status = 'nieuw'`, [inhoudtype, `https://${o.domein}`]);
      continue;
    }
    const r = await db.query(
      `INSERT INTO nz_bronsuggesties (inhoudtype, naam, url, waarom, herkomst, test) VALUES ($1, $2, $3, $4, 'register', $5)
       ON CONFLICT (inhoudtype, url) DO NOTHING`,
      [inhoudtype, o.naam, `https://${o.domein}`, feeds.map((f) => f.naam).join(' · '), { status: 'bekend', aanbieders: [...new Set(feeds.map((f) => f.aanbieder))] }],
    );
    n += r.rowCount ?? 0;
  }
  return n;
}

/** Test één voorgesteld adres: welke koppeling, werkt die, en een paar echte voorbeelden. */
export async function testAdres(url, ctx) {
  try {
    const ks = await kandidatenUitAdres(url, ctx);
    if (!ks.length) return { status: 'geen-koppeling' };
    let beste = null;
    for (const k of ks.slice(0, 3)) {
      const t = await testKandidaat(k, ctx);
      if (!beste || (t.status === 'werkt' && beste.status !== 'werkt')) beste = t;
      if (t.status === 'werkt' && t.oordeel === 'goed') break;
    }
    return {
      status: beste.status, connector: beste.connector, aantal: beste.aantal ?? 0, oordeel: beste.oordeel ?? null, inhoudtype: beste.inhoudtype ?? null,
      voorbeelden: (beste.voorbeelden ?? []).slice(0, 3).map((v) => v.titel), fout: beste.fout ?? null,
    };
  } catch (e) {
    return { status: 'fout', fout: String(e?.message ?? e).slice(0, 200) };
  }
}

/** Sla AI-voorstellen op na een test. Al gekoppelde of al bekende adressen worden overgeslagen. */
export async function slaAiSuggestiesOp(db, inhoudtype, voorstellen, ctx) {
  const al = await gekoppeldeDomeinen(db);
  const uit = [];
  for (const v of voorstellen.slice(0, 10)) {
    const url = String(v.url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    const d = domeinVan(url);
    if (!d || al.has(d)) continue;
    const test = await testAdres(url, ctx);
    const r = await db.query(
      `INSERT INTO nz_bronsuggesties (inhoudtype, naam, url, waarom, herkomst, test) VALUES ($1, $2, $3, $4, 'ai', $5)
       ON CONFLICT (inhoudtype, url) DO UPDATE SET test = EXCLUDED.test WHERE nz_bronsuggesties.status = 'nieuw'
       RETURNING id`,
      [inhoudtype, String(v.naam ?? d).slice(0, 200), url.slice(0, 500), String(v.waarom ?? '').slice(0, 500), test],
    );
    if (r.rows[0]) uit.push({ url, status: test.status });
  }
  return uit;
}
