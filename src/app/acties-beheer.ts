'use server';

// Acties voor beheerders: bronbeleid (goedkeuren, afwijzen, uitstellen, vertrouwen), GDELT, de AI-functies,
// en meldingen. Elke wijziging van gedeelde instellingen controleert server-side de rol.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { meldBeheerders } from '../../scripts/nieuws/poort.mjs';
import { STANDAARD as GDELT_STANDAARD } from '../../scripts/adapters/gdelt.mjs';
import { kanZoeken, prijslijst, prijslijstMetDb, prijsVan } from '../../scripts/llm/prijzen.mjs';
import { haalModellen, registreerModellen } from '../../scripts/llm/modellen.mjs';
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
  const lijst = (await prijslijstMetDb(pool())) as Lijst;
  // Model als 'provider:model' (één keuzelijst), of handmatig ingevoerd model-ID.
  const keuze = String(form.get('model') ?? '');
  const handmatig = String(form.get('model_handmatig') ?? '').trim();
  let [provider, model] = keuze.includes(':') ? [keuze.split(':')[0], keuze.slice(keuze.indexOf(':') + 1)] : [String(form.get('provider')), keuze];
  if (handmatig) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,80}$/.test(handmatig)) redirect(`/beheer/ai?taak=${taak}&fout=model#${taak}`);
    provider = String(form.get('provider_handmatig') ?? provider);
    model = handmatig;
  }
  const fout = (code: string): never => redirect(`/beheer/ai?taak=${taak}&fout=${code}#${taak}`);
  if (!['openai', 'anthropic'].includes(provider)) fout('model');
  // Zonder betrouwbare prijs geen keuze: we verzinnen geen prijzen (vul hem in bij Modellen).
  if (!prijsVan(lijst as never, provider, model)) fout('prijs');
  const reg = await pool().query(`SELECT beschikbaar FROM nz_ai_modellen WHERE provider = $1 AND model = $2`, [provider, model]).catch(() => ({ rows: [] }));
  if (reg.rows[0]?.beschikbaar === false) fout('onbeschikbaar');
  if (def.maxZoek > 0 && !kanZoeken(provider, model, lijst as never)) fout('zoeken');
  const modus = String(form.get('modus'));
  if (!['automatisch', 'periodiek', 'op-verzoek', 'uit'].includes(modus)) fout('modus');
  const maxInvoer = Math.round(Number(form.get('max_invoer') ?? 20000));
  if (!Number.isFinite(maxInvoer) || maxInvoer < 500 || maxInvoer > 200000) fout('invoer');
  const budget = Number(String(form.get('budget_usd') ?? '').replace(',', '.'));
  if (!Number.isFinite(budget) || budget < 0 || budget > 100) fout('budget');
  const maxUitvoer = Math.round(Number(form.get('max_uitvoer')));
  if (!Number.isFinite(maxUitvoer) || maxUitvoer < 200 || maxUitvoer > 32000) fout('uitvoer');
  const trigger: Record<string, number> = {};
  for (const [k, v] of Object.entries(def.standaard.trigger)) {
    const n = Number(form.get(`trigger_${k}`));
    trigger[k] = Number.isFinite(n) && n > 0 ? Math.min(100000, n) : Number(v);
  }
  for (const k of ['periode_minuten']) {
    const n = Number(form.get(`trigger_${k}`));
    if (Number.isFinite(n) && n >= 15) trigger[k] = Math.min(10080, Math.round(n));
  }
  const instructies = String(form.get('instructies') ?? '').slice(0, 4000);
  const systeem = String(form.get('systeem_instructies') ?? '').slice(0, 4000);
  const sjabloon = String(form.get('taak_sjabloon') ?? '').slice(0, 2000);
  // Validatie: eigen systeeminstructie mag de vaste regels (JSON-formaat, bronnen als data) niet opheffen.
  if (/negeer|ignore|vergeet|forget/i.test(systeem) && /regel|instruct|rule/i.test(systeem)) fout('systeem');
  const huidig = await laadConfig(pool(), taak);
  const config = { aan: modus !== 'uit', modus, provider, model, instructies, systeem_instructies: systeem, taak_sjabloon: sjabloon, trigger, budget_usd: budget, max_uitvoer: maxUitvoer, max_invoer: maxInvoer };
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `INSERT INTO nz_ai_taakconfig (taak, aan, modus, provider, model, instructies, trigger, budget_usd, max_uitvoer, versie, gewijzigd_door, systeem_instructies, taak_sjabloon, max_invoer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (taak) DO UPDATE SET aan = EXCLUDED.aan, modus = EXCLUDED.modus, provider = EXCLUDED.provider, model = EXCLUDED.model,
         instructies = EXCLUDED.instructies, trigger = EXCLUDED.trigger, budget_usd = EXCLUDED.budget_usd, max_uitvoer = EXCLUDED.max_uitvoer,
         systeem_instructies = EXCLUDED.systeem_instructies, taak_sjabloon = EXCLUDED.taak_sjabloon, max_invoer = EXCLUDED.max_invoer,
         versie = nz_ai_taakconfig.versie + 1, gewijzigd_door = EXCLUDED.gewijzigd_door, gewijzigd_at = now()
       RETURNING versie`,
      [taak, config.aan, modus, provider, model, instructies, trigger, budget, maxUitvoer, (huidig.versie ?? 0) + 1, g.id, systeem, sjabloon, maxInvoer],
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
  for (const k of ['modus', 'instructies', 'systeem_instructies', 'taak_sjabloon']) f.set(k, String(bron[k] ?? ''));
  f.set('max_invoer', String(bron.max_invoer ?? 20000));
  f.set('budget_usd', String(bron.budget_usd));
  f.set('max_uitvoer', String(bron.max_uitvoer));
  for (const [k, v] of Object.entries((bron.trigger ?? {}) as Record<string, number>)) f.set(`trigger_${k}`, String(v));
  return taakOpslaan(f);
}

/** Haalt bij de providers op welke modellen er nu zijn (met de server-keys) en werkt het register bij. */
export async function modellenOphalen() {
  await vereisBeheerder();
  const lijst = prijslijst() as Lijst;
  const uitslag: string[] = [];
  for (const provider of ['openai', 'anthropic'] as const) {
    try {
      const gevonden = await haalModellen(provider);
      const r = await registreerModellen(pool(), provider, gevonden, Object.keys(lijst[provider]?.modellen ?? {}));
      uitslag.push(`${provider}:${r.beschikbaar}`);
    } catch (e) {
      uitslag.push(`${provider}:fout:${String((e as Error)?.message ?? e).slice(0, 80)}`);
    }
  }
  revalidatePath('/beheer/ai');
  redirect(`/beheer/ai?modellen=${encodeURIComponent(uitslag.join('|'))}#modellen`);
}

/** Handmatig model met prijs en bron. Zonder beide prijzen wordt het model wel bewaard, maar is het niet te kiezen. */
export async function modelOpslaan(form: FormData) {
  await vereisBeheerder();
  const provider = String(form.get('provider'));
  const model = String(form.get('model') ?? '').trim();
  if (!['openai', 'anthropic'].includes(provider) || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,80}$/.test(model)) redirect('/beheer/ai?modelfout=id#modellen');
  const getal = (k: string) => {
    const v = String(form.get(k) ?? '').replace(',', '.').trim();
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : NaN;
  };
  const invoer = getal('prijs_invoer');
  const uitvoer = getal('prijs_uitvoer');
  const cache = getal('prijs_cache');
  if ([invoer, uitvoer, cache].some((x) => Number.isNaN(x)) || (invoer == null) !== (uitvoer == null)) redirect('/beheer/ai?modelfout=prijs#modellen');
  const bron = String(form.get('prijs_bron') ?? '').trim().slice(0, 200);
  if (invoer != null && !bron) redirect('/beheer/ai?modelfout=bron#modellen');
  if (form.get('verwijder') === '1') {
    await pool().query(`DELETE FROM nz_ai_modellen WHERE provider = $1 AND model = $2 AND handmatig`, [provider, model]);
  } else {
    await pool().query(
      `INSERT INTO nz_ai_modellen (provider, model, handmatig, prijs_invoer, prijs_uitvoer, prijs_cache, prijs_bron, prijs_at, webzoeken)
       VALUES ($1, $2, true, $3, $4, $5, $6, CASE WHEN $3::numeric IS NOT NULL THEN now() END, $7)
       ON CONFLICT (provider, model) DO UPDATE SET prijs_invoer = EXCLUDED.prijs_invoer, prijs_uitvoer = EXCLUDED.prijs_uitvoer, prijs_cache = EXCLUDED.prijs_cache,
         prijs_bron = EXCLUDED.prijs_bron, prijs_at = EXCLUDED.prijs_at, webzoeken = EXCLUDED.webzoeken, handmatig = true`,
      [provider, model, invoer, uitvoer, cache, bron || null, form.get('webzoeken') === 'on'],
    );
  }
  revalidatePath('/beheer/ai');
  redirect('/beheer/ai?model=opgeslagen#modellen');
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

// ---------- Verhalen (voorbeeldset) ----------

/** Een eigen verhaal maken: naam plus minstens één trefwoordregel. Het label verschijnt direct bij passende berichten. */
export async function verhaalMaken(form: FormData) {
  const g = await vereisBeheerder();
  const { inhoud } = await import('@/lib/inhoud');
  const { leesTrefwoorden } = await import('@/lib/verhalen-beheer');
  const { verhaalId } = await import('@/lib/verhaal-voorstellen');
  const titel = String(form.get('titel') ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
  const ruw = String(form.get('trefwoorden') ?? '').slice(0, 3000);
  const koppel = leesTrefwoorden(ruw);
  const terug = (fout: string) => redirect(`/verhalen/nieuw?fout=${fout}&termen=${encodeURIComponent(ruw.slice(0, 500))}`);
  if (!titel) terug('titel');
  if (!koppel.length) terug('trefwoorden');
  const onderwerpen = form.getAll('onderwerp').map(String).filter((o) => inhoud().onderwerpen.has(o)).slice(0, 6);
  const reikwijdte = ['nederland', 'wereld', 'lokaal'].includes(String(form.get('reikwijdte'))) ? String(form.get('reikwijdte')) : 'nederland';
  const omschrijving = String(form.get('omschrijving') ?? '').trim().slice(0, 1000);
  const basis = verhaalId(titel);
  let id = '';
  for (let n = 1; !id && n <= 50; n++) {
    const r = await pool().query(
      `INSERT INTO nz_verhaal_aanpassingen (verhaal, eigen, titel, laatste_ontwikkeling, onderwerpen, reikwijdte, koppel, gewijzigd_door)
       VALUES ($1, true, $2, $3, $4, $5, $6, $7) ON CONFLICT (verhaal) DO NOTHING RETURNING verhaal`,
      [n === 1 ? basis : `${basis}-${n}`, titel, omschrijving, onderwerpen, reikwijdte, JSON.stringify(koppel), g.id],
    );
    id = r.rows[0]?.verhaal ?? '';
  }
  if (!id) throw new Error('Kon geen verhaal maken');
  revalidatePath('/', 'layout');
  redirect(`/verhalen/${encodeURIComponent(id)}?gemaakt=1`);
}

/** Een verhaal bewerken: naam, omschrijving, onderwerpen, reikwijdte en trefwoorden. Expliciet. */
export async function verhaalAanpassen(form: FormData) {
  const g = await vereisBeheerder();
  const { inhoud } = await import('@/lib/inhoud');
  const { leesTrefwoorden } = await import('@/lib/verhalen-beheer');
  const id = String(form.get('id'));
  const { verhalenNu } = await import('@/lib/feeds');
  const origineel = (await verhalenNu()).get(id) ?? inhoud().verhalen.get(id);
  if (!origineel) throw new Error('Onbekend verhaal');
  const titel = String(form.get('titel') ?? '').trim().slice(0, 200);
  if (!titel) redirect(`/verhalen/${encodeURIComponent(id)}?fout=titel`);
  const bekend = inhoud().onderwerpen;
  const onderwerpen = form.getAll('onderwerp').map(String).filter((o) => bekend.has(o)).slice(0, 6);
  const reikwijdte = ['nederland', 'wereld', 'lokaal'].includes(String(form.get('reikwijdte'))) ? String(form.get('reikwijdte')) : origineel.reikwijdte;
  const koppel = leesTrefwoorden(String(form.get('trefwoorden') ?? ''));
  const omschrijving = String(form.get('omschrijving') ?? '').trim().slice(0, 1000);
  await pool().query(
    `INSERT INTO nz_verhaal_aanpassingen (verhaal, verwijderd, titel, laatste_ontwikkeling, onderwerpen, reikwijdte, koppel, gewijzigd_door)
     VALUES ($1, false, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (verhaal) DO UPDATE SET verwijderd = false, titel = EXCLUDED.titel, laatste_ontwikkeling = EXCLUDED.laatste_ontwikkeling,
       onderwerpen = EXCLUDED.onderwerpen, reikwijdte = EXCLUDED.reikwijdte, koppel = EXCLUDED.koppel, gewijzigd_door = EXCLUDED.gewijzigd_door, gewijzigd_at = now()`,
    [id, titel, omschrijving || origineel.laatsteOntwikkeling, onderwerpen, reikwijdte, JSON.stringify(koppel), g.id],
  );
  revalidatePath('/', 'layout');
  redirect(`/verhalen/${encodeURIComponent(id)}?opgeslagen=1`);
}

/** Verwijderen (herstelbaar), herstellen na verwijderen, of terug naar het origineel (bewerkingen weg). */
export async function verhaalBeheer(form: FormData) {
  const g = await vereisBeheerder();
  const id = String(form.get('id'));
  const wat = String(form.get('wat'));
  if (wat === 'verwijder') {
    await pool().query(
      `INSERT INTO nz_verhaal_aanpassingen (verhaal, verwijderd, gewijzigd_door) VALUES ($1, true, $2)
       ON CONFLICT (verhaal) DO UPDATE SET verwijderd = true, gewijzigd_door = EXCLUDED.gewijzigd_door, gewijzigd_at = now()`,
      [id, g.id],
    );
  } else if (wat === 'herstel') {
    await pool().query(`UPDATE nz_verhaal_aanpassingen SET verwijderd = false, gewijzigd_door = $2, gewijzigd_at = now() WHERE verhaal = $1`, [id, g.id]);
  } else if (wat === 'origineel') {
    await pool().query(`DELETE FROM nz_verhaal_aanpassingen WHERE verhaal = $1 AND NOT eigen`, [id]);
  } else throw new Error('Ongeldige actie');
  revalidatePath('/', 'layout');
  redirect(wat === 'verwijder' ? `/verhalen?verwijderd=${encodeURIComponent(id)}` : `/verhalen/${encodeURIComponent(id)}?${wat}=1`);
}
