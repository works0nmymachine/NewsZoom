// Standaardbronnen voor verkeer, evenementen en films: vastgelegd in data/feeds.json (standaardbronnen) door de
// eigenaar, net als de nieuwsfeeds. De koppeling zelf komt uit het bronnenregister. De worker maakt ze aan of werkt
// ze bij; pauzeren, interval en bestemmingen die later in de app zijn aangepast, blijven staan. Heeft iemand dezelfde
// koppeling al zelf toegevoegd, dan komt er geen tweede.
import { PASSEND } from './routering.mjs';
import { STANDAARD_INTERVAL } from './sync.mjs';

const REIKWIJDTE = [['vandaag-lokaal', 'lokaal'], ['vandaag-nederland', 'nederland']];

/**
 * @param {{ id: string, organisatie: string, feed: string, bestemmingen: string[] }[]} lijst uit feeds.json
 * @param {{ naam: string, domein: string, taal?: string, feeds?: any[] }[]} register organisaties uit bronnenregister.json
 * @returns {{ id: string, naam: string, homepage: string, domein: string, taal: string, feed: any, inhoudtype: string, bestemmingen: string[] }[]}
 */
export function standaardBronnen(lijst = [], register = []) {
  const uit = [];
  for (const s of lijst) {
    const org = register.find((o) => o.naam === s.organisatie);
    const feed = org?.feeds?.find((f) => f.naam === s.feed);
    if (!org || !feed) throw new Error(`Standaardbron ${s.id}: ${s.organisatie} / ${s.feed} staat niet in het bronnenregister`);
    const inhoudtype = PASSEND[feed.inhoudtype] ? feed.inhoudtype : 'nieuws';
    const fout = s.bestemmingen.filter((b) => !PASSEND[inhoudtype].includes(b));
    if (fout.length) throw new Error(`Standaardbron ${s.id}: bestemming ${fout.join(', ')} past niet bij ${inhoudtype}`);
    uit.push({ id: s.id, naam: `${org.naam}: ${feed.naam}`, homepage: `https://${org.domein}`, domein: org.domein, taal: org.taal ?? 'nl', feed, inhoudtype, bestemmingen: s.bestemmingen });
  }
  return uit;
}

/** Aanmaken of bijwerken in de database. Geeft de ids die nu actief horen te zijn. */
export async function standaardBronnenBijwerken(db, lijst, register) {
  const ids = [];
  for (const s of standaardBronnen(lijst, register)) {
    const url = String(s.feed.config?.url ?? '');
    // Al zelf toegevoegd (zelfde adres, zelfde soort koppeling)? Dan die gebruiken.
    const dubbel = url && (await db.query(`SELECT 1 FROM nz_feedbronnen WHERE feed_url = $1 AND connector = $2 AND id <> $3 AND actief`, [url, s.feed.connector, s.id])).rowCount;
    if (dubbel) continue;
    // De uitgever is door de eigenaar gekozen: goedgekeurd. Een eerdere afwijzing blijft staan.
    await db.query(
      `INSERT INTO nz_uitgevers (domein, naam, taal, status, ontdekt_via, besluit_bron, besluit_at) VALUES ($1, $2, $3, 'goedgekeurd', 'configuratie', 'configuratie', now())
       ON CONFLICT (domein) DO UPDATE SET status = 'goedgekeurd', besluit_bron = 'configuratie', besluit_at = now() WHERE nz_uitgevers.status IN ('wachtend', 'uitgesteld')`,
      [s.domein, s.naam.split(':')[0], s.taal],
    );
    const reikwijdte = REIKWIJDTE.find(([b]) => s.bestemmingen.includes(b))?.[1] ?? null;
    await db.query(
      `INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, reikwijdte, onderwerpen, taal, actief, herkomst, connector, config, inhoudtype,
         interval_minuten, volgende_sync_at, uitgever_id)
       VALUES ($1, $2, $3, $4, 'officieel', $5, '{}', $6, true, 'bestand', $7, $8, $9, $10, now(), (SELECT id FROM nz_uitgevers WHERE domein = $11))
       ON CONFLICT (id) DO UPDATE SET naam = $2, homepage = $3, actief = true,
         feed_url = CASE WHEN nz_feedbronnen.handmatig THEN nz_feedbronnen.feed_url ELSE $4 END,
         connector = CASE WHEN nz_feedbronnen.handmatig THEN nz_feedbronnen.connector ELSE $7 END,
         config = CASE WHEN nz_feedbronnen.handmatig THEN nz_feedbronnen.config ELSE $8 END,
         inhoudtype = CASE WHEN nz_feedbronnen.handmatig THEN nz_feedbronnen.inhoudtype ELSE $9 END,
         uitgever_id = coalesce(nz_feedbronnen.uitgever_id, EXCLUDED.uitgever_id)`,
      [s.id, s.naam, s.homepage, url, reikwijdte, s.taal, s.feed.connector, s.feed.config, s.inhoudtype,
        s.feed.interval ?? STANDAARD_INTERVAL[s.inhoudtype], s.domein],
    );
    for (const b of PASSEND[s.inhoudtype]) {
      await db.query(
        `INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, aanbevolen, reden) VALUES ($1, $2, $3, $3, 'Standaardbron') ON CONFLICT (bron, bestemming) DO NOTHING`,
        [s.id, b, s.bestemmingen.includes(b)],
      );
    }
    ids.push(s.id);
  }
  return ids;
}
