// Plant automatisch werk: regels draaien altijd (koppelen, breaking-kandidaten); AI-taken alleen voor functies
// die aan staan in de modus 'automatisch', idempotent per tijdvak. Er is geen geplande web-scan.
import { bundel } from '../../src/lib/rangorde.ts';
import { KOPPEL_DREMPEL, scoreAfbakening, TWIJFEL_DREMPEL } from '../nieuws/verhaallijnen.mjs';
import { ARTIKEL_SQL } from './functies.mjs';
import { laadConfig, zetInWachtrij } from './wachtrij.mjs';

const vak = (nu, minuten) => Math.floor(nu.getTime() / (minuten * 60_000));
const actief = (c) => c.aan && c.modus === 'automatisch';

/** Actieve lezers: bezoek in de afgelopen drie dagen. */
async function actieveLezers(db) {
  return (await db.query(`SELECT gebruiker FROM nz_bezoeken WHERE laatste_at > now() - interval '3 days'`)).rows.map((r) => r.gebruiker);
}

/** Regels: koppel nieuwe artikelen aan verhaallijnen; geeft twijfelgevallen per verhaallijn terug. */
export async function koppelMetRegels(db) {
  const { rows: lijnen } = await db.query(
    `SELECT l.id, v.afbakening FROM nz_verhaallijnen l
     JOIN nz_verhaallijn_versies v ON v.verhaallijn = l.id AND v.versie = l.versie`,
  );
  if (!lijnen.length) return { gekoppeld: 0, twijfel: new Map() };
  const { rows: artikelen } = await db.query(`${ARTIKEL_SQL} AND f.gepubliceerd > now() - interval '72 hours'`);
  let gekoppeld = 0;
  const twijfel = new Map();
  for (const l of lijnen) {
    const bekend = new Set((await db.query(`SELECT artikel FROM nz_artikel_koppelingen WHERE verhaallijn = $1`, [l.id])).rows.map((r) => Number(r.artikel)));
    for (const a of artikelen) {
      if (bekend.has(Number(a.id))) continue;
      const s = scoreAfbakening(a, l.afbakening);
      if (s >= KOPPEL_DREMPEL) {
        await db.query(`INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid) VALUES ($1, $2, 'regel', $3) ON CONFLICT DO NOTHING`,
          [l.id, a.id, Math.min(1, s / 6)]);
        gekoppeld++;
      } else if (s >= TWIJFEL_DREMPEL) {
        twijfel.set(Number(l.id), [...(twijfel.get(Number(l.id)) ?? []), Number(a.id)]);
      }
    }
  }
  return { gekoppeld, twijfel };
}

/** Kandidaten voor breaking: bundels met minstens n onafhankelijke (niet-gesyndiceerde) uitgevers binnen `uren`. */
export async function breakingKandidaten(db, { uren = 3, min = 3 } = {}) {
  const { rows } = await db.query(`${ARTIKEL_SQL} AND f.gepubliceerd > now() - make_interval(hours => $1) ORDER BY f.gepubliceerd`, [uren]);
  const items = rows.map((r) => ({ id: String(r.id), bron: String(r.uitgever_id), uitgever: String(r.uitgever_id), titel: r.titel, url: r.url, gepubliceerd: new Date(r.gepubliceerd).toISOString(), belang: 1 }));
  return bundel(items)
    .map((b) => ({ artikel: Number(b.hoofd.id), bronnen: new Set([b.hoofd.uitgever, ...b.ook.map((o) => o.uitgever)]).size, uren }))
    .filter((k) => k.bronnen >= min)
    .sort((a, b) => b.bronnen - a.bronnen)
    .slice(0, 10);
}

export async function plan(db, nu = new Date()) {
  const log = [];
  const cfg = {};
  for (const t of ['classificatie', 'relevantie', 'matching', 'breaking', 'voorkeuren', 'dossier', 'interesses']) cfg[t] = await laadConfig(db, t);
  const minuten = (t, std) => Math.max(5, Number(cfg[t].trigger?.interval_minuten ?? std));

  // Classificatie: alleen als er niet-geanalyseerde, goedgekeurde artikelen zijn (de functie doet eerst regels).
  if (actief(cfg.classificatie)) {
    const r = await zetInWachtrij(db, { taak: 'classificatie', sleutel: `batch:${vak(nu, minuten('classificatie', 20))}`, opnieuw: false });
    if (r.nieuw) log.push('classificatie');
  }

  // Verhaalkoppeling: regels altijd; twijfelgevallen en conceptafbakeningen naar de AI.
  const { gekoppeld, twijfel } = await koppelMetRegels(db);
  if (gekoppeld) log.push(`regels koppelden ${gekoppeld}`);
  if (actief(cfg.matching)) {
    const b = vak(nu, minuten('matching', 20));
    const batch = Number(cfg.matching.trigger?.batch ?? 15);
    for (const [lijn, ids] of twijfel) {
      await zetInWachtrij(db, { taak: 'matching', sleutel: `koppelen:${lijn}:${b}`, invoer: { soort: 'koppelen', verhaallijn: lijn, artikelen: ids.slice(0, batch) } });
    }
    const { rows } = await db.query(
      `SELECT l.id, l.versie FROM nz_verhaallijnen l JOIN nz_verhaallijn_versies v ON v.verhaallijn = l.id AND v.versie = l.versie
       WHERE l.status = 'concept' AND v.bron = 'voorlopig'`,
    );
    for (const l of rows) await zetInWachtrij(db, { taak: 'matching', sleutel: `afbakening:${l.id}:v${l.versie}`, invoer: { soort: 'afbakening', verhaallijn: Number(l.id) }, prioriteit: 2 });
  }

  // Breaking: kandidaten met regels; met AI beoordeeld, anders alleen bij zeer brede dekking (5+ uitgevers).
  const bt = cfg.breaking.trigger ?? {};
  const kandidaten = await breakingKandidaten(db, { uren: Number(bt.uren ?? 3), min: Number(bt.min_bronnen ?? 3) });
  const { rows: beoordeeld } = await db.query(`SELECT artikel FROM nz_artikel_analyse WHERE bron ? 'breaking' AND artikel = ANY($1)`, [kandidaten.map((k) => k.artikel)]);
  const open = kandidaten.filter((k) => !beoordeeld.some((b) => Number(b.artikel) === k.artikel));
  if (open.length) {
    if (actief(cfg.breaking)) {
      await zetInWachtrij(db, { taak: 'breaking', sleutel: `kandidaten:${vak(nu, minuten('breaking', 20))}`, invoer: { kandidaten: open } });
    } else {
      for (const k of open.filter((x) => x.bronnen >= 5)) {
        await db.query(
          `INSERT INTO nz_artikel_analyse (artikel, breaking, breaking_reden, bron) VALUES ($1, true, $2, '{"breaking":"regels"}')
           ON CONFLICT (artikel) DO UPDATE SET breaking = true, breaking_reden = EXCLUDED.breaking_reden, bron = nz_artikel_analyse.bron || EXCLUDED.bron`,
          [k.artikel, `Bij ${k.bronnen} uitgevers binnen ${k.uren} uur`],
        );
      }
    }
  }

  const lezers = await actieveLezers(db);
  for (const g of lezers) {
    if (actief(cfg.relevantie)) await zetInWachtrij(db, { taak: 'relevantie', sleutel: `${g}:${vak(nu, minuten('relevantie', 60))}`, invoer: { gebruiker: g }, gebruiker: g, prioriteit: 6 });
    if (actief(cfg.voorkeuren)) await zetInWachtrij(db, { taak: 'voorkeuren', sleutel: `${g}:${vak(nu, minuten('voorkeuren', 1440))}`, invoer: { gebruiker: g }, gebruiker: g, prioriteit: 8 });
    if (actief(cfg.interesses)) await zetInWachtrij(db, { taak: 'interesses', sleutel: `${g}:${vak(nu, minuten('interesses', 1440))}`, invoer: { gebruiker: g }, gebruiker: g, prioriteit: 9 });
  }

  // Dossiers: alleen voor gevolgde verhalen met nieuw gekoppeld bewijs, begrensd per dag.
  if (actief(cfg.dossier)) {
    const maxDag = Number(cfg.dossier.trigger?.max_per_dag ?? 20);
    const { rows: vandaag } = await db.query(`SELECT count(*)::int AS n FROM nz_ai_taken WHERE taak = 'dossier' AND aangemaakt_at > now() - interval '1 day' AND invoer->>'soort' = 'bijwerken'`);
    let ruimte = maxDag - vandaag[0].n;
    const { rows } = await db.query(
      `SELECT l.id, max(f.id) AS laatste FROM nz_verhaallijnen l
       JOIN nz_artikel_koppelingen k ON k.verhaallijn = l.id AND k.status = 'actief'
       JOIN nz_feeditems f ON f.id = k.artikel
       LEFT JOIN nz_dossiers d ON d.sleutel = 'verhaallijn:' || l.id
       WHERE d.laatste_artikel_at IS NULL OR f.gepubliceerd > d.laatste_artikel_at
       GROUP BY l.id`,
    );
    for (const r of rows) {
      if (ruimte-- <= 0) break;
      await zetInWachtrij(db, { taak: 'dossier', sleutel: `bijwerken:verhaallijn:${r.id}:${r.laatste}`, invoer: { soort: 'bijwerken', sleutel: `verhaallijn:${r.id}` }, prioriteit: 4 });
    }
  }
  return log;
}
