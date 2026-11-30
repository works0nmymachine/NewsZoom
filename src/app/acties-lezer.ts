'use server';

// Acties van de lezer. Bewuste handelingen (volgen, feedback, knopgebruik) worden direct opgeslagen;
// handmatige configuratie (afbakening, secties) alleen via een expliciete Opslaan-knop.
import { refresh, revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';
import { bewaarInstructie, valideerInstructie } from '../../scripts/ai/instructies.mjs';
import { pool } from '@/lib/db';
import { inhoudMetFeeds, itemOpId } from '@/lib/feeds';
import { sectiesVan } from '@/lib/secties';
import { vereisGebruiker } from '@/lib/sessie';
import { maakVerhaallijn } from '@/lib/verhaallijnen';

const SOORTEN = ['leuk', 'niet_interessant', 'verbergen'] as const;
const SCOPES = ['artikel', 'verhaal', 'onderwerp', 'uitgever'] as const;
type SignaalSoort = (typeof SOORTEN)[number];
type SignaalScope = (typeof SCOPES)[number];

const veiligPad = (t: unknown, standaard = '/') => {
  const s = String(t ?? '');
  return /^\/(?![/\\])[^\s]*$/.test(s) && s.length <= 500 ? s : standaard;
};

/** Gebruik van een actie vanuit een formulier (veld `scherm`) meetellen voor snelkoppelingen. */
async function telGebruik(form: FormData, actie: string) {
  const scherm = String(form.get('scherm') ?? '');
  if (scherm) await actieGebruikt(scherm, actie);
}

// ---------- Fase 4: signalen ----------

/** Expliciet signaal (leuk, niet interessant, verbergen) met id voor Ongedaan maken. */
export async function signaalGeven(soort: SignaalSoort, scope: SignaalScope, doel: string): Promise<{ id: number }> {
  const g = await vereisGebruiker();
  if (!SOORTEN.includes(soort) || !SCOPES.includes(scope)) throw new Error('Ongeldig signaal');
  const { rows } = await pool().query(
    `INSERT INTO nz_signalen (gebruiker, soort, scope, doel) VALUES ($1, $2, $3, $4) RETURNING id`,
    [g.id, soort, scope, String(doel).slice(0, 200)],
  );
  refresh();
  return { id: Number(rows[0].id) };
}

/** Ongedaan maken: het signaal blijft bewaard maar telt niet meer mee. */
export async function signaalOngedaan(id: number) {
  const g = await vereisGebruiker();
  await pool().query(`UPDATE nz_signalen SET ongedaan_at = now() WHERE id = $1 AND gebruiker = $2`, [id, g.id]);
  refresh();
}

/** Herstel: alle "niet interessant"-signalen voor een scope intrekken (vanuit Mijn filters). */
export async function nietInteressantHerstellen(form: FormData) {
  const g = await vereisGebruiker();
  await pool().query(`UPDATE nz_signalen SET ongedaan_at = now() WHERE gebruiker = $1 AND soort IN ('niet_interessant', 'verbergen') AND scope = $2 AND doel = $3 AND ongedaan_at IS NULL`,
    [g.id, String(form.get('scope')), String(form.get('doel'))]);
  revalidatePath('/', 'layout');
  redirect('/filters?sectie=nieuws#geleerd');
}

/** Geleerde voorkeur aanpassen (wordt dan vastgezet) of verwijderen. Expliciet opslaan. */
export async function voorkeurAanpassen(form: FormData) {
  const g = await vereisGebruiker();
  const scope = String(form.get('scope'));
  const doel = String(form.get('doel')).slice(0, 80);
  if (form.get('wat') === 'verwijder') {
    await pool().query(`DELETE FROM nz_geleerde_voorkeuren WHERE gebruiker = $1 AND scope = $2 AND doel = $3`, [g.id, scope, doel]);
  } else {
    const gewicht = Math.max(-1, Math.min(1, Number(form.get('gewicht'))));
    await pool().query(
      `INSERT INTO nz_geleerde_voorkeuren (gebruiker, scope, doel, gewicht, uitleg, bron, vastgezet) VALUES ($1, $2, $3, $4, 'Door jou ingesteld', 'gebruiker', true)
       ON CONFLICT (gebruiker, scope, doel) DO UPDATE SET gewicht = EXCLUDED.gewicht, bron = 'gebruiker', vastgezet = true, bijgewerkt_at = now()`,
      [g.id, scope, doel, gewicht],
    );
  }
  revalidatePath('/', 'layout');
  redirect('/filters?sectie=nieuws#geleerd');
}

/** Zoekterm als zwak signaal. */
export async function zoekLoggen(term: string) {
  const g = await vereisGebruiker();
  const t = String(term ?? '').trim().slice(0, 80);
  if (t.length >= 3) await pool().query(`INSERT INTO nz_signalen (gebruiker, soort, scope, doel) VALUES ($1, 'zoek', 'term', $2)`, [g.id, t]);
}

// ---------- Fase 5: verhalen volgen ----------

/**
 * Volgen begint direct met een voorlopige afbakening ("conceptafbakening"). De AI-functie Verhaalkoppeling stelt
 * daarna een concept op; pas als de lezer de afbakening opslaat, is die definitief.
 */
export async function verhaalVolgen(form: FormData) {
  const g = await vereisGebruiker();
  const ref = form.get('verhaal_ref') ? String(form.get('verhaal_ref')).slice(0, 200) : null;
  const inhoud = await inhoudMetFeeds();
  const v = ref ? inhoud.verhalen.get(ref) : undefined;
  if (ref && !v) throw new Error('Onbekend verhaal');
  const titel = (v?.titel ?? String(form.get('titel') ?? '')).trim().slice(0, 200);
  const omschrijving = String(form.get('omschrijving') ?? '').trim().slice(0, 1000);
  const soort = form.get('soort') === 'interesse' ? 'interesse' : 'verhaal';
  if (!titel) redirect('/volgen?fout=titel');
  await telGebruik(form, 'volgen');
  const { id } = await maakVerhaallijn(g.id, { titel, omschrijving, soort, ref, trefwoorden: [...new Set((v?.koppel ?? []).flat())] });
  if (ref) {
    await pool().query(`INSERT INTO nz_filterregels (gebruiker, doel_soort, doel_id, actie) VALUES ($1, 'verhaal', $2, 'meer')
                        ON CONFLICT (gebruiker, doel_soort, doel_id) DO UPDATE SET actie = 'meer'`, [g.id, ref]);
  }
  revalidatePath('/', 'layout');
  redirect(veiligPad(form.get('terug'), `/volgen/${id}`));
}

export async function verhaalOntvolgen(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const r = await pool().query(`DELETE FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2 RETURNING verhaal_ref`, [id, g.id]);
  const ref = r.rows[0]?.verhaal_ref;
  if (ref) await pool().query(`DELETE FROM nz_filterregels WHERE gebruiker = $1 AND doel_soort = 'verhaal' AND doel_id = $2 AND actie = 'meer'`, [g.id, ref]);
  revalidatePath('/', 'layout');
  redirect(veiligPad(form.get('terug'), '/volgen'));
}

const regels = (x: FormDataEntryValue | null, max: number, lengte: number) =>
  String(x ?? '').split('\n').map((r) => r.trim()).filter(Boolean).slice(0, max).map((r) => r.slice(0, lengte));
const woorden = (x: FormDataEntryValue | null, max: number) =>
  [...new Set(String(x ?? '').split(/[,\n]/).map((w) => w.trim()).filter((w) => w.length >= 2))].slice(0, max).map((w) => w.slice(0, 60));

/** Afbakening en voorbeelden expliciet opslaan: nieuwe versie (bron gebruiker), status opgeslagen. */
export async function afbakeningOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const lijn = (await pool().query(`SELECT * FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [id, g.id])).rows[0];
  if (!lijn) throw new Error('Onbekend verhaal');
  const afbakening = {
    omvat: regels(form.get('omvat'), 8, 200), uitgesloten: regels(form.get('uitgesloten'), 8, 200),
    trefwoorden: woorden(form.get('trefwoorden'), 20), uitsluiten: woorden(form.get('uitsluiten'), 12),
    entiteiten: woorden(form.get('entiteiten'), 20), locaties: woorden(form.get('locaties'), 15),
    context: String(form.get('context') ?? '').trim().slice(0, 2000),
  };
  if (!afbakening.trefwoorden.length) redirect(`/volgen/${id}?fout=trefwoorden`);
  // Eigen AI-instructie voor dit verhaal: gevalideerd, met versies (alleen bij wijziging een nieuwe versie).
  const instructie = valideerInstructie(String(form.get('ai_instructie') ?? ''));
  if (!instructie.ok) redirect(`/volgen/${id}?fout=instructie`);
  const aantal = Math.max(1, Math.min(15, Number(form.get('voorbeelden_aantal')) || 5));
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `UPDATE nz_verhaallijnen SET titel = $3, omschrijving = $4, versie = versie + 1, status = 'opgeslagen', voorbeelden_aantal = $5
       WHERE id = $1 AND gebruiker = $2 RETURNING versie`,
      [id, g.id, String(form.get('titel') ?? lijn.titel).trim().slice(0, 200) || lijn.titel, String(form.get('omschrijving') ?? '').slice(0, 1000), aantal],
    );
    await c.query(`INSERT INTO nz_verhaallijn_versies (verhaallijn, versie, afbakening, bron) VALUES ($1, $2, $3, 'gebruiker')`, [id, r.rows[0].versie, afbakening]);
    await bewaarInstructie(c, { gebruiker: g.id, scope: 'verhaallijn', doel: String(id), tekst: instructie.ok ? instructie.tekst : '' });
    // Voorbeelden: wat de lezer bij "hoort erbij" / "hoort er niet bij" heeft gezet, opslaan als koppeling.
    for (const [k, v] of form.entries()) {
      const m = /^voorbeeld_(\d+)$/.exec(k);
      if (!m) continue;
      if (v === 'in') {
        await c.query(`INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid, status) VALUES ($1, $2, 'gebruiker', 1, 'actief')
                       ON CONFLICT (verhaallijn, artikel) DO UPDATE SET status = 'actief', bron = 'gebruiker', zekerheid = 1, at = now()`, [id, Number(m[1])]);
      } else if (v === 'uit') {
        await c.query(`INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid, status) VALUES ($1, $2, 'gebruiker', 1, 'afgewezen')
                       ON CONFLICT (verhaallijn, artikel) DO UPDATE SET status = 'afgewezen', bron = 'gebruiker', at = now()`, [id, Number(m[1])]);
      }
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  revalidatePath('/', 'layout');
  redirect(`/volgen/${id}?opgeslagen=1`);
}

/**
 * "Hoort niet bij dit verhaal": haalt alleen de koppeling weg en leert alleen dit dossier; de algemene relevantie
 * van het artikel en het onderwerp blijft gelijk. Geeft de vorige stand terug voor Ongedaan maken.
 */
export async function koppelingWijzigen(lijn: number, artikel: number, status: 'actief' | 'afgewezen'): Promise<{ vorige: 'actief' | 'afgewezen' | null }> {
  const g = await vereisGebruiker();
  const eigen = await pool().query(`SELECT 1 FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [lijn, g.id]);
  if (!eigen.rows.length) throw new Error('Onbekend verhaal');
  const oud = await pool().query(`SELECT status FROM nz_artikel_koppelingen WHERE verhaallijn = $1 AND artikel = $2`, [lijn, artikel]);
  await pool().query(
    `INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid, status) VALUES ($1, $2, 'gebruiker', 1, $3)
     ON CONFLICT (verhaallijn, artikel) DO UPDATE SET status = EXCLUDED.status, bron = 'gebruiker', at = now()`,
    [lijn, artikel, status],
  );
  refresh();
  return { vorige: oud.rows[0]?.status ?? null };
}

/** Feedback "relevanter" / "minder relevant" binnen één verhaal: gewicht −3..3; telt mee bij koppelen en sorteren. */
export async function koppelingGewicht(lijn: number, artikel: number, delta: 1 | -1) {
  const g = await vereisGebruiker();
  const eigen = await pool().query(`SELECT 1 FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [lijn, g.id]);
  if (!eigen.rows.length || ![1, -1].includes(delta)) throw new Error('Onbekend verhaal');
  const r = await pool().query(
    `INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid, status, gewicht) VALUES ($1, $2, 'gebruiker', 1, 'actief', $3)
     ON CONFLICT (verhaallijn, artikel) DO UPDATE SET gewicht = greatest(-3, least(3, nz_artikel_koppelingen.gewicht + $3)), at = now()
     RETURNING gewicht`,
    [lijn, artikel, delta],
  );
  refresh();
  return { gewicht: Number(r.rows[0].gewicht) };
}

export async function koppelingVerwijderen(lijn: number, artikel: number) {
  const g = await vereisGebruiker();
  await pool().query(`DELETE FROM nz_artikel_koppelingen k USING nz_verhaallijnen l WHERE k.verhaallijn = l.id AND l.gebruiker = $1 AND k.verhaallijn = $2 AND k.artikel = $3`, [g.id, lijn, artikel]);
  refresh();
}

/** Verfijnen: vraag of gewenst detail; het onderzoek voegt gevonden bevindingen met bronnen aan het dossier toe. */
export async function verfijnen(form: FormData) {
  const g = await vereisGebruiker();
  const dossier = String(form.get('dossier'));
  const DOELEN: Record<string, string> = { context: 'Historische context', gebeurtenis: 'Een specifieke gebeurtenis', organisatie: 'Een organisatie', claim: 'Een betwiste bewering', periode: 'Een periode in de tijdlijn' };
  const soort = DOELEN[String(form.get('soort') ?? '')] ? String(form.get('soort')) : '';
  const van = /^\d{4}-\d{2}-\d{2}$/.test(String(form.get('van') ?? '')) ? String(form.get('van')) : '';
  const tot = /^\d{4}-\d{2}-\d{2}$/.test(String(form.get('tot') ?? '')) ? String(form.get('tot')) : '';
  const kern = String(form.get('vraag') ?? '').trim().slice(0, 900);
  const vraag = kern ? `${soort ? `${DOELEN[soort]}${soort === 'periode' && (van || tot) ? ` (${van || '…'} – ${tot || '…'})` : ''}: ` : ''}${kern}` : '';
  const lijnId = Number(dossier.split(':')[1]);
  const eigen = await pool().query(`SELECT 1 FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [lijnId, g.id]);
  if (!eigen.rows.length || !vraag) redirect(`/dossier/${encodeURIComponent(dossier)}?fout=vraag`);
  await pool().query(`INSERT INTO nz_dossiers (sleutel, titel) SELECT $1, titel FROM nz_verhaallijnen WHERE id = $2 ON CONFLICT DO NOTHING`, [dossier, lijnId]);
  const v = await pool().query(`INSERT INTO nz_dossier_verfijningen (dossier, vraag, gebruiker) VALUES ($1, $2, $3) RETURNING id`, [dossier, vraag, g.id]);
  const t = await zetInWachtrij(pool(), { taak: 'onderzoek', sleutel: `verfijnen:${v.rows[0].id}`, invoer: { soort: 'verfijnen', verfijning: Number(v.rows[0].id) }, gebruiker: g.id });
  await pool().query(`UPDATE nz_dossier_verfijningen SET taak_id = $2 WHERE id = $1`, [v.rows[0].id, t.id]);
  revalidatePath(`/dossier/${encodeURIComponent(dossier)}`);
  redirect(`/dossier/${encodeURIComponent(dossier)}#achtergrond`);
}

/** Impactanalyse: wat verandert dit artikel ten opzichte van het dossier? Eén keer per artikel en dossier (cache). */
export async function impactAanvragen(form: FormData) {
  const g = await vereisGebruiker();
  const ref = String(form.get('artikel')).slice(0, 200);
  const dossier = String(form.get('dossier')).slice(0, 200);
  if (!/^(verhaal|verhaallijn):[\w-]+$/.test(dossier)) throw new Error('Onbekend dossier');
  await zetInWachtrij(pool(), { taak: 'dossier', sleutel: `impact:${dossier}:${ref}`, invoer: { soort: 'impact', artikel_ref: ref, dossier }, gebruiker: g.id, prioriteit: 1, opnieuw: form.get('opnieuw') === '1' });
  const terug = veiligPad(form.get('terug'), '/');
  revalidatePath(terug.split('?')[0]);
  redirect(terug);
}

/** Samenvatting op verzoek (daarna uit de cache). */
export async function samenvattingAanvragen(form: FormData) {
  const g = await vereisGebruiker();
  const ref = String(form.get('artikel')).slice(0, 50);
  if (!/^feed-\d+$/.test(ref) || !(await itemOpId(ref))) throw new Error('Onbekend artikel');
  const db=pool();
  const event=(await db.query(`SELECT g.id,g.inhoud_hash FROM nz_gebeurtenis_artikelen m JOIN nz_gebeurtenissen g ON g.id=m.gebeurtenis WHERE m.artikel=$1 AND g.inhoud_hash IS NOT NULL`,[ref.slice(5)])).rows[0];
  const leden=event?(await db.query(`SELECT f.id FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE m.gebeurtenis=$1 ORDER BY f.gepubliceerd DESC,f.id DESC LIMIT 6`,[event.id])).rows:[];
  if(event&&leden.length>=2){
    const sleutel=`g:${event.id}:${event.inhoud_hash}`;
    const cache=await db.query('SELECT 1 FROM nz_bundel_samenvattingen WHERE sleutel=$1',[sleutel]);
    if(!cache.rowCount)await zetInWachtrij(db,{taak:'samenvatting',sleutel:'bundel:'+sleutel,invoer:{artikelen:leden.map(a=>'feed-'+a.id),gebeurtenisSleutel:sleutel},gebruiker:g.id,prioriteit:1,opnieuw:true});
  }else await zetInWachtrij(db, { taak: 'samenvatting', sleutel: ref, invoer: { artikel: ref }, gebruiker: g.id, prioriteit: 1 });
  await telGebruik(form, 'samenvatten');
  const terug = veiligPad(form.get('terug'), '/');
  revalidatePath(terug.split('?')[0]);
  redirect(terug);
}

/** Scan met AI voor één sectie van Vandaag: alleen op verzoek; resultaten met bronnen en kosten. */
export async function scanStarten(form: FormData) {
  const g = await vereisGebruiker();
  const sectieId = String(form.get('sectie')).slice(0, 50);
  const secties = await sectiesVan(g.id);
  const s = secties.find((x) => x.id === sectieId);
  if (!s) throw new Error('Onbekende sectie');
  const bekend = String(form.get('bekend') ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 40);
  const r = await zetInWachtrij(pool(), {
    taak: 'scan', sleutel: `${g.id}:${sectieId}:${Date.now()}`, gebruiker: g.id, prioriteit: 1,
    invoer: { sectie: { titel: s.titel, soort: s.soort, omschrijving: (s.filter.zoektermen ?? []).join(', '), ai_instructies: s.ai_instructies }, bekend },
  });
  redirect(`/scan/${r.id}`);
}

export async function interesseVoorstel(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const wat = form.get('wat') === 'volgen' ? 'gevolgd' : 'afgewezen';
  const r = await pool().query(`UPDATE nz_interessevoorstellen SET status = $3 WHERE id = $1 AND gebruiker = $2 RETURNING titel, uitleg`, [id, g.id, wat]);
  if (wat === 'gevolgd' && r.rows[0]) {
    const f = new FormData();
    f.set('titel', r.rows[0].titel);
    f.set('omschrijving', r.rows[0].uitleg);
    f.set('soort', 'interesse');
    return verhaalVolgen(f);
  }
  revalidatePath('/mijn-nieuws');
  redirect('/mijn-nieuws');
}

// ---------- Fase 6: secties, weergave, snelkoppelingen ----------

/** Alle secties in één keer opslaan (bewerkmodus): volgorde, zichtbaar, aantal. Expliciet. */
export async function sectiesOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const huidig = await sectiesVan(g.id);
  // Volgorde uit de positievelden (1, 2, 3 …); bij gelijke positie blijft de huidige volgorde.
  const ids = [...huidig].map((s, n) => ({ id: s.id, pos: Number(form.get(`positie_${s.id}`)) || n + 1, n }))
    .sort((a, b) => a.pos - b.pos || a.n - b.n).map((x) => x.id);
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    for (const [n, id] of ids.entries()) {
      const s = huidig.find((x) => x.id === id)!;
      if (form.get(`verwijder_${id}`) === 'on' && s.soort === 'eigen') {
        await c.query(`DELETE FROM nz_secties WHERE gebruiker = $1 AND id = $2`, [g.id, id]);
        continue;
      }
      await c.query(
        `INSERT INTO nz_secties (gebruiker, id, titel, soort, filter, volgorde, verborgen, aantal, ai_instructies, ingeklapt)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (gebruiker, id) DO UPDATE SET volgorde = EXCLUDED.volgorde, verborgen = EXCLUDED.verborgen, aantal = EXCLUDED.aantal`,
        [g.id, id, s.titel, s.soort, s.filter, n, form.get(`toon_${id}`) !== 'on', Math.max(1, Math.min(30, Number(form.get(`aantal_${id}`)) || s.aantal)), s.ai_instructies, s.ingeklapt],
      );
    }
    const titel = String(form.get('nieuw_titel') ?? '').trim().slice(0, 60);
    if (titel) {
      const termen = woorden(form.get('nieuw_zoektermen'), 12);
      await c.query(
        `INSERT INTO nz_secties (gebruiker, id, titel, soort, filter, volgorde, aantal) VALUES ($1, $2, $3, 'eigen', $4, $5, 5)`,
        [g.id, `eigen-${Date.now().toString(36)}`, titel, { zoektermen: termen, onderwerpen: form.getAll('nieuw_onderwerp').map(String).slice(0, 5) }, ids.length],
      );
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  revalidatePath('/', 'layout');
  redirect('/instellingen/secties?opgeslagen=1');
}

/** Eén sectie instellen vanuit het paneel op Vandaag (zelfde centrale instellingen). Expliciet. */
export async function sectieInstellen(form: FormData) {
  const g = await vereisGebruiker();
  const id = String(form.get('id'));
  const s = (await sectiesVan(g.id)).find((x) => x.id === id);
  if (!s) throw new Error('Onbekende sectie');
  const instructie = valideerInstructie(String(form.get('ai_instructies') ?? '').slice(0, 1000));
  if (!instructie.ok) redirect(`/?sectiefout=${encodeURIComponent(id)}#sectie-${id}`);
  await bewaarInstructie(pool(), { gebruiker: g.id, scope: 'sectie', doel: id, tekst: instructie.tekst });
  await pool().query(
    `INSERT INTO nz_secties (gebruiker, id, titel, soort, filter, volgorde, verborgen, aantal, ai_instructies, ingeklapt)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (gebruiker, id) DO UPDATE SET titel = EXCLUDED.titel, verborgen = EXCLUDED.verborgen, aantal = EXCLUDED.aantal,
       ai_instructies = EXCLUDED.ai_instructies, ingeklapt = EXCLUDED.ingeklapt, filter = EXCLUDED.filter`,
    [g.id, id, String(form.get('titel') ?? s.titel).trim().slice(0, 60) || s.titel, s.soort,
      s.soort === 'eigen' ? { ...s.filter, zoektermen: woorden(form.get('zoektermen'), 12) } : s.filter,
      s.volgorde, form.get('verborgen') === 'on', Math.max(1, Math.min(30, Number(form.get('aantal')) || s.aantal)),
      instructie.tekst, form.get('ingeklapt') === 'on'],
  );
  revalidatePath('/', 'layout');
  redirect(`/#sectie-${id}`);
}

/** Sectie in- of uitklappen: bewuste handeling, direct bewaard. */
export async function sectieKlappen(id: string, ingeklapt: boolean) {
  const g = await vereisGebruiker();
  const s = (await sectiesVan(g.id)).find((x) => x.id === id);
  if (!s) return;
  await pool().query(
    `INSERT INTO nz_secties (gebruiker, id, titel, soort, filter, volgorde, verborgen, aantal, ai_instructies, ingeklapt)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (gebruiker, id) DO UPDATE SET ingeklapt = EXCLUDED.ingeklapt`,
    [g.id, id, s.titel, s.soort, s.filter, s.volgorde, s.verborgen, s.aantal, s.ai_instructies, ingeklapt],
  );
}

export async function sectiesStandaard() {
  const g = await vereisGebruiker();
  await pool().query(`DELETE FROM nz_secties WHERE gebruiker = $1 AND soort <> 'eigen'`, [g.id]);
  revalidatePath('/', 'layout');
  redirect(`/instellingen/secties?standaard=1`);
}

/** Weergave: sortering, afbeeldingen, lettergrootte, leesgeschiedenis. Expliciet opslaan. */
export async function weergaveOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const sortering = ['relevant', 'belang'].includes(String(form.get('sortering'))) ? String(form.get('sortering')) : 'nieuwste';
  const straal = Math.max(1, Math.min(300, Number(form.get('straal_km')) || 25));
  const letter = ['klein', 'normaal', 'groot'].includes(String(form.get('lettergrootte'))) ? String(form.get('lettergrootte')) : 'normaal';
  await pool().query(
    `INSERT INTO nz_instellingen (gebruiker, sortering, afbeeldingen, lettergrootte, geschiedenis, straal_km, meldingen_breaking) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (gebruiker) DO UPDATE SET sortering = EXCLUDED.sortering, afbeeldingen = EXCLUDED.afbeeldingen,
       lettergrootte = EXCLUDED.lettergrootte, geschiedenis = EXCLUDED.geschiedenis, straal_km = EXCLUDED.straal_km, meldingen_breaking = EXCLUDED.meldingen_breaking`,
    [g.id, sortering, form.get('afbeeldingen') === 'on', letter, form.get('geschiedenis') === 'on', straal, form.get('meldingen_breaking') === 'on'],
  );
  revalidatePath('/', 'layout');
  redirect('/instellingen?weergave=opgeslagen#weergave');
}

/** Sortering wisselen vanuit het filterpaneel op Vandaag (bewuste keuze, direct bewaard). */
export async function sorteringWisselen(form: FormData) {
  const g = await vereisGebruiker();
  const sortering = ['relevant', 'belang'].includes(String(form.get('sortering'))) ? String(form.get('sortering')) : 'nieuwste';
  await pool().query(`INSERT INTO nz_instellingen (gebruiker, sortering) VALUES ($1, $2) ON CONFLICT (gebruiker) DO UPDATE SET sortering = EXCLUDED.sortering`, [g.id, sortering]);
  revalidatePath('/', 'layout');
  redirect('/');
}

/** Gebruik van een actie telt mee voor de adaptieve snelkoppelingen (frequentie met verval). */
export async function actieGebruikt(scherm: string, actie: string) {
  const g = await vereisGebruiker();
  if (!/^[a-z-]{2,30}$/.test(scherm) || !/^[a-z_-]{2,40}$/.test(actie)) return;
  await pool().query(
    `INSERT INTO nz_actiegebruik (gebruiker, scherm, actie, aantal, score, laatst_at) VALUES ($1, $2, $3, 1, 1, now())
     ON CONFLICT (gebruiker, scherm, actie) DO UPDATE SET aantal = nz_actiegebruik.aantal + 1,
       score = nz_actiegebruik.score * power(0.5, extract(epoch FROM now() - nz_actiegebruik.laatst_at) / (14 * 86400)) + 1, laatst_at = now()`,
    [g.id, scherm, actie],
  );
}

/** Snelkoppeling vastpinnen, losmaken of alles terugzetten. */
export async function snelkoppelingInstellen(form: FormData) {
  const g = await vereisGebruiker();
  const scherm = String(form.get('scherm')).slice(0, 30);
  if (form.get('wat') === 'reset') {
    await pool().query(`DELETE FROM nz_actiegebruik WHERE gebruiker = $1 AND scherm = $2`, [g.id, scherm]);
    await pool().query(`DELETE FROM nz_snelkoppelingen WHERE gebruiker = $1 AND scherm = $2`, [g.id, scherm]);
  } else {
    await pool().query(
      `INSERT INTO nz_actiegebruik (gebruiker, scherm, actie, vastgepind) VALUES ($1, $2, $3, $4)
       ON CONFLICT (gebruiker, scherm, actie) DO UPDATE SET vastgepind = EXCLUDED.vastgepind`,
      [g.id, scherm, String(form.get('actie')).slice(0, 40), form.get('wat') === 'pin'],
    );
  }
  revalidatePath('/', 'layout');
  redirect('/instellingen?snel=1#snelkoppelingen');
}

// ---------- Agenda: gevolgde wegen ----------

/** Een weg volgen of niet meer volgen (A10, N200 …), los van de woonplaats. Bewuste handeling, direct bewaard. */
export async function wegVolgen(form: FormData) {
  const g = await vereisGebruiker();
  const weg = String(form.get('weg') ?? '').toUpperCase().replace(/\s+/g, '');
  const terug = veiligPad(form.get('terug'), '/agenda');
  if (!/^[ANSE][0-9]{1,3}$/.test(weg)) redirect(`${terug}${terug.includes('?') ? '&' : '?'}fout=weg`);
  if (form.get('wat') === 'stop') await pool().query(`DELETE FROM nz_gevolgde_wegen WHERE gebruiker = $1 AND weg = $2`, [g.id, weg]);
  else await pool().query(`INSERT INTO nz_gevolgde_wegen (gebruiker, weg) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [g.id, weg]);
  revalidatePath('/agenda');
  redirect(terug);
}

/** Eigen AI-instructie per onderwerp (aanvullend op de globale), expliciet opgeslagen en geversioneerd. */
export async function onderwerpInstructieOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const onderwerp = String(form.get('onderwerp') ?? '');
  const { ONDERWERPEN } = await import('@/lib/herkenning');
  if (!ONDERWERPEN.some((o) => o.id === onderwerp)) redirect('/instellingen?instructiefout=onderwerp#ai-instructies');
  const v = valideerInstructie(String(form.get('tekst') ?? ''));
  if (!v.ok) redirect('/instellingen?instructiefout=tekst#ai-instructies');
  await bewaarInstructie(pool(), { gebruiker: g.id, scope: 'onderwerp', doel: onderwerp, tekst: v.tekst });
  revalidatePath('/instellingen');
  redirect('/instellingen?instructie=1#ai-instructies');
}

/** Handmatig een nieuwe achtergrondronde aanvragen, los van het vaste 06/12/18-schema.
 * De worker berekent bundels uit de actueel opgeslagen feeds; geen onbegrensde AI-aanroepen vanuit de browser.
 */
export async function samenvattingenVernieuwen() {
  const g = await vereisGebruiker();
  const r = await pool().query(
    `INSERT INTO nz_samenvatting_rondes (soort, gebruiker)
     SELECT 'handmatig', $1::uuid
     WHERE NOT EXISTS (
       SELECT 1 FROM nz_samenvatting_rondes
       WHERE gebruiker = $1 AND soort = 'handmatig'
       AND aangevraagd_at > now() - interval '5 minutes'
     )
     RETURNING id`,
    [g.id],
  );
  revalidatePath('/');
  redirect(r.rowCount ? '/?samenvatting=ingepland' : '/?samenvatting=recent');
}

/** Bewuste leesstatus per gebeurtenisversie, nooit op basis van alleen scrollen. */
export async function gebeurtenisGelezen(form: FormData) {
  const g = await vereisGebruiker();
  const id = String(form.get('gebeurtenis') ?? '');
  const versie = Number(form.get('versie'));
  if (!/^\d{1,18}$/.test(id) || !Number.isInteger(versie) || versie < 0) throw new Error('Ongeldige gebeurtenis');
  if (form.get('wat') === 'ongelezen') {
    await pool().query('DELETE FROM nz_gebeurtenis_leesstatus WHERE gebruiker=$1 AND gebeurtenis=$2',[g.id,id]);
  } else {
    await pool().query(`INSERT INTO nz_gebeurtenis_leesstatus(gebruiker,gebeurtenis,versie)
      SELECT $1,id,$3 FROM nz_gebeurtenissen WHERE id=$2 AND versie >= $3
      ON CONFLICT(gebruiker,gebeurtenis) DO UPDATE SET versie=greatest(nz_gebeurtenis_leesstatus.versie,EXCLUDED.versie),gelezen_at=now()`,[g.id,id,versie]);
  }
  revalidatePath('/', 'layout');
}

export async function gebeurtenisBewaren(form:FormData){
 const g=await vereisGebruiker();const id=String(form.get('gebeurtenis')??'');if(!/^\d{1,18}$/.test(id))throw new Error('Ongeldige gebeurtenis');
 if(form.get('wat')==='verwijder')await pool().query('DELETE FROM nz_gebeurtenis_bewaard WHERE gebruiker=$1 AND gebeurtenis=$2',[g.id,id]);
 else await pool().query('INSERT INTO nz_gebeurtenis_bewaard(gebruiker,gebeurtenis) SELECT $1,id FROM nz_gebeurtenissen WHERE id=$2 ON CONFLICT DO NOTHING',[g.id,id]);
 revalidatePath('/','layout');
}
