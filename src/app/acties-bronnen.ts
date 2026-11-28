'use server';

// Bronbeheer: elke bron toevoegen (naam, website, RSS, API), ontdekken en testen, bestemmingen kiezen en
// expliciet opslaan, en bestaande bronnen pauzeren, opnieuw verbinden of verwijderen.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ontdek } from '../../scripts/bronnen/ontdekking.mjs';
import { PASSEND } from '../../scripts/bronnen/routering.mjs';
import { syncBron } from '../../scripts/bronnen/sync.mjs';
import { EVENEMENT_CATEGORIEEN } from '../../scripts/connectors/categorie.mjs';
import { zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';
import { domeinVan } from '../../scripts/nieuws/normaliseer.mjs';
import { uitgeverVoor } from '../../scripts/nieuws/poort.mjs';
import { veiligOphalen } from '../../scripts/veilig-ophalen.mjs';
import { ontdekkingVan } from '@/lib/bronbeheer';
import { pool } from '@/lib/db';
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
  const t = await zetInWachtrij(pool(), { taak: 'onderzoek', sleutel: `bronontdekking:${id}`, invoer: { soort: 'bronontdekking', ontdekking: id }, gebruiker, prioriteit: 1 });
  await pool().query(`UPDATE nz_bronontdekkingen SET ai_taak = $2, status = 'bezig' WHERE id = $1`, [id, t.id]);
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

const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/**
 * Stap 2: gekozen koppelingen opslaan met hun bestemmingen (expliciet). Een lid voegt toe in quarantaine;
 * een beheerder kan de uitgever direct goedkeuren. Daarna de eerste synchronisatie.
 */
export async function ontdekkingOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('id'));
  const o = await ontdekkingVan(id);
  if (!o) throw new Error('Onbekende ontdekking');
  const gekozen = o.kandidaten.filter((k) => form.get(`kies_${k.id}`) === 'on' && (k.status === 'werkt' || k.status === 'leeg' || k.status === 'key-nodig'));
  if (!gekozen.length) redirect(`/bronnen/ontdekking/${id}?fout=niets`);
  const goedkeuren = g.rol === 'beheerder' && form.get('goedkeuren') === 'on';
  const nieuweIds: string[] = [];
  for (const k of gekozen) {
    const url = String(k.config.url ?? '');
    const homepage = o.invoer.url && domeinVan(o.invoer.url) === domeinVan(url) ? o.invoer.url : `https://${o.organisatie.domein ?? domeinVan(url)}`;
    const uitgever = await uitgeverVoor(pool(), { url: homepage, naam: o.organisatie.naam || domeinVan(url), land: o.organisatie.land ?? null, taal: o.organisatie.taal ?? null, via: 'bron-toevoegen' });
    if (uitgever && goedkeuren && uitgever.status !== 'goedgekeurd') {
      await pool().query(`UPDATE nz_uitgevers SET status = 'goedgekeurd', besluit_bron = 'beheerder', besluit_door = $2, besluit_at = now() WHERE id = $1`, [uitgever.id, g.id]);
    }
    const inhoudtype = (k.inhoudtype ?? 'nieuws') as keyof typeof PASSEND;
    const bronId = `o-${slug(o.organisatie.naam || domeinVan(url) || 'bron')}-${slug(k.naam).slice(0, 20)}-${crypto.randomUUID().slice(0, 4)}`;
    const interval = Math.max(1, Math.min(10080, Number(form.get(`interval_${k.id}`)) || k.interval || ({ nieuws: 20, evenementen: 1440, films: 1440, verkeer: 5 } as Record<string, number>)[inhoudtype]));
    const reikwijdte = form.get(`best_${k.id}_vandaag-lokaal`) === 'on' ? 'lokaal' : form.get(`best_${k.id}_vandaag-wereld`) === 'on' ? 'wereld' : form.get(`best_${k.id}_vandaag-nederland`) === 'on' ? 'nederland' : null;
    await pool().query(
      `INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, reikwijdte, onderwerpen, taal, actief, herkomst, toegevoegd_door, connector, config, inhoudtype,
         interval_minuten, volgende_sync_at, uitgever_id, ontdekking_id)
       VALUES ($1, $2, $3, $4, 'journalistiek', $5, '{}', $6, true, 'gebruiker', $7, $8, $9, $10, $11, now(), $12, $13)`,
      [bronId, `${o.organisatie.naam ? `${o.organisatie.naam}: ` : ''}${k.naam}`.slice(0, 200), homepage, url, reikwijdte, o.organisatie.taal ?? 'nl', g.id, k.connector,
        k.config, inhoudtype, interval, uitgever?.id ?? null, id],
    );
    const categorie = String(form.get(`cat_${k.id}`) ?? '');
    for (const b of PASSEND[inhoudtype]) {
      const aan = form.get(`best_${k.id}_${b}`) === 'on';
      const advies = k.aanbevelingen?.find((a) => a.bestemming === b);
      await pool().query(
        `INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, aanbevolen, reden, categorie) VALUES ($1, $2, $3, $4, $5, $6)`,
        [bronId, b, aan, !!advies?.aanbevolen, advies?.reden ?? '', EVENEMENT_CATEGORIEEN.includes(categorie) && b === 'agenda-evenementen' ? categorie : null],
      );
    }
    nieuweIds.push(bronId);
  }
  await pool().query(`UPDATE nz_bronontdekkingen SET status = 'opgeslagen', bijgewerkt_at = now() WHERE id = $1`, [id]);
  // Eerste synchronisatie direct (begrensd); de worker neemt het daarna over.
  const ctx = await bronCtx();
  for (const bronId of nieuweIds.slice(0, 3)) {
    const b = (await pool().query(`SELECT * FROM nz_feedbronnen WHERE id = $1`, [bronId])).rows[0];
    if (b.connector !== 'rss') await syncBron(pool(), b, ctx).catch(() => null);
  }
  revalidatePath('/', 'layout');
  redirect(`/bronnen?opgeslagen=${nieuweIds.length}${goedkeuren ? '' : '&quarantaine=1'}`);
}

/** Bestemmingen en categorie van een bestaande bron wijzigen (expliciet opslaan; geldt voor iedereen). */
export async function bestemmingenOpslaan(form: FormData) {
  await vereisBeheerder();
  const id = String(form.get('id'));
  const b = (await pool().query(`SELECT inhoudtype FROM nz_feedbronnen WHERE id = $1`, [id])).rows[0];
  if (!b) throw new Error('Onbekende bron');
  const categorie = String(form.get('categorie') ?? '');
  for (const best of PASSEND[b.inhoudtype as keyof typeof PASSEND]) {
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
  revalidatePath('/', 'layout');
  redirect(`/bronnen/${encodeURIComponent(id)}?opgeslagen=1`);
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

