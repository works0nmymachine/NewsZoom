'use server';

// Bronbeheer: elke bron toevoegen (naam, website, RSS, API), ontdekken en testen, bestemmingen kiezen en
// expliciet opslaan, en bestaande bronnen pauzeren, opnieuw verbinden of verwijderen.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ontdek, testKandidaat } from '../../scripts/bronnen/ontdekking.mjs';
import { PASSEND } from '../../scripts/bronnen/routering.mjs';
import { syncBron } from '../../scripts/bronnen/sync.mjs';
import { bewaarKandidaten } from '../../scripts/bronnen/opslaan.mjs';
import { EVENEMENT_CATEGORIEEN } from '../../scripts/connectors/categorie.mjs';
import { CONNECTOREN } from '../../scripts/connectors/index.mjs';
import { zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';
import { veiligOphalen } from '../../scripts/veilig-ophalen.mjs';
import { ontdekkingVan } from '@/lib/bronbeheer';
import { pool } from '@/lib/db';
import { ontdekBridges } from '../../scripts/bronnen/bridges.mjs';
import { leesOpml } from '@/lib/opml.mjs';
import { vereisBeheerder, vereisGebruiker } from '@/lib/sessie';

const UA = 'Mozilla/5.0 (compatible; NewsZoom/0.5; +https://newszoom.craftstudio.work)';
async function bronCtx() {
  return {
    ophalen: (url: string, o: Record<string, unknown> = {}) => veiligOphalen(url, { timeoutMs: 20000, ...o, headers: { 'user-agent': UA, ...((o.headers as object) ?? {}) } }),
    ophalenStroom: (url: string, o: Record<string, unknown> = {}) => veiligOphalen(url, { ...o, stroom: true, headers: { 'user-agent': UA, ...((o.headers as object) ?? {}) } }),
    env: process.env, nu: new Date(),
  };
}

/** Stap 1: invoer onderzoeken. Elke gevonden koppeling wordt echt getest; het resultaat komt op een eigen pagina. */
export async function bronOntdekken(form: FormData) {
  const g = await vereisGebruiker();
  const naam = String(form.get('naam') ?? '').trim().slice(0, 200);
  const url = String(form.get('url') ?? '').trim().slice(0, 500);
  if (!naam && !url) redirect('/bronnen/nieuw?fout=leeg');
  if (url && !/^https?:\/\//i.test(url)) redirect('/bronnen/nieuw?fout=url');
  const invoer = { naam, url };
  const o = await pool().query(`INSERT INTO nz_bronontdekkingen (gebruiker, invoer) VALUES ($1, $2) RETURNING id`, [g.id, invoer]);
  const id = Number(o.rows[0].id);
  try {
    const r = await ontdek(invoer, await bronCtx());
    await pool().query(`UPDATE nz_bronontdekkingen SET status = 'klaar', organisatie = $2, kandidaten = $3, meldingen = $4, bijgewerkt_at = now() WHERE id = $1`,
      [id, r.organisatie, JSON.stringify(r.kandidaten), JSON.stringify(r.meldingen)]);
    if (r.ai_nodig && form.get('ai') === 'on') await aiStarten(id, g.id);
  } catch (e) {
    await pool().query(`UPDATE nz_bronontdekkingen SET status = 'mislukt', fout = $2, bijgewerkt_at = now() WHERE id = $1`, [id, String((e as Error)?.message ?? e).slice(0, 300)]);
  }
  redirect(`/bronnen/ontdekking/${id}`);
}

async function aiStarten(id: number, gebruiker: string) {
  // Opnieuw zoeken mag: een klare of mislukte opdracht start dan opnieuw (de AI krijgt mee wat al gevonden is).
  const t = await zetInWachtrij(pool(), { taak: 'onderzoek', sleutel: `bronontdekking:${id}`, invoer: { soort: 'bronontdekking', ontdekking: id }, gebruiker, prioriteit: 1, opnieuw: true });
  await pool().query(`UPDATE nz_bronontdekkingen SET ai_taak = $2, status = 'bezig' WHERE id = $1`, [id, t.id]);
}

/** Alle koppelingen van een ontdekking opnieuw testen, bijvoorbeeld nadat een API-sleutel op de server is gezet. */
export async function ontdekkingOpnieuwTesten(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const o = await ontdekkingVan(id);
  if (!o || (o.gebruiker && o.gebruiker !== g.id && g.rol !== 'beheerder')) throw new Error('Onbekende ontdekking');
  const ctx = { ...(await bronCtx()), nu: new Date() };
  const nieuw = [];
  for (const k of o.kandidaten) {
    if (k.connector === 'onbekend') { nieuw.push(k); continue; }
    const kaal: Record<string, unknown> = { ...k };
    delete kaal.status;
    delete kaal.fout;
    nieuw.push({ ...k, fout: undefined, ...(await testKandidaat(kaal as never, ctx)) });
  }
  await pool().query(`UPDATE nz_bronontdekkingen SET kandidaten = $2, bijgewerkt_at = now() WHERE id = $1`, [id, JSON.stringify(nieuw)]);
  revalidatePath(`/bronnen/ontdekking/${id}`);
  redirect(`/bronnen/ontdekking/${id}?getest=1`);
}

/** Laat AI zoeken naar officiële databronnen (kost budget; alleen op verzoek). */
export async function bronOntdekkenMetAi(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const o = await ontdekkingVan(id);
  if (!o || (o.gebruiker && o.gebruiker !== g.id && g.rol !== 'beheerder')) throw new Error('Onbekende ontdekking');
  await aiStarten(id, g.id);
  redirect(`/bronnen/ontdekking/${id}`);
}

/**
 * Stap 2: gekozen koppelingen opslaan met hun bestemmingen (expliciet). Een lid voegt toe in quarantaine;
 * een beheerder kan de uitgever direct goedkeuren. Daarna de eerste synchronisatie.
 */
export async function ontdekkingOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const o = await ontdekkingVan(id);
  if (!o || (o.gebruiker && o.gebruiker !== g.id && g.rol !== 'beheerder')) throw new Error('Onbekende ontdekking');
  const gekozen = o.kandidaten.filter((k) => form.get(`kies_${k.id}`) === 'on' && (k.status === 'werkt' || k.status === 'leeg' || k.status === 'key-nodig'));
  if (!gekozen.length) redirect(`/bronnen/ontdekking/${id}?fout=niets`);
  const goedkeuren = g.rol === 'beheerder' && form.get('goedkeuren') === 'on';
  const nieuweIds: string[] = await bewaarKandidaten(pool(), {
    ontdekking: o, gebruiker: g.id, goedkeuren,
    keuzes: gekozen.map((k) => ({
      kandidaat: k,
      bestemmingen: (PASSEND[(k.inhoudtype ?? 'nieuws') as keyof typeof PASSEND] ?? []).filter((b) => form.get(`best_${k.id}_${b}`) === 'on'),
      categorie: String(form.get(`cat_${k.id}`) ?? ''),
      interval: Number(form.get(`interval_${k.id}`)) || undefined,
    })),
  });
  // Eerste synchronisatie direct (begrensd); de worker neemt het daarna over.
  const ctx = await bronCtx();
  for (const bronId of nieuweIds.slice(0, 3)) {
    const b = (await pool().query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [bronId])).rows[0];
    if (b.connector !== 'rss') await syncBron(pool(), b, ctx).catch(() => null);
  }
  revalidatePath('/', 'layout');
  redirect(`/bronnen?opgeslagen=${nieuweIds.length}${goedkeuren ? '' : '&quarantaine=1'}`);
}

/**
 * Een bestaande bron aanpassen (alleen beheerders, expliciet opslaan): adres, type verbinding, soort inhoud,
 * bestemmingen, categorie en interval. Een nieuw adres of een andere verbinding wordt eerst getest; werkt die
 * niet, dan verandert er niets. Daarna overschrijft de worker het adres niet meer met de configuratie.
 */
export async function bestemmingenOpslaan(form: FormData) {
  await vereisBeheerder();
  const id = String(form.get('id'));
  const b = (await pool().query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [id])).rows[0];
  if (!b) throw new Error('Onbekende bron');
  const terug = (q: string) => `/bronnen/${encodeURIComponent(id)}?${q}`;
  const huidigAdres = String(b.config?.url ?? b.feed_url ?? '');
  const adres = String(form.get('adres') ?? huidigAdres).trim() || huidigAdres;
  const connector = String(form.get('connector') ?? b.connector);
  const inhoudtype = String(form.get('inhoudtype') ?? b.inhoudtype) as keyof typeof PASSEND;
  if (!/^https?:\/\//i.test(adres)) redirect(terug('fout=adres'));
  if (!CONNECTOREN[connector as keyof typeof CONNECTOREN]) redirect(terug('fout=verbinding'));
  if (!PASSEND[inhoudtype]) redirect(terug('fout=soort'));

  const technisch = adres !== huidigAdres || connector !== b.connector;
  if (technisch) {
    const config = { ...(b.config ?? {}), url: adres };
    const t = await testKandidaat({ naam: b.naam, connector, config, inhoudtype }, await bronCtx());
    if (t.status === 'fout' || t.status === 'leeg') redirect(terug(`fout=test&melding=${encodeURIComponent(String(t.status === 'leeg' ? 'De verbinding werkt, maar levert nu niets op.' : t.fout ?? 'onbekende fout').slice(0, 200))}`));
    await pool().query(
      `UPDATE nz_feedbronnen SET feed_url = $2, connector = $3, config = $4, handmatig = true, fouten_op_rij = 0, laatste_fout = NULL, volgende_sync_at = now(), etag = NULL, last_modified = NULL WHERE id = $1`,
      [id, adres, connector, config],
    );
  }
  if (inhoudtype !== b.inhoudtype) {
    await pool().query(`UPDATE nz_feedbronnen SET inhoudtype = $2, handmatig = true WHERE id = $1`, [id, inhoudtype]);
    await pool().query(`DELETE FROM nz_bron_bestemmingen WHERE bron = $1 AND NOT (bestemming = ANY($2))`, [id, PASSEND[inhoudtype]]);
  }
  const categorie = String(form.get('categorie') ?? '');
  for (const best of PASSEND[inhoudtype]) {
    await pool().query(
      `INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, categorie) VALUES ($1, $2, $3, $4)
       ON CONFLICT (bron, bestemming) DO UPDATE SET aan = EXCLUDED.aan, categorie = EXCLUDED.categorie, gewijzigd_at = now()`,
      [id, best, form.get(`best_${best}`) === 'on', EVENEMENT_CATEGORIEEN.includes(categorie) && best === 'agenda-evenementen' ? categorie : null],
    );
  }
  const interval = Number(form.get('interval'));
  if (Number.isFinite(interval) && interval >= 1 && interval <= 10080) await pool().query(`UPDATE nz_feedbronnen SET interval_minuten = $2 WHERE id = $1`, [id, Math.round(interval)]);
  // Bestaande items opnieuw routeren gebeurt bij de volgende synchronisatie; die zetten we nu in gang.
  await pool().query(`UPDATE nz_feedbronnen SET volgende_sync_at = now() WHERE id = $1`, [id]);
  const nieuw = (await pool().query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [id])).rows[0];
  if (technisch && nieuw.connector !== 'rss') await syncBron(pool(), nieuw, await bronCtx()).catch(() => null);
  revalidatePath('/', 'layout');
  redirect(terug(`opgeslagen=1${technisch ? '&getest=1' : ''}`));
}

/** Pauzeren, hervatten, opnieuw verbinden (direct opnieuw proberen) of verwijderen (alleen deze koppeling). */
export async function bronActie(form: FormData) {
  await vereisBeheerder();
  const id = String(form.get('id'));
  const wat = String(form.get('wat'));
  if (wat === 'pauzeer' || wat === 'hervat') await pool().query(`UPDATE nz_feedbronnen SET gepauzeerd = $2 WHERE id = $1`, [id, wat === 'pauzeer']);
  else if (wat === 'opnieuw') {
    await pool().query(`UPDATE nz_feedbronnen SET fouten_op_rij = 0, laatste_fout = NULL, volgende_sync_at = now(), gepauzeerd = false WHERE id = $1`, [id]);
    const b = (await pool().query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [id])).rows[0];
    if (b && b.connector !== 'rss') await syncBron(pool(), b, await bronCtx()).catch(() => null);
  } else if (wat === 'verwijder') {
    // Alleen deze technische koppeling; de uitgever, andere feeds van dezelfde organisatie en hun bestemmingen blijven.
    await pool().query(`DELETE FROM nz_feedbronnen WHERE id = $1 AND herkomst = 'gebruiker'`, [id]);
    revalidatePath('/', 'layout');
    redirect('/bronnen?verwijderd=1');
  } else throw new Error('Ongeldige actie');
  revalidatePath('/', 'layout');
  redirect(`/bronnen/${encodeURIComponent(id)}`);
}


// ---------- Bronsuggesties ----------

const SOORTEN_SUG = ['evenementen', 'films', 'verkeer', 'nieuws'];

/** AI zoekt op het web naar nieuwe bronnen voor één onderdeel (op verzoek; kost budget). Alleen beheerders. */
export async function suggestiesZoeken(form: FormData) {
  const g = await vereisBeheerder();
  const type = String(form.get('type'));
  if (!SOORTEN_SUG.includes(type)) throw new Error('Onbekend onderdeel');
  const { instellingenVan } = await import('@/lib/instellingen');
  const gebied = (await instellingenVan(g.id)).gebied?.naam ?? 'Amsterdam';
  await zetInWachtrij(pool(), { taak: 'onderzoek', sleutel: `bronsuggesties:${type}:${Date.now()}`, invoer: { soort: 'bronsuggesties', inhoudtype: type, gebied }, gebruiker: g.id, prioriteit: 1 });
  revalidatePath('/bronnen/voorstellen');
  redirect(`/bronnen/voorstellen?type=${type}&gezocht=1`);
}

/** Een suggestie toevoegen: onderzoeken en testen zoals bij Bron toevoegen, daarna kies je bestemmingen en sla je op. */
export async function suggestieToevoegen(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const s = (await pool().query(`SELECT * FROM nz_bronsuggesties WHERE id = $1`, [id])).rows[0];
  if (!s) throw new Error('Onbekende suggestie');
  const invoer = s.herkomst === 'register' ? { naam: s.naam, url: '' } : { naam: s.naam, url: s.url };
  const o = await pool().query(`INSERT INTO nz_bronontdekkingen (gebruiker, invoer) VALUES ($1, $2) RETURNING id`, [g.id, invoer]);
  const oid = Number(o.rows[0].id);
  try {
    const r = s.herkomst==='bridge' ? {organisatie:{naam:s.naam},kandidaten:[{id:'k1',...(await testKandidaat({naam:s.naam,connector:'rss',inhoudtype:'nieuws',config:{url:s.url,uitgever_per_artikel:true}},await bronCtx()))}],meldingen:['Uitgevers worden per oorspronkelijk artikel beoordeeld.']} : await ontdek(invoer, await bronCtx());
    await pool().query(`UPDATE nz_bronontdekkingen SET status = 'klaar', organisatie = $2, kandidaten = $3, meldingen = $4, bijgewerkt_at = now() WHERE id = $1`,
      [oid, r.organisatie, JSON.stringify(r.kandidaten), JSON.stringify(r.meldingen)]);
  } catch (e) {
    await pool().query(`UPDATE nz_bronontdekkingen SET status = 'mislukt', fout = $2, bijgewerkt_at = now() WHERE id = $1`, [oid, String((e as Error)?.message ?? e).slice(0, 300)]);
  }
  await pool().query(`UPDATE nz_bronsuggesties SET status = 'toegevoegd', ontdekking_id = $2, besluit_at = now() WHERE id = $1`, [id, oid]);
  redirect(`/bronnen/ontdekking/${oid}`);
}

/** Niet interessant (verbergen) of terugzetten. */
export async function suggestieBesluit(form: FormData) {
  await vereisGebruiker();
  const id = Number(form.get('id'));
  const wat = String(form.get('wat'));
  const status = wat === 'afwijzen' ? 'afgewezen' : 'nieuw';
  const r = await pool().query(`UPDATE nz_bronsuggesties SET status = $2, besluit_at = now() WHERE id = $1 RETURNING inhoudtype`, [id, status]);
  revalidatePath('/bronnen/voorstellen');
  redirect(`/bronnen/voorstellen?type=${r.rows[0]?.inhoudtype ?? 'evenementen'}`);
}

/** Importeer uitsluitend voorstellen; geen automatische goedkeuring, geen netwerkaanvragen. */
export async function opmlImporteren(form: FormData) {
  await vereisBeheerder();
  const bestand=form.get('bestand');
  if(!(bestand instanceof File)||bestand.size>500000) redirect('/bronnen/nieuw?soort=nieuws&opml=fout');
  let feeds: {naam:string;url:string}[];
  try { feeds=leesOpml(await bestand.text()); } catch { redirect('/bronnen/nieuw?soort=nieuws&opml=fout'); }
  let n=0;
  for(const f of feeds){
    const r=await pool().query(`INSERT INTO nz_bronsuggesties(inhoudtype,naam,url,waarom,herkomst,test) SELECT 'nieuws',$1,$2,'Geïmporteerd via OPML; nog te testen','opml','{"status":"bekend"}'::jsonb WHERE NOT EXISTS(SELECT 1 FROM nz_feedbronnen WHERE feed_url=$2) ON CONFLICT(inhoudtype,url) DO NOTHING`,[f.naam,f.url]);
    n+=r.rowCount??0;
  }
  revalidatePath('/bronnen/voorstellen');
  redirect('/bronnen/voorstellen?type=nieuws&opml='+n);
}

export async function bridgeZoeken(form:FormData){
 await vereisBeheerder();
 let resultaat;
 try{resultaat=await ontdekBridges(pool(),String(form.get('zoek')??''));}
 catch{redirect('/bronnen/voorstellen?type=nieuws&bridge=fout');}
 revalidatePath('/bronnen/voorstellen');
 redirect('/bronnen/voorstellen?type=nieuws&bridge='+resultaat.nieuw+(resultaat.fouten.length?'&bridgefout=1':''));
}
