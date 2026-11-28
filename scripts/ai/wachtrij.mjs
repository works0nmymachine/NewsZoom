// Duurzame, idempotente AI-taken: aanmaken, oppakken, afronden, opnieuw proberen met backoff, en het budget
// per functie en voor de hele app bewaken. Gebruikt door de app (aanmaken) en de worker (uitvoeren).
import { BudgetOp, besteedDezeMaand, budgetUsd, instelling } from '../llm/budget.mjs';
import { maandVan } from '../llm/prijzen.mjs';
import { standaardConfig, TAAK } from './taken.mjs';

/** Boven dit deel van het maandbudget pauzeert automatisch achtergrondwerk; expliciete verzoeken gaan door. */
export const PAUZE_DREMPEL = 0.8;

/** Configuratie van een functie: opgeslagen rij of de standaard (met de app-brede provider als die is gekozen). */
/** @param {any} db @param {string} taak @returns {Promise<any>} */
export async function laadConfig(db, taak) {
  const provider = await instelling(db, 'llm_provider', null);
  const { rows } = await db.query(`SELECT * FROM nz_ai_taakconfig WHERE taak = $1`, [taak]);
  const config = rows[0] ? { ...rows[0], budget_usd: Number(rows[0].budget_usd) } : standaardConfig(taak, provider === 'anthropic' ? 'anthropic' : 'openai');
  // 'Alle AI uit' in de app-instellingen gaat voor elke functie voor.
  return provider === 'uit' ? { ...config, aan: false, uitGlobaal: true } : config;
}

/**
 * Zet een taak in de wachtrij. Idempotent op (taak, sleutel): een wachtende of lopende taak blijft zoals hij is;
 * een afgeronde taak wordt alleen opnieuw gestart als opnieuw = true. Geeft { id, nieuw, status }.
 */
/** @param {any} db @param {{ taak: string, sleutel: string, invoer?: object, prioriteit?: number, gebruiker?: string | null, opnieuw?: boolean, test?: boolean }} opties */
export async function zetInWachtrij(db, { taak, sleutel, invoer = {}, prioriteit, gebruiker = null, opnieuw = false, test = false }) {
  if (!TAAK[taak]) throw new Error(`Onbekende AI-functie ${taak}`);
  const prio = prioriteit ?? (TAAK[taak].essentieel ? 1 : 5);
  const { rows } = await db.query(
    `INSERT INTO nz_ai_taken (taak, sleutel, invoer, prioriteit, gebruiker, test) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (taak, sleutel) DO UPDATE SET
       status = 'wachtend', invoer = EXCLUDED.invoer, prioriteit = EXCLUDED.prioriteit, pogingen = 0, fout = NULL, uitvoer = NULL,
       volgende_poging_at = now(), gestart_at = NULL, klaar_at = NULL, aangemaakt_at = now(),
       gebruiker = COALESCE(EXCLUDED.gebruiker, nz_ai_taken.gebruiker)
     WHERE $7 AND nz_ai_taken.status IN ('klaar', 'mislukt', 'geannuleerd', 'gepauzeerd')
     RETURNING id, status, (xmax = 0) AS nieuw`,
    [taak, sleutel.slice(0, 300), invoer, prio, gebruiker, test, opnieuw],
  );
  if (rows[0]) return { id: Number(rows[0].id), nieuw: rows[0].nieuw, status: rows[0].status };
  const bestaand = await db.query(`SELECT id, status FROM nz_ai_taken WHERE taak = $1 AND sleutel = $2`, [taak, sleutel.slice(0, 300)]);
  return { id: Number(bestaand.rows[0].id), nieuw: false, status: bestaand.rows[0].status };
}

/** Pakt de volgende taak (hoogste prioriteit, oudste eerst) en zet hem op bezig. Vastgelopen taken gaan terug. */
export async function pakVolgende(db) {
  await db.query(`UPDATE nz_ai_taken SET status = 'wachtend', gestart_at = NULL
                   WHERE status = 'bezig' AND gestart_at < now() - interval '20 minutes'`);
  const { rows } = await db.query(
    `UPDATE nz_ai_taken SET status = 'bezig', gestart_at = now(), pogingen = pogingen + 1
     WHERE id = (SELECT id FROM nz_ai_taken WHERE status = 'wachtend' AND volgende_poging_at <= now()
                 ORDER BY prioriteit, aangemaakt_at LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING *`,
  );
  return rows[0] ? { ...rows[0], id: Number(rows[0].id) } : null;
}

export async function rondAf(db, id, { uitvoer, provider = null, model = null, kosten_usd = null, prompt_versie = null }) {
  await db.query(
    `UPDATE nz_ai_taken SET status = 'klaar', uitvoer = $2, provider = $3, model = $4, kosten_usd = $5, prompt_versie = $6, klaar_at = now(), fout = NULL
     WHERE id = $1`,
    [id, uitvoer ?? {}, provider, model, kosten_usd, prompt_versie],
  );
}

/** Backoff: 1, 4, 16 minuten. Budget op of uitgeschakeld: niet opnieuw proberen. */
export const wachttijdMinuten = (poging) => 4 ** Math.max(0, poging - 1);

export async function mislukt(db, taak, fout, { opnieuw = true, status = null } = {}) {
  const bericht = String(fout?.message ?? fout).slice(0, 500);
  if (status) {
    await db.query(`UPDATE nz_ai_taken SET status = $2, fout = $3, klaar_at = now() WHERE id = $1`, [taak.id, status, bericht]);
    return;
  }
  const nogEens = opnieuw && taak.pogingen < taak.max_pogingen;
  await db.query(
    `UPDATE nz_ai_taken SET status = $2, fout = $3, volgende_poging_at = now() + make_interval(mins => $4), klaar_at = CASE WHEN $2 = 'mislukt' THEN now() END
     WHERE id = $1`,
    [taak.id, nogEens ? 'wachtend' : 'mislukt', bericht, wachttijdMinuten(taak.pogingen)],
  );
}

export async function besteedPerTaak(db, taak, maand = maandVan()) {
  const { rows } = await db.query(
    `SELECT coalesce(sum(coalesce(kosten_usd, geschat_usd)), 0)::float8 AS usd FROM nz_llm_gebruik
     WHERE maand = $1 AND taak = $2 AND (status <> 'mislukt' OR kosten_usd IS NOT NULL)`,
    [maand, taak],
  );
  return rows[0].usd;
}

/**
 * Reserveert budget voor één aanroep: controleert het functiebudget en het app-budget onder één lock.
 * Niet-essentieel werk pauzeert boven PAUZE_DREMPEL van het app-budget. Gooit BudgetOp bij overschrijding.
 */
export async function reserveerVoorTaak(db, { taak, taakId, provider, model, geschat, budgetTaak, essentieel, promptVersie = null }) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('nz_llm_budget'))`);
    const maand = maandVan();
    const budget = await budgetUsd(c);
    const besteed = await besteedDezeMaand(c, maand);
    const perTaak = await besteedPerTaak(c, taak, maand);
    let reden = null;
    if (besteed + geschat > budget) reden = `Maandbudget bereikt: $${besteed.toFixed(2)} van $${budget.toFixed(2)}.`;
    else if (perTaak + geschat > budgetTaak) reden = `Budget voor ${TAAK[taak]?.naam ?? taak} bereikt: $${perTaak.toFixed(2)} van $${Number(budgetTaak).toFixed(2)}.`;
    else if (!essentieel && besteed + geschat > budget * PAUZE_DREMPEL) reden = `Achtergrondwerk gepauzeerd: ${Math.round((besteed / budget) * 100)}% van het maandbudget is gebruikt.`;
    if (reden) {
      await c.query('ROLLBACK');
      throw new BudgetOp(reden);
    }
    const { rows } = await c.query(
      `INSERT INTO nz_llm_gebruik (maand, doel, taak, taak_id, provider, model, geschat_usd, prompt_versie)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [maand, `${taak}:${taakId ?? '-'}`, taak, taakId, provider, model, geschat, promptVersie],
    );
    await c.query('COMMIT');
    return rows[0].id;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
