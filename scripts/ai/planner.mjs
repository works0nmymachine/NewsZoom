// Plant automatisch werk: regels draaien altijd (koppelen, breaking-kandidaten); AI-taken alleen voor functies
// die aan staan in de modus 'automatisch' (bij nieuw werk, per kort tijdvak) of 'periodiek' (vast ritme,
// trigger.periode_minuten). Idempotent per tijdvak. Er is geen geplande web-scan. Daarnaast meldingen voor
// budgetwaarschuwingen en (opt-in) breaking news.
import { artikelTekst, pastInteresse } from '../nieuws/interesses.mjs';
import { bundel } from '../../src/lib/rangorde.ts';
import { besteedDezeMaand, budgetUsd } from '../llm/budget.mjs';
import { maandVan } from '../llm/prijzen.mjs';
import { feedbackScore, KOPPEL_DREMPEL, scoreAfbakening, TWIJFEL_DREMPEL } from '../nieuws/verhaallijnen.mjs';
import { ARTIKEL_SQL } from './functies.mjs';
import { laadConfig, zetInWachtrij } from './wachtrij.mjs';

const vak = (nu, minuten) => Math.floor(nu.getTime() / (minuten * 60_000));
const actief = (c) => c.aan && (c.modus === 'automatisch' || c.modus === 'periodiek');
const periodiek = (c) => c.modus === 'periodiek';

/** Eén melding per sleutel, ook als de vorige al gelezen is (budget, breaking): geen herhaling. */
async function meldEenmalig(db, gebruikers, { soort, titel, tekst = '', link = null, sleutel }) {
  for (const g of gebruikers) {
    await db.query(
      `INSERT INTO nz_meldingen (gebruiker, soort, titel, tekst, link, groep_sleutel)
       SELECT $1, $2, $3, $4, $5, $6 WHERE NOT EXISTS (SELECT 1 FROM nz_meldingen WHERE gebruiker = $1 AND groep_sleutel = $6)`,
      [g, soort, String(titel).slice(0, 200), String(tekst).slice(0, 1000), link, sleutel],
    );
  }
}

/** Budgetwaarschuwingen voor beheerders: 80% en 100% van het maandbudget, en per functie bij het bereiken van de limiet. */
export async function budgetMeldingen(db, nu = new Date(), env = process.env) {
  const maand = maandVan(nu);
  const beheerders = (await db.query(`SELECT id FROM nz_gebruikers WHERE rol = 'beheerder'`)).rows.map((r) => r.id);
  if (!beheerders.length) return [];
  const gemeld = [];
  const budget = await budgetUsd(db, env);
  const besteed = await besteedDezeMaand(db, maand);
  for (const drempel of [100, 80]) {
    if (budget > 0 && besteed >= (budget * drempel) / 100) {
      await meldEenmalig(db, beheerders, {
        soort: 'budget', sleutel: `budget:${maand}:${drempel}`, link: '/beheer/ai',
        titel: drempel === 100 ? 'AI-budget op' : `AI-budget ${drempel}% gebruikt`,
        tekst: `$${besteed.toFixed(2)} van $${budget.toFixed(2)} deze maand. ${drempel === 100 ? 'AI-taken wachten tot volgende maand of een hoger budget.' : 'Niet-essentiële taken worden uitgesteld.'}`,
      });
      gemeld.push(`budget-${drempel}`);
      break;
    }
  }
  const { rows } = await db.query(
    `SELECT c.taak, c.budget_usd::float8 AS budget, coalesce(sum(coalesce(g.kosten_usd, g.geschat_usd)), 0)::float8 AS besteed
     FROM nz_ai_taakconfig c LEFT JOIN nz_llm_gebruik g ON g.taak = c.taak AND g.maand = $1 AND (g.status <> 'mislukt' OR g.kosten_usd IS NOT NULL)
     WHERE c.budget_usd > 0 GROUP BY c.taak, c.budget_usd`,
    [maand],
  ).catch(() => ({ rows: [] }));
  for (const r of rows) {
    if (r.besteed >= r.budget) {
      await meldEenmalig(db, beheerders, { soort: 'budget', sleutel: `budget:${maand}:taak:${r.taak}`, link: `/beheer/ai#${r.taak}`, titel: `Limiet bereikt voor ${r.taak}`, tekst: `$${r.besteed.toFixed(2)} van $${r.budget.toFixed(2)}. Deze functie wacht tot volgende maand.` });
      gemeld.push(`taak-${r.taak}`);
    }
  }
  return gemeld;
}

/** Breaking news als melding, alleen voor wie dat aanzette, alleen bevestigd breaking (meerdere uitgevers), max 3 per dag. */
export async function breakingMeldingen(db) {
  const { rows: artikelen } = await db.query(
    `SELECT a.artikel, f.titel FROM nz_artikel_analyse a JOIN nz_feeditems f ON f.id = a.artikel
     JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
     WHERE a.breaking AND f.gepubliceerd > now() - interval '6 hours' ORDER BY f.gepubliceerd DESC LIMIT 5`,
  );
  if (!artikelen.length) return 0;
  const { rows: lezers } = await db.query(
    `SELECT i.gebruiker, (SELECT count(*)::int FROM nz_meldingen m WHERE m.gebruiker = i.gebruiker AND m.soort = 'breaking' AND m.aangemaakt_at > now() - interval '1 day') AS vandaag
     FROM nz_instellingen i WHERE i.meldingen_breaking`,
  );
  let n = 0;
  for (const l of lezers) {
    let ruimte = 3 - l.vandaag;
    for (const a of artikelen) {
      if (ruimte-- <= 0) break;
      await meldEenmalig(db, [l.gebruiker], { soort: 'breaking', sleutel: `breaking:${a.artikel}`, titel: a.titel, tekst: 'Breaking: door meerdere onafhankelijke uitgevers gemeld.', link: `/a/${a.artikel}` });
      n++;
    }
  }
  return n;
}

/** Actieve lezers: bezoek in de afgelopen drie dagen. */
async function actieveLezers(db) {
  return (await db.query(`SELECT gebruiker FROM nz_bezoeken WHERE laatste_at > now() - interval '3 days'`)).rows.map((r) => r.gebruiker);
}

/** Regels: koppel nieuwe artikelen aan verhaallijnen; geeft twijfelgevallen per verhaallijn terug. */
export async function koppelMetRegels(db) {
  // Eigen interesses: hun eigen regel (zoektermen en uitsluitingen) bepaalt het, zonder model en zonder twijfelgevallen.
  const { rows: interesses } = await db.query(`SELECT verhaallijn, naam, zoektermen, uitsluitingen FROM nz_interesses WHERE verhaallijn IS NOT NULL AND NOT gedempt`).catch(() => ({ rows: [] }));
  const vanInteresse = new Set(interesses.map((i) => Number(i.verhaallijn)));
  const { rows: lijnen } = await db.query(
    `SELECT l.id, v.afbakening FROM nz_verhaallijnen l
     JOIN nz_verhaallijn_versies v ON v.verhaallijn = l.id AND v.versie = l.versie`,
  );
  if (!lijnen.length) return { gekoppeld: 0, twijfel: new Map() };
  const { rows: artikelen } = await db.query(`${ARTIKEL_SQL} AND f.gepubliceerd > now() - interval '72 hours'`);
  let gekoppeld = 0;
  for (const i of interesses) {
    for (const a of artikelen) {
      if (!pastInteresse(artikelTekst(a), i)) continue;
      const r = await db.query(`INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid) VALUES ($1, $2, 'regel', 1) ON CONFLICT DO NOTHING`, [i.verhaallijn, a.id]);
      gekoppeld += r.rowCount ?? 0;
    }
  }
  const twijfel = new Map();
  for (const l of lijnen) {
    if (vanInteresse.has(Number(l.id))) continue;
    const { rows: koppelingen } = await db.query(
      `SELECT k.artikel, k.status, k.bron, k.gewicht, f.titel FROM nz_artikel_koppelingen k JOIN nz_feeditems f ON f.id = k.artikel WHERE k.verhaallijn = $1`, [l.id]);
    const bekend = new Set(koppelingen.map((r) => Number(r.artikel)));
    // Feedback van de lezer stuurt de regels bij (alleen voor dit verhaal).
    const feedback = {
      bevestigd: koppelingen.filter((k) => k.status === 'actief' && (k.bron === 'gebruiker' || Number(k.gewicht) > 0)).map((k) => k.titel).slice(-30),
      afgewezen: koppelingen.filter((k) => k.status === 'afgewezen' || Number(k.gewicht) < 0).map((k) => k.titel).slice(-30),
    };
    for (const a of artikelen) {
      if (bekend.has(Number(a.id))) continue;
      const basis = scoreAfbakening(a, l.afbakening);
      const s = basis > 0 || feedback.bevestigd.length ? basis + feedbackScore(a, feedback) : basis;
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
  // Automatisch: kort tijdvak (interval_minuten). Periodiek: vast ritme (periode_minuten, standaard 6 uur).
  const minuten = (t, std) => Math.max(5, Number(periodiek(cfg[t]) ? (cfg[t].trigger?.periode_minuten ?? 360) : (cfg[t].trigger?.interval_minuten ?? std)));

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
      const stap = periodiek(cfg.dossier) ? `t${vak(nu, minuten('dossier', 360))}` : r.laatste;
      await zetInWachtrij(db, { taak: 'dossier', sleutel: `bijwerken:verhaallijn:${r.id}:${stap}`, invoer: { soort: 'bijwerken', sleutel: `verhaallijn:${r.id}` }, prioriteit: 4 });
    }
  }

  try {
    log.push(...await budgetMeldingen(db, nu));
    const b = await breakingMeldingen(db);
    if (b) log.push(`breaking-meldingen ${b}`);
  } catch (e) {
    log.push(`meldingen mislukt: ${e?.message ?? e}`);
  }
  return log;
}
