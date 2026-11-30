// Slaat artikelen op uit alle adapters (RSS, GDELT, Bron toevoegen) in één genormaliseerde vorm:
// canonieke URL, uitgever, taal, kopsleutel. Hetzelfde adres van een andere feed wordt niet nog eens opgeslagen;
// een overgenomen kop van een andere uitgever wordt als syndicatie gemarkeerd (geen onafhankelijke bevestiging).
import { bijnaKopie } from '../src/lib/news-engine.mjs';
import { canoniekeUrl, titelSleutel } from './nieuws/normaliseer.mjs';

/**
 * @param {any} db
 * @param {string | null} bron feed-id (null bij GDELT)
 * @param {any[]} items
 * @param {{ uitgever_id?: number | null, taal?: string | null, adapter?: string }} [opties]
 * @returns {Promise<number>} aantal nieuwe artikelen
 */
export async function slaItemsOp(db, bron, items, opties = {}) {
  // Network I/O is parallel; serialize canonical identity writes across worker processes.
  if (typeof db.totalCount !== 'number' || typeof db.connect !== 'function') return slaItemsInTransactie(db, bron, items, opties);
  const c=await db.connect();
  try { await c.query('BEGIN'); await c.query("SELECT pg_advisory_xact_lock(hashtext('nz_feeditems_ingest'))"); const n=await slaItemsInTransactie(c,bron,items,opties); await c.query('COMMIT'); return n; }
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function slaItemsInTransactie(db, bron, items, { uitgever_id = null, taal = null, adapter = 'rss' } = {}) {
  let nieuw = 0;
  for (const i of items) {
    const canoniek = i.canonieke_url ?? canoniekeUrl(i.url) ?? i.url;
    // Al opgeslagen via een andere feed of adapter (bijvoorbeeld NOS en NOS Buitenland): niet dubbel opslaan.
    const dubbel = await db.query(
      `SELECT 1 FROM nz_feeditems WHERE canonieke_url = $1 AND (bron IS DISTINCT FROM $2 OR adapter <> $3) LIMIT 1`,
      [canoniek, bron, adapter],
    );
    if (dubbel.rows.length) continue;
    const sleutel = titelSleutel(i.titel);
    const res = await db.query(
      `INSERT INTO nz_feeditems (bron, guid, url, titel, samenvatting, gepubliceerd, afbeelding, categorieen, adapter, extern_id,
         canonieke_url, uitgever_id, taal, land, titel_sleutel, bestemmingen)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT ${i.extern_id ? '(adapter, extern_id) WHERE extern_id IS NOT NULL' : '(bron, guid)'} DO UPDATE SET
         titel = EXCLUDED.titel, samenvatting = EXCLUDED.samenvatting, url = EXCLUDED.url, afbeelding = EXCLUDED.afbeelding,
         categorieen = EXCLUDED.categorieen, titel_sleutel = EXCLUDED.titel_sleutel, bestemmingen = COALESCE(EXCLUDED.bestemmingen, nz_feeditems.bestemmingen), gewijzigd_at = now()
       WHERE nz_feeditems.titel IS DISTINCT FROM EXCLUDED.titel OR nz_feeditems.samenvatting IS DISTINCT FROM EXCLUDED.samenvatting
         OR nz_feeditems.afbeelding IS DISTINCT FROM EXCLUDED.afbeelding OR nz_feeditems.categorieen IS DISTINCT FROM EXCLUDED.categorieen
         OR nz_feeditems.url IS DISTINCT FROM EXCLUDED.url OR (EXCLUDED.bestemmingen IS NOT NULL AND nz_feeditems.bestemmingen IS DISTINCT FROM EXCLUDED.bestemmingen)
       RETURNING id, (xmax = 0) AS ingevoegd`,
      [bron, String(i.guid ?? i.extern_id ?? canoniek).slice(0, 500), String(i.url).slice(0, 1000), i.titel, i.samenvatting ?? '', i.gepubliceerd,
        i.afbeelding ?? null, i.categorieen ?? [], adapter, i.extern_id ?? null, String(canoniek).slice(0, 1000), i.uitgever_id ?? uitgever_id,
        i.taal ?? taal, i.land ?? null, sleutel, i.bestemmingen ?? null],
    );
    const r = res.rows[0];
    if (!r?.ingevoegd) continue;
    nieuw++;
    if (sleutel.length >= 20) {
      await db.query(
        `UPDATE nz_feeditems SET syndicatie_van = (
           SELECT o.id FROM nz_feeditems o WHERE o.titel_sleutel = $2 AND o.id <> $1 AND o.uitgever_id IS DISTINCT FROM $3
             AND o.syndicatie_van IS NULL AND o.gepubliceerd BETWEEN $4::timestamptz - interval '48 hours' AND $4::timestamptz
           ORDER BY o.gepubliceerd, o.id LIMIT 1)
         WHERE id = $1`,
        [r.id, sleutel, i.uitgever_id ?? uitgever_id, i.gepubliceerd],
      );
    }
    // Alleen bijna letterlijk overgenomen langere feedtekst; geen clustering als bewijs voor syndicatie.
    if(String(i.samenvatting??'').length>=140){
      const kandidaten=(await db.query(`SELECT id,samenvatting FROM nz_feeditems WHERE id<>$1 AND uitgever_id IS DISTINCT FROM $2 AND syndicatie_van IS NULL AND gepubliceerd BETWEEN $3::timestamptz-interval '48 hours' AND $3::timestamptz AND length(samenvatting)>=140 ORDER BY gepubliceerd DESC LIMIT 300`,[r.id,i.uitgever_id??uitgever_id,i.gepubliceerd])).rows;
      const kopie=kandidaten.find(k=>bijnaKopie(k.samenvatting,i.samenvatting));
      if(kopie)await db.query('UPDATE nz_feeditems SET syndicatie_van=$2 WHERE id=$1 AND syndicatie_van IS NULL',[r.id,kopie.id]);
    }
  }
  return nieuw;
}
