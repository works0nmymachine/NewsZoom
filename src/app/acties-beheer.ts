'use server';

// Acties voor beheerders: bronbeleid (goedkeuren, afwijzen, uitstellen, vertrouwen), GDELT, de AI-functies,
// en meldingen. Elke wijziging van gedeelde instellingen controleert server-side de rol.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { meldBeheerders } from '../../scripts/nieuws/poort.mjs';
import { STANDAARD as GDELT_STANDAARD } from '../../scripts/adapters/gdelt.mjs';
import { kanZoeken, prijslijst } from '../../scripts/llm/prijzen.mjs';
import { standaardConfig, TAAK } from '../../scripts/ai/taken.mjs';
import { laadConfig, zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';
import { pool } from '@/lib/db';
import { vereisBeheerder, vereisGebruiker } from '@/lib/sessie';

const BESLUIT = { goedkeuren: 'goedgekeurd', afwijzen: 'afgewezen', uitstellen: 'uitgesteld' } as const;

async function besluit(ids: number[], wat: keyof typeof BESLUIT, door: string) {
  if (!ids.length) return 0;
  const r = await pool().query(
    `UPDATE nz_uitgevers SET status = $2, besluit_bron = 'beheerder', besluit_door = $3, besluit_at = now(),
       uitgesteld_tot = CASE WHEN $2 = 'uitgesteld' THEN now() + interval '7 days' END
     WHERE id = ANY($1)`,
    [ids, BESLUIT[wat], door],
  );
  // Melding bijwerken: het aantal wachtende bronnen is veranderd.
  await pool().query(`UPDATE nz_meldingen SET gelezen_at = now() WHERE groep_sleutel = 'bronnen-wachtend' AND gelezen_at IS NULL`);
  await meldBeheerders(pool());
  return r.rowCount ?? 0;
}

/** Besluit over één of meer uitgevers. Meerdere tegelijk via aangevinkte vakjes en een expliciete knop. */
export async function uitgeversBesluit(form: FormData) {
  const g = await vereisBeheerder();
  const wat = String(form.get('wat')) as keyof typeof BESLUIT;
  if (!(wat in BESLUIT)) throw new Error('Onbekend besluit');
  const ids = form.getAll('id').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  const n = await besluit(ids, wat, g.id);
  revalidatePath('/', 'layout');
  redirect(`/beheer/bronnen?status=${encodeURIComponent(String(form.get('terug') ?? 'wachtend'))}&besluit=${wat}&n=${n}`);
}

/** Vertrouwen −2..2: verandert alleen de bevestigingseis, niet hoe vaak berichten getoond worden. */
export async function vertrouwenZetten(form: FormData) {
  await vereisBeheerder();
  const id = Number(form.get('id'));
  const v = Math.max(-2, Math.min(2, Math.round(Number(form.get('vertrouwen')))));
  await pool().query(`UPDATE nz_uitgevers SET vertrouwen = $2 WHERE id = $1`, [id, v]);
  revalidatePath('/', 'layout');
  redirect(`/beheer/bronnen?status=${encodeURIComponent(String(form.get('terug') ?? 'goedgekeurd'))}#u${id}`);
}

export async function gdeltInstellen(form: FormData) {
  await vereisBeheerder();
  const aan = form.get('aan') === 'on';
  const query = String(form.get('query') ?? GDELT_STANDAARD.query).trim().slice(0, 300) || GDELT_STANDAARD.query;
  const batch = Math.max(10, Math.min(250, Number(form.get('batch')) || GDELT_STANDAARD.batch));
  const maxDag = Math.max(50, Math.min(20000, Number(form.get('max_per_dag')) || GDELT_STANDAARD.max_per_dag));
  await pool().query(
    `INSERT INTO nz_adapter_status (adapter, aan, instellingen) VALUES ('gdelt', $1, $2)
     ON CONFLICT (adapter) DO UPDATE SET aan = EXCLUDED.aan, instellingen = EXCLUDED.instellingen`,
    [aan, { query, batch, max_per_dag: maxDag, venster_minuten: GDELT_STANDAARD.venster_minuten, talen: GDELT_STANDAARD.talen }],
  );
  revalidatePath('/beheer');
  redirect('/beheer?opgeslagen=gdelt#gdelt');
}

// ---------- AI-functies ----------

type Lijst = Record<string, { modellen: Record<string, { webzoeken?: boolean }> }>;

/** Slaat de configuratie van één functie op als nieuwe versie (geschiedenis blijft bewaard). */
export async function taakOpslaan(form: FormData) {
  const g = await vereisBeheerder();
  const taak = String(form.get('taak'));
  const def = TAAK[taak];
  if (!def) throw new Error('Onbekende AI-functie');
  const lijst = prijslijst() as Lijst;
  // Model als 'provider:model' (één keuzelijst), of los.
  const keuze = String(form.get('model') ?? '');
  const [provider, model] = keuze.includes(':') ? [keuze.split(':')[0], keuze.slice(keuze.indexOf(':') + 1)] : [String(form.get('provider')), keuze];
  const fout = (code: string): never => redirect(`/beheer/ai?taak=${taak}&fout=${code}#${taak}`);
  if (!lijst[provider]?.modellen[model]) fout('model');
  if (def.maxZoek > 0 && !kanZoeken(provider, model)) fout('zoeken');
  const modus = String(form.get('modus'));
  if (!['automatisch', 'op-verzoek', 'uit'].includes(modus)) fout('modus');
  const budget = Number(String(form.get('budget_usd') ?? '').replace(',', '.'));
  if (!Number.isFinite(budget) || budget < 0 || budget > 100) fout('budget');
  const maxUitvoer = Math.round(Number(form.get('max_uitvoer')));
  if (!Number.isFinite(maxUitvoer) || maxUitvoer < 200 || maxUitvoer > 32000) fout('uitvoer');
  const trigger: Record<string, number> = {};
  for (const [k, v] of Object.entries(def.standaard.trigger)) {
    const n = Number(form.get(`trigger_${k}`));
    trigger[k] = Number.isFinite(n) && n > 0 ? Math.min(100000, n) : Number(v);
  }
  const instructies = String(form.get('instructies') ?? '').slice(0, 4000);
  const huidig = await laadConfig(pool(), taak);
  const config = { aan: modus !== 'uit', modus, provider, model, instructies, trigger, budget_usd: budget, max_uitvoer: maxUitvoer };
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `INSERT INTO nz_ai_taakconfig (taak, aan, modus, provider, model, instructies, trigger, budget_usd, max_uitvoer, versie, gewijzigd_door)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (taak) DO UPDATE SET aan = EXCLUDED.aan, modus = EXCLUDED.modus, provider = EXCLUDED.provider, model = EXCLUDED.model,
         instructies = EXCLUDED.instructies, trigger = EXCLUDED.trigger, budget_usd = EXCLUDED.budget_usd, max_uitvoer = EXCLUDED.max_uitvoer,
         versie = nz_ai_taakconfig.versie + 1, gewijzigd_door = EXCLUDED.gewijzigd_door, gewijzigd_at = now()
       RETURNING versie`,
      [taak, config.aan, modus, provider, model, instructies, trigger, budget, maxUitvoer, (huidig.versie ?? 0) + 1, g.id],
    );
    await c.query(`INSERT INTO nz_ai_taakversies (taak, versie, config, gewijzigd_door) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [taak, rows[0].versie, config, g.id]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  revalidatePath('/beheer/ai');
  redirect(`/beheer/ai?taak=${taak}&opgeslagen=1#${taak}`);
}

/** Zet een eerdere versie terug (als nieuwe versie) of herstelt de standaard. */
export async function taakHerstellen(form: FormData) {
  await vereisBeheerder();
  const taak = String(form.get('taak'));
  if (!TAAK[taak]) throw new Error('Onbekende AI-functie');
  const versie = form.get('versie');
  let bron: Record<string, unknown>;
  if (versie) {
    const r = await pool().query(`SELECT config FROM nz_ai_taakversies WHERE taak = $1 AND versie = $2`, [taak, Number(versie)]);
    if (!r.rows[0]) throw new Error('Versie bestaat niet');
    bron = r.rows[0].config;
  } else {
    const huidig = await laadConfig(pool(), taak);
    bron = standaardConfig(taak, huidig.provider);
  }
  const f = new FormData();
  f.set('taak', taak);
  f.set('model', `${bron.provider}:${bron.model}`);
  for (const k of ['modus', 'instructies']) f.set(k, String(bron[k] ?? ''));
  f.set('budget_usd', String(bron.budget_usd));
  f.set('max_uitvoer', String(bron.max_uitvoer));
  for (const [k, v] of Object.entries((bron.trigger ?? {}) as Record<string, number>)) f.set(`trigger_${k}`, String(v));
  return taakOpslaan(f);
}

/** Test met voorbeeldinvoer: zet een testtaak in de wachtrij (kost budget, telt mee in de teller). */
export async function taakTesten(form: FormData) {
  const g = await vereisBeheerder();
  const taak = String(form.get('taak'));
  if (!TAAK[taak]) throw new Error('Onbekende AI-functie');
  const invoer: Record<string, unknown> = { test: true };
  if (taak === 'relevantie' || taak === 'voorkeuren' || taak === 'interesses') invoer.gebruiker = g.id;
  if (taak === 'scan') invoer.sectie = { titel: 'Nederland', soort: 'nederland' };
  if (taak === 'samenvatting') {
    const r = await pool().query(`SELECT f.id FROM nz_feeditems f JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd' ORDER BY f.gepubliceerd DESC LIMIT 1`);
    invoer.artikel = r.rows[0] ? `feed-${r.rows[0].id}` : null;
  }
  const r = await zetInWachtrij(pool(), { taak, sleutel: `test:${Date.now()}`, invoer, gebruiker: g.id, prioriteit: 1, test: true });
  revalidatePath('/beheer/ai');
  redirect(`/beheer/ai?taak=${taak}&test=${r.id}#${taak}`);
}

/** Taak opnieuw proberen (na een fout of pauze). */
export async function taakOpnieuw(form: FormData) {
  await vereisBeheerder();
  await pool().query(`UPDATE nz_ai_taken SET status = 'wachtend', pogingen = 0, fout = NULL, volgende_poging_at = now() WHERE id = $1 AND status IN ('mislukt', 'gepauzeerd')`,
    [Number(form.get('id'))]);
  revalidatePath('/beheer');
  redirect('/beheer#fouten');
}

// ---------- Meldingen ----------

export async function meldingenGelezen(form: FormData) {
  const g = await vereisGebruiker();
  const id = form.get('id');
  if (id) await pool().query(`UPDATE nz_meldingen SET gelezen_at = now() WHERE id = $1 AND gebruiker = $2`, [Number(id), g.id]);
  else await pool().query(`UPDATE nz_meldingen SET gelezen_at = now() WHERE gebruiker = $1 AND gelezen_at IS NULL`, [g.id]);
  revalidatePath('/', 'layout');
  const naar = String(form.get('naar') ?? '');
  redirect(/^\/(?![/\\])[^\s]*$/.test(naar) ? naar : '/meldingen');
}
