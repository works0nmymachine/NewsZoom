// Synchronisatie van één bron via zijn connector: ophalen, normaliseren, routeren, opslaan (nieuws, agenda,
// verkeer), ontdubbelen, en de bronstatus en -geschiedenis bijwerken. Bij herhaalde fouten: langer wachten
// (exponentieel, max. 24 uur) en na drie fouten op rij een melding voor beheerders.
import { CONNECTOREN } from '../connectors/index.mjs';
import { binnenBuiten, familievriendelijk } from '../connectors/categorie.mjs';
import { slaItemsOp } from '../feed-opslaan.mjs';
import { titelSleutel } from '../nieuws/normaliseer.mjs';
import { routeer } from './routering.mjs';

export const STANDAARD_INTERVAL = { nieuws: 20, evenementen: 1440, films: 1440, verkeer: 5 };

/** Wachttijd na n fouten op rij: interval × 2^n, minimaal het interval, maximaal 24 uur. */
export const wachtMinuten = (interval, fouten) => Math.min(1440, interval * 2 ** Math.min(fouten, 10));

async function bestemmingenVan(db, bron) {
  const { rows } = await db.query(`SELECT bestemming, categorie FROM nz_bron_bestemmingen WHERE bron = $1 AND aan`, [bron]);
  return { aan: new Set(rows.map((r) => r.bestemming)), categorie: rows.find((r) => r.categorie)?.categorie ?? null };
}

export async function slaEvenementenOp(db, bron, items, { aan, categorie }) {
  let nieuw = 0;
  let bijgewerkt = 0;
  for (const e of items) {
    const cat = categorie && e.soort === 'evenement' ? categorie : e.categorie;
    const dag = e.start ? e.start.slice(0, 10) : '';
    const sleutel = `${e.soort}:${titelSleutel(e.titel).slice(0, 80)}:${dag}`;
    const r = await db.query(
      `INSERT INTO nz_evenementen (bron, extern_id, hoofdcategorie, categorie, titel, beschrijving, start_at, eind_at, hele_dag, locatie, plaats, lat, lon, url,
         prijs, gratis, familie, status, extra, bestemmingen, ontdubbel_sleutel, binnen)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
       ON CONFLICT (bron, extern_id) DO UPDATE SET categorie = EXCLUDED.categorie, titel = EXCLUDED.titel, beschrijving = EXCLUDED.beschrijving,
         start_at = EXCLUDED.start_at, eind_at = EXCLUDED.eind_at, hele_dag = EXCLUDED.hele_dag, locatie = EXCLUDED.locatie, plaats = EXCLUDED.plaats,
         lat = coalesce(EXCLUDED.lat, nz_evenementen.lat), lon = coalesce(EXCLUDED.lon, nz_evenementen.lon), url = EXCLUDED.url, prijs = EXCLUDED.prijs,
         status = EXCLUDED.status, familie = EXCLUDED.familie, binnen = EXCLUDED.binnen, extra = EXCLUDED.extra, bestemmingen = EXCLUDED.bestemmingen, ontdubbel_sleutel = EXCLUDED.ontdubbel_sleutel, laatst_gezien_at = now()
       RETURNING id, (xmax = 0) AS nieuw`,
      [bron, e.extern_id, e.soort === 'film' ? 'film' : 'evenement', cat, e.titel, e.beschrijving ?? '', e.start, e.eind, !!e.hele_dag, e.locatie, e.plaats, e.lat, e.lon,
        e.url, e.prijs, e.gratis, familievriendelijk(`${e.titel} ${e.beschrijving}`), e.status ?? 'gepland', e.extra ?? {}, routeer(e, aan), sleutel, e.soort === 'film' ? true : binnenBuiten({ ...e, categorie: cat })],
    );
    if (r.rows[0].nieuw) nieuw++; else bijgewerkt++;
    // Ontdubbelen over aanbieders: hetzelfde evenement (kop en dag) van een andere bron wijst naar het oudste.
    await db.query(
      `UPDATE nz_evenementen SET dubbel_van = (SELECT o.id FROM nz_evenementen o WHERE o.ontdubbel_sleutel = $2 AND o.bron <> $3 AND o.dubbel_van IS NULL AND o.id < $1 ORDER BY o.id LIMIT 1)
       WHERE id = $1`,
      [r.rows[0].id, sleutel, bron],
    );
  }
  return { nieuw, bijgewerkt };
}

export async function slaVerkeerOp(db, bron, items, { momentopname = false, start }) {
  let nieuw = 0;
  let bijgewerkt = 0;
  for (const m of items) {
    const r = await db.query(
      `INSERT INTO nz_verkeer (bron, extern_id, soort, titel, beschrijving, wegen, start_at, eind_at, bron_status, geannuleerd, opgeheven_at, ernst, lat, lon, plaats, beheerder,
         url, ontdubbel_sleutel, bron_versie_at, richting, koers)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $11 THEN now() END, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
       ON CONFLICT (bron, extern_id) DO UPDATE SET soort = EXCLUDED.soort, titel = EXCLUDED.titel, beschrijving = EXCLUDED.beschrijving,
         wegen = ARRAY(SELECT DISTINCT w FROM unnest(EXCLUDED.wegen || coalesce(nz_verkeer.osm_wegen, '{}')) AS w ORDER BY w),
         start_at = EXCLUDED.start_at, eind_at = EXCLUDED.eind_at, bron_status = EXCLUDED.bron_status, geannuleerd = EXCLUDED.geannuleerd,
         opgeheven_at = CASE WHEN $11 THEN coalesce(nz_verkeer.opgeheven_at, now()) ELSE NULL END,
         ernst = EXCLUDED.ernst, plaats=EXCLUDED.plaats, beheerder=EXCLUDED.beheerder, url=EXCLUDED.url, lat = EXCLUDED.lat, lon = EXCLUDED.lon, ontdubbel_sleutel = EXCLUDED.ontdubbel_sleutel, bron_versie_at = EXCLUDED.bron_versie_at, richting = EXCLUDED.richting, koers = EXCLUDED.koers, laatst_gezien_at = now()
       RETURNING id, (xmax = 0) AS nieuw`,
      [bron, m.extern_id, m.type, m.titel, m.beschrijving ?? '', m.wegen ?? [], m.start, m.eind, m.bron_status, !!m.geannuleerd, !!m.beeindigd, m.ernst ?? 'laag',
        m.lat, m.lon, m.plaats, m.beheerder, m.url ?? null, m.ontdubbel_sleutel ?? m.plek_sleutel ?? null, m.versie ? new Date(m.versie) : null, m.richting ?? null, m.koers ?? null],
    );
    if (r.rows[0].nieuw) nieuw++; else bijgewerkt++;
    const id = r.rows[0].id;
    // Ontdubbelen: dezelfde melding bij een andere bron (zelfde NDW-referentie, of zelfde plek en dag).
    await db.query(
      `UPDATE nz_verkeer v SET dubbel_van = (SELECT o.id FROM nz_verkeer o WHERE o.dubbel_van IS NULL AND o.id < v.id AND o.soort=v.soort AND o.geannuleerd=v.geannuleerd AND o.opgeheven_at IS NULL
         AND o.ontdubbel_sleutel = v.ontdubbel_sleutel AND v.ontdubbel_sleutel NOT LIKE 'geo:%'
         AND o.start_at IS NOT DISTINCT FROM v.start_at AND o.eind_at IS NOT DISTINCT FROM v.eind_at
         AND (cardinality(o.wegen)=0 OR cardinality(v.wegen)=0 OR o.wegen && v.wegen)
         ORDER BY o.id LIMIT 1)
       WHERE v.id = $1`,
      [id],
    );
  }
  // Momentopname (bijvoorbeeld NDW actueel beeld): wat niet meer in de feed staat, is opgeheven.
  let opgeheven = 0;
  if (momentopname) {
    const r = await db.query(`UPDATE nz_verkeer SET opgeheven_at = now() WHERE bron = $1 AND opgeheven_at IS NULL AND laatst_gezien_at < $2`, [bron, start]);
    opgeheven = r.rowCount ?? 0;
  }
  return { nieuw, bijgewerkt, opgeheven };
}

/**
 * Synchroniseert één bron. ctx: { ophalen, ophalenStroom, env, nu, meld }.
 * @returns {Promise<{ status: string, opgehaald?: number, nieuw?: number, fout?: string }>}
 */
export async function syncBron(db, bron, ctx) {
  const start = new Date();
  const s = await db.query(`INSERT INTO nz_bron_syncs (bron) VALUES ($1) RETURNING id`, [bron.id]);
  const syncId = s.rows[0].id;
  const interval = bron.interval_minuten ?? STANDAARD_INTERVAL[bron.inhoudtype] ?? 60;
  try {
    const connector = CONNECTOREN[bron.connector];
    if (!connector) throw new Error(`Onbekende connector ${bron.connector}`);
    const config = { ...bron.config, url: bron.config?.url ?? bron.feed_url };
    const r = await connector.haal(config, ctx);
    const best = await bestemmingenVan(db, bron.id);
    const perSoort = { artikel: [], evenement: [], film: [], verkeer: [] };
    for (const i of r.items) (perSoort[i.soort] ?? []).push(i);
    let nieuw = 0;
    let bijgewerkt = 0;
    if (perSoort.artikel.length) {
      const items = perSoort.artikel.map((i) => ({ ...i, bestemmingen: routeer(i, best.aan, { taal: bron.taal }) }));
      nieuw += await slaItemsOp(db, bron.id, items, { uitgever_id: bron.uitgever_id, taal: bron.taal, adapter: bron.connector === 'rss' ? 'rss' : bron.connector });
    }
    const ev = [...perSoort.evenement, ...perSoort.film];
    if (ev.length) { const x = await slaEvenementenOp(db, bron.id, ev, best); nieuw += x.nieuw; bijgewerkt += x.bijgewerkt; }
    if (perSoort.verkeer.length || r.momentopname) {
      const x = await slaVerkeerOp(db, bron.id, perSoort.verkeer, { momentopname: !!r.momentopname || !!config.momentopname, start });
      nieuw += x.nieuw; bijgewerkt += x.bijgewerkt;
    }
    await db.query(
      `UPDATE nz_feedbronnen SET laatste_controle = now(), laatste_poging = now(), laatste_succes = now(), laatste_fout = NULL, laatste_aantal = $2, fouten_op_rij = 0,
         volgende_sync_at = now() + make_interval(mins => $3) WHERE id = $1`,
      [bron.id, r.items.length, interval],
    );
    await db.query(`UPDATE nz_bron_syncs SET klaar_at = now(), status = $2, opgehaald = $3, nieuw = $4, bijgewerkt = $5, duur_ms = $6 WHERE id = $1`,
      [syncId, r.items.length ? 'gelukt' : 'ongewijzigd', r.items.length, nieuw, bijgewerkt, Date.now() - start.getTime()]);
    // Een opgeloste storing: de foutmelding voor deze bron is niet meer actueel.
    await db.query(`UPDATE nz_meldingen SET gelezen_at = now() WHERE groep_sleutel = $1 AND gelezen_at IS NULL`, [`bron-fout:${bron.id}`]);
    return { status: 'gelukt', opgehaald: r.items.length, nieuw, info: r.info };
  } catch (e) {
    const fout = String(e?.message ?? e).slice(0, 300);
    const fouten = (bron.fouten_op_rij ?? 0) + 1;
    await db.query(
      `UPDATE nz_feedbronnen SET laatste_controle = now(), laatste_poging = now(), laatste_fout = $2, fouten_op_rij = $3, volgende_sync_at = now() + make_interval(mins => $4) WHERE id = $1`,
      [bron.id, fout, fouten, wachtMinuten(interval, fouten)],
    );
    await db.query(`UPDATE nz_bron_syncs SET klaar_at = now(), status = 'mislukt', fout = $2, duur_ms = $3 WHERE id = $1`, [syncId, fout, Date.now() - start.getTime()]);
    if (fouten === 3) {
      await db.query(
        `INSERT INTO nz_meldingen (gebruiker, soort, titel, tekst, link, groep_sleutel)
         SELECT id, 'bron-fout', $1, $2, $3, $4 FROM nz_gebruikers WHERE rol = 'beheerder'
         ON CONFLICT (gebruiker, groep_sleutel) WHERE gelezen_at IS NULL AND groep_sleutel IS NOT NULL DO UPDATE SET tekst = EXCLUDED.tekst, bijgewerkt_at = now()`,
        [`Bron ${bron.naam} werkt niet`, `Drie keer op rij mislukt: ${fout}`, `/bronnen/${encodeURIComponent(bron.id)}`, `bron-fout:${bron.id}`],
      );
    }
    return { status: 'mislukt', fout };
  }
}

/** Bronnen die aan de beurt zijn (niet-RSS; RSS loopt via de bestaande feedronde), met een lock per bron. */
export async function bronnenAanDeBeurt(db, max = 5) {
  const { rows } = await db.query(
    `UPDATE nz_feedbronnen SET volgende_sync_at = now() + interval '15 minutes'
     WHERE id IN (SELECT b.id FROM nz_feedbronnen b LEFT JOIN nz_uitgevers u ON u.id = b.uitgever_id
                  WHERE b.actief AND NOT b.gepauzeerd AND b.connector <> 'rss' AND (b.volgende_sync_at IS NULL OR b.volgende_sync_at <= now())
                    AND (u.id IS NULL OR u.status <> 'afgewezen')
                  ORDER BY b.volgende_sync_at NULLS FIRST LIMIT $1 FOR UPDATE OF b SKIP LOCKED)
     RETURNING *`,
    [max],
  );
  return rows;
}
