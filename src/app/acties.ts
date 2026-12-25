'use server';

import { refresh, revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { pool } from '@/lib/db';
import { verhalenNu } from '@/lib/feeds';
import type { Actie, DoelSoort } from '@/lib/filters';
import { GEBIEDEN } from '@/lib/gebieden';
import { inhoud } from '@/lib/inhoud';
import { ACTIES, DOEL_SOORTEN, regelsVan, wisRegel, zetRegel } from '@/lib/regels';
import { vereisBeheerder, vereisGebruiker } from '@/lib/sessie';

export type RegelUitkomst = {
  vorige: Actie | null;
  suggestie?: { onderwerp: string; naam: string; aantal: number };
};

/**
 * Meer / Minder / Verbergen / wissen zonder paginasprong: de client roept dit aan, toont een melding met
 * Ongedaan maken (de vorige actie terugzetten) en de pagina ververst op dezelfde plek.
 * Na drie verborgen of minder getoonde verhalen met hetzelfde onderwerp volgt een voorstel, geen automatische regel.
 */
export async function regelWijzigen(soort: DoelSoort, id: string, actie: Actie | 'wissen'): Promise<RegelUitkomst> {
  const g = await vereisGebruiker();
  id = String(id ?? '').slice(0, 200);
  if (!DOEL_SOORTEN.includes(soort) || !id) throw new Error('Ongeldige regel');
  if (actie !== 'wissen' && !ACTIES.includes(actie)) throw new Error('Ongeldige actie');
  const regels = await regelsVan(g.id);
  const vorige = regels.find((r) => r.doelSoort === soort && r.doelId === id)?.actie ?? null;
  if (actie === 'wissen') await wisRegel(g.id, soort, id);
  else await zetRegel(g.id, soort, id, actie);

  let suggestie: RegelUitkomst['suggestie'];
  if (soort === 'verhaal' && (actie === 'minder' || actie === 'verbergen')) {
    const verhalen = await verhalenNu();
    const negatief = [...regels.filter((r) => !(r.doelSoort === 'verhaal' && r.doelId === id)), { doelSoort: 'verhaal', doelId: id, actie }]
      .filter((r) => r.doelSoort === 'verhaal' && (r.actie === 'minder' || r.actie === 'verbergen'));
    const telling = new Map<string, number>();
    for (const r of negatief) for (const o of verhalen.get(r.doelId)?.onderwerpen ?? []) telling.set(o, (telling.get(o) ?? 0) + 1);
    const [o, aantal] = [...telling.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (o && aantal >= 3 && !regels.some((r) => r.doelSoort === 'onderwerp' && r.doelId === o)) {
      suggestie = { onderwerp: o, naam: inhoud().onderwerpen.get(o)?.naam ?? o, aantal };
    }
  }
  // Volgen van een verhaal: ook een verhaallijn (afbakening en levend dossier). Ontvolgen haalt hem weg.
  if (soort === 'verhaal' && actie === 'meer') {
    const v = (await verhalenNu()).get(id);
    if (v) {
      const { maakVerhaallijn } = await import('@/lib/verhaallijnen');
      await maakVerhaallijn(g.id, { titel: v.titel, ref: id, trefwoorden: [...new Set((v.koppel ?? []).flat())] });
    }
  } else if (soort === 'verhaal' && vorige === 'meer') {
    await pool().query(`DELETE FROM nz_verhaallijnen WHERE gebruiker = $1 AND verhaal_ref = $2`, [g.id, id]);
  }
  refresh();
  return { vorige, suggestie };
}

/** Lokaal gebied kiezen (Instellingen en eerste keer). */
export async function gebiedKiezen(form: FormData) {
  const g = await vereisGebruiker();
  const gebied = String(form.get('gebied') ?? '');
  const geldig = gebied === 'geen' || GEBIEDEN.some((x) => x.id === gebied);
  if (!geldig) throw new Error('Onbekend gebied');
  await pool().query(
    `INSERT INTO nz_instellingen (gebruiker, gebied) VALUES ($1, $2) ON CONFLICT (gebruiker) DO UPDATE SET gebied = EXCLUDED.gebied`,
    [g.id, gebied],
  );
  refresh();
}

/** Thema: systeem, zon, licht of donker. Bewaard als cookie voor correcte eerste weergave. */
export async function themaKiezen(form: FormData) {
  const thema = String(form.get('thema') ?? 'systeem');
  const jar = await cookies();
  if (thema === 'licht' || thema === 'donker' || thema === 'zon' || thema === 'systeem') jar.set('nz_thema', thema, { path: '/', maxAge: 365 * 86400, sameSite: 'lax' });
  else jar.delete('nz_thema');
  refresh();
}

/** Eerste keer: onderwerpen kiezen (Meer of Minder) en een gebied. Ook Overslaan komt hier. */
export async function startOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  if (form.get('wat') !== 'overslaan') {
    const bekend = inhoud().onderwerpen;
    for (const [k, v] of form.entries()) {
      if (!k.startsWith('o:')) continue;
      const id = k.slice(2);
      if (!bekend.has(id)) continue;
      if (v === 'meer' || v === 'minder' || v === 'verbergen') await zetRegel(g.id, 'onderwerp', id, v);
      else if (v === '') await wisRegel(g.id, 'onderwerp', id);
    }
  }
  const gebied = String(form.get('gebied') ?? '');
  const geldig = gebied === 'geen' || GEBIEDEN.some((x) => x.id === gebied);
  await pool().query(
    `INSERT INTO nz_instellingen (gebruiker, gebied, start_klaar_at) VALUES ($1, $2, now())
     ON CONFLICT (gebruiker) DO UPDATE SET start_klaar_at = now(), gebied = COALESCE(EXCLUDED.gebied, nz_instellingen.gebied)`,
    [g.id, geldig && form.get('wat') !== 'overslaan' ? gebied : null],
  );
  revalidatePath('/', 'layout');
  redirect('/');
}

/** Alleen interne paden als terugadres. */
function veiligTerug(waarde: FormDataEntryValue | null): string {
  const t = String(waarde ?? '/');
  return /^\/(?![/\\])[^\s]*$/.test(t) && t.length <= 500 ? t : '/';
}

export async function bronVoorstellen(form: FormData) {
  const g = await vereisGebruiker();
  const gebied = String(form.get('gebied') ?? '').slice(0, 100);
  const naam = String(form.get('naam') ?? '').trim().slice(0, 200);
  const url = String(form.get('url') ?? '').trim().slice(0, 500) || null;
  const toelichting = String(form.get('toelichting') ?? '').trim().slice(0, 1000) || null;
  const terug = new URL(veiligTerug(form.get('terug')), 'http://intern');
  const naarTerug = (sleutel: string, waarde: string) => {
    terug.searchParams.set(sleutel, waarde);
    redirect(`${terug.pathname}${terug.search}#bronnen-gebied`);
  };
  if (!naam || !gebied) naarTerug('bron_status', 'leeg');
  if (url && !/^https?:\/\//i.test(url)) naarTerug('bron_status', 'url');
  await pool().query(
    `INSERT INTO nz_bronvoorstellen (gebruiker, gebied, naam, url, toelichting) VALUES ($1, $2, $3, $4, $5)`,
    [g.id, gebied, naam, url, toelichting],
  );
  revalidatePath('/zoeken');
  revalidatePath('/bronnen');
  naarTerug('bron_status', 'toegevoegd');
}

export async function interesseOpslaan(form: FormData) {
  const g = await vereisGebruiker();
  const { delenUit, termen, zoektermenMetDelen } = await import('@/lib/interesses');
  const naam = String(form.get('naam') ?? '').trim().slice(0, 100);
  if (!naam) redirect('/mijn-nieuws#interesse');
  const delen = delenUit(String(form.get('delen') ?? ''));
  const inFinance = form.get('in_finance') === '1';
  const zoek = zoektermenMetDelen(naam, termen(String(form.get('zoektermen') ?? '')), delen);
  const uit = termen(String(form.get('uitsluitingen') ?? ''));
  const id = Number(form.get('interesse') ?? 0);
  let nieuwId = id;
  if (id) {
    await pool().query(
      `UPDATE nz_interesses SET naam = $3, zoektermen = $4, uitsluitingen = $5, delen = $6, in_finance = $7 WHERE id = $1 AND gebruiker = $2`,
      [id, g.id, naam, zoek, uit, JSON.stringify(delen), inFinance],
    );
  } else {
    nieuwId = Number((await pool().query(
      `INSERT INTO nz_interesses (gebruiker, naam, zoektermen, uitsluitingen, delen, in_finance) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [g.id, naam, zoek, uit, JSON.stringify(delen), inFinance],
    )).rows[0].id);
  }
  // Meteen een groeiend dossier: verhaallijn aanmaken of bijwerken en de passende artikelen van deze week koppelen.
  const { interessesVan } = await import('@/lib/interesses-db');
  const { interesseLijn, interesseLijnBijwerken } = await import('@/lib/interesse-dossier');
  const { inhoudMetFeeds } = await import('@/lib/feeds');
  const it = (await interessesVan(g.id)).find((x) => x.id === nieuwId);
  if (it) {
    if (id) await interesseLijnBijwerken(g.id, it).catch(() => null);
    await interesseLijn(g.id, it, await inhoudMetFeeds());
  }
  revalidatePath('/', 'layout');
  redirect(it ? `/mijn-nieuws/interesse/${it.id}` : '/mijn-nieuws');
}

export async function interesseWijzig(form: FormData) {
  const g = await vereisGebruiker();
  const id = Number(form.get('interesse'));
  const wat = String(form.get('wat'));
  if (wat === 'verwijder') {
    // Ook het dossier en de gekoppelde artikelen van deze interesse (de verhaallijn) gaan weg.
    const r = await pool().query(`DELETE FROM nz_interesses WHERE id = $1 AND gebruiker = $2 RETURNING verhaallijn`, [id, g.id]);
    const lijn = r.rows[0]?.verhaallijn;
    if (lijn) await pool().query(`DELETE FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [lijn, g.id]);
  }
  else if (wat === 'demp' || wat === 'activeer') {
    await pool().query(`UPDATE nz_interesses SET gedempt = $3 WHERE id = $1 AND gebruiker = $2`, [id, g.id, wat === 'demp']);
  }
  revalidatePath('/', 'layout');
  redirect(veiligTerug(form.get('terug')));
}

export async function watchlistActie(form: FormData) {
  const g = await vereisGebruiker();
  const instrument = String(form.get('instrument') ?? '').slice(0, 50);
  if (!instrument) redirect('/finance');
  if (form.get('wat') === 'volg') {
    await pool().query(`INSERT INTO nz_watchlist (gebruiker, instrument) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [g.id, instrument]);
  } else {
    await pool().query(`DELETE FROM nz_watchlist WHERE gebruiker = $1 AND instrument = $2`, [g.id, instrument]);
  }
  revalidatePath('/finance', 'layout');
  redirect(veiligTerug(form.get('terug')));
}

type AgendaSoort = 'evenement' | 'categorie' | 'locatie' | 'reeks';
type AgendaActie = 'volgen' | 'verbergen';

/** Agenda: volgen of verbergen zonder paginasprong. Geeft de vorige keuze terug voor Ongedaan maken. */
export async function agendaWijzigen(soort: AgendaSoort, id: string, actie: AgendaActie | 'wissen'): Promise<{ vorige: AgendaActie | null }> {
  const g = await vereisGebruiker();
  id = String(id ?? '').slice(0, 200);
  if (!['evenement', 'categorie', 'locatie', 'reeks'].includes(soort) || !id) throw new Error('Ongeldige keuze');
  if (!['volgen', 'verbergen', 'wissen'].includes(actie)) throw new Error('Ongeldige actie');
  const { rows } = await pool().query(`SELECT actie FROM nz_agendakeuzes WHERE gebruiker = $1 AND doel_soort = $2 AND doel_id = $3`, [g.id, soort, id]);
  if (actie === 'wissen') {
    await pool().query(`DELETE FROM nz_agendakeuzes WHERE gebruiker = $1 AND doel_soort = $2 AND doel_id = $3`, [g.id, soort, id]);
  } else {
    await pool().query(
      `INSERT INTO nz_agendakeuzes (gebruiker, doel_soort, doel_id, actie) VALUES ($1, $2, $3, $4)
       ON CONFLICT (gebruiker, doel_soort, doel_id) DO UPDATE SET actie = EXCLUDED.actie, aangemaakt_at = now()`,
      [g.id, soort, id, actie],
    );
  }
  refresh();
  return { vorige: rows[0]?.actie ?? null };
}

/** Gekozen agendacategorieën als standaard bewaren: de rest wordt verborgen (expliciet, via de knop). */
export async function categorieenStandaard(form: FormData) {
  const g = await vereisGebruiker();
  const alle = form.getAll('alle').map(String).filter((c) => /^[a-z-]{2,30}$/.test(c)).slice(0, 30);
  const aan = new Set(form.getAll('aan').map(String));
  for (const c of alle) {
    if (aan.has(c)) await pool().query(`DELETE FROM nz_agendakeuzes WHERE gebruiker = $1 AND doel_soort = 'categorie' AND doel_id = $2 AND actie = 'verbergen'`, [g.id, c]);
    else await pool().query(
      `INSERT INTO nz_agendakeuzes (gebruiker, doel_soort, doel_id, actie) VALUES ($1, 'categorie', $2, 'verbergen')
       ON CONFLICT (gebruiker, doel_soort, doel_id) DO UPDATE SET actie = 'verbergen', aangemaakt_at = now()`, [g.id, c]);
  }
  const pad = String(form.get('pad') ?? '/agenda/uit');
  revalidatePath(pad);
  redirect(/^\/agenda(\/[a-z]+)?$/.test(pad) ? pad : '/agenda/uit');
}

/** Zet een achtergrond in de wachtrij; de ingest-worker voert hem uit binnen het maandbudget. */
export async function achtergrondAanvragen(form: FormData) {
  const g = await vereisGebruiker();
  const { aiBeschikbaar, invoerVoorBericht, invoerVoorOnderwerp, invoerVoorVerhaal } = await import('@/lib/achtergrond');
  const { inhoudMetFeeds, itemOpId } = await import('@/lib/feeds');
  const soort = String(form.get('soort'));
  const id = String(form.get('id') ?? '').slice(0, 200);
  const terug = veiligTerug(form.get('terug'));
  if (!aiBeschikbaar()) redirect(terug);
  let invoer: object | null = null;
  if (soort === 'verhaal') {
    const inhoud = await inhoudMetFeeds();
    const v = inhoud.verhalen.get(id);
    if (v) invoer = invoerVoorVerhaal(v, inhoud);
  } else if (soort === 'bericht') {
    const r = await itemOpId(id);
    if (r) invoer = invoerVoorBericht(r.item, r.inhoud);
  } else if (soort === 'interesse') {
    // Alleen je eigen interesse; de berichten worden hier op de server gekozen.
    const { interessesVan } = await import('@/lib/interesses-db');
    const { interesseTekst, past } = await import('@/lib/interesses');
    const it = (await interessesVan(g.id)).find((x) => String(x.id) === id);
    if (it) { const inhoud = await inhoudMetFeeds(); invoer = invoerVoorOnderwerp(it.naam, inhoud.items.filter((i) => past(interesseTekst(i), it)), inhoud); }
  } else if (soort === 'onderwerp') {
    const inhoud = await inhoudMetFeeds();
    const o = inhoud.onderwerpen.get(id);
    if (o) invoer = invoerVoorOnderwerp(o.naam, inhoud.items.filter((i) => i.onderwerpen.includes(o.id)), inhoud);
  }
  if (!invoer) throw new Error('Onbekend verhaal, bericht of interesse');
  // Een lopende opdracht niet opnieuw starten; een klare of mislukte wel. De AI-wachtrij voert hem uit als
  // functie 'Diepgaand onderzoek', met de instellingen en het budget van die functie.
  const sleutel = `${soort}:${id}`;
  await pool().query(
    `INSERT INTO nz_achtergronden (sleutel, status, invoer, aangevraagd_door) VALUES ($1, 'wachtend', $2, $3)
     ON CONFLICT (sleutel) DO UPDATE SET status = 'wachtend', invoer = EXCLUDED.invoer, aangevraagd_door = EXCLUDED.aangevraagd_door,
       aangevraagd_at = now(), gestart_at = NULL, fout = NULL
     WHERE nz_achtergronden.status IN ('klaar', 'mislukt')`,
    [sleutel, invoer, g.id],
  );
  const { zetInWachtrij } = await import('../../scripts/ai/wachtrij.mjs');
  await zetInWachtrij(pool(), { taak: 'onderzoek', sleutel: `achtergrond:${sleutel}`, invoer: { soort: 'achtergrond', sleutel }, gebruiker: g.id, opnieuw: true });
  revalidatePath(terug.split('?')[0]);
  redirect(terug);
}

const naarInstellingen = (params: Record<string, string>, anker: string): never => {
  redirect(`/instellingen?${new URLSearchParams(params)}#${anker}`);
};
const naarBronnen = (params: Record<string, string>, anker: string): never => {
  redirect(`/bronnen?${new URLSearchParams(params)}#${anker}`);
};

/** Bron toevoegen voor een doel: feed zoeken (SSRF-veilig), direct de eerste berichten ophalen. Geen feed: voorstel. */
export async function bronToevoegen(form: FormData) {
  const g = await vereisGebruiker();
  const { DOELEN, FEED_DOELEN, zoekFeed } = await import('@/lib/bronnen');
  const { NietToegestaan } = await import('../../scripts/veilig-ophalen.mjs');
  const { slaItemsOp } = await import('../../scripts/feed-opslaan.mjs');
  const doel = String(form.get('doel')) as keyof typeof DOELEN;
  if (!(doel in DOELEN) || doel === 'achtergrond') throw new Error('Onbekend doel');
  const anker = `bronnen-${doel}`;
  const url = String(form.get('url') ?? '').trim().slice(0, 500);
  const naamInvoer = String(form.get('naam') ?? '').trim().slice(0, 200);
  if (!/^https?:\/\//i.test(url)) naarBronnen({ doel, bron: 'url' }, anker);

  const voorstel = async (naam: string) => {
    await pool().query(
      `INSERT INTO nz_bronvoorstellen (gebruiker, gebied, naam, url, toelichting) VALUES ($1, $2, $3, $4, $5)`,
      [g.id, doel, naam.slice(0, 200) || new URL(url).hostname, url, 'Via Instellingen; geen feed gevonden.'],
    );
  };
  if (!FEED_DOELEN.includes(doel)) {
    await voorstel(naamInvoer);
    revalidatePath('/bronnen');
    naarBronnen({ doel, bron: 'voorstel' }, anker);
  }

  let gevonden: Awaited<ReturnType<typeof zoekFeed>>;
  try {
    gevonden = await zoekFeed(url);
  } catch (e) {
    naarBronnen({ doel, bron: e instanceof NietToegestaan ? 'geweigerd' : 'onbereikbaar' }, anker);
  }
  const { vondst, titel } = gevonden!;
  if (!vondst) {
    await voorstel(naamInvoer || titel);
    revalidatePath('/bronnen');
    naarBronnen({ doel, bron: 'voorstel' }, anker);
  }
  const v = vondst!;
  const bestaand = await pool().query(`SELECT id FROM nz_feedbronnen WHERE feed_url = $1 AND actief`, [v.feedUrl]);
  if (bestaand.rows.length) naarBronnen({ doel, bron: 'bestaat' }, anker);

  const d = DOELEN[doel];
  // Bronpoort: een beheerder keurt direct goed; een lid zet de uitgever in quarantaine tot een beheerder beslist.
  const { uitgeverVoor } = await import('../../scripts/nieuws/poort.mjs');
  const uitgever = await uitgeverVoor(pool(), { url: v.homepage, naam: naamInvoer || v.titel || titel, via: 'bron-toevoegen' });
  if (uitgever && g.rol === 'beheerder' && uitgever.status !== 'goedgekeurd') {
    await pool().query(`UPDATE nz_uitgevers SET status = 'goedgekeurd', besluit_bron = 'beheerder', besluit_door = $2, besluit_at = now() WHERE id = $1`, [uitgever.id, g.id]);
  }
  const host = new URL(v.homepage).hostname.replace(/^www\./, '');
  const id = `g-${host.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)}-${crypto.randomUUID().slice(0, 6)}`;
  const naam = (naamInvoer || v.titel || titel || host).slice(0, 200);
  await pool().query(
    `INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, reikwijdte, gebied, onderwerpen, actief, herkomst, toegevoegd_door,
       laatste_controle, laatste_succes)
     VALUES ($1, $2, $3, $4, 'journalistiek', $5, $6, $7, true, 'gebruiker', $8, now(), now())`,
    [id, naam, v.homepage, v.feedUrl, d.reikwijdte, d.gebied, d.onderwerpen, g.id],
  );
  await pool().query(`UPDATE nz_feedbronnen SET uitgever_id = $2 WHERE id = $1`, [id, uitgever?.id ?? null]);
  const nieuw = await slaItemsOp(pool(), id, v.items, { uitgever_id: uitgever?.id ?? null });
  revalidatePath('/', 'layout');
  const goedgekeurd = g.rol === 'beheerder' || uitgever?.status === 'goedgekeurd';
  naarBronnen({ doel, bron: !goedgekeurd ? 'quarantaine' : nieuw ? 'toegevoegd' : 'leeg', n: String(nieuw) }, anker);
}

export async function bronWijzig(form: FormData) {
  await vereisBeheerder();
  const id = String(form.get('id') ?? '').slice(0, 200);
  const wat = String(form.get('wat'));
  const doel = String(form.get('doel') ?? '').replace(/[^a-z]/g, '');
  if (wat === 'pauzeer' || wat === 'hervat') {
    await pool().query(`UPDATE nz_feedbronnen SET gepauzeerd = $2 WHERE id = $1`, [id, wat === 'pauzeer']);
  } else if (wat === 'verwijder') {
    // Alleen zelf toegevoegde bronnen; de vaste bronnen staan in data/feeds.json.
    await pool().query(`DELETE FROM nz_feedbronnen WHERE id = $1 AND herkomst = 'gebruiker'`, [id]);
  } else throw new Error('Ongeldige actie');
  revalidatePath('/', 'layout');
  redirect(`/bronnen#bronnen-${doel}`);
}

export async function aiInstellen(form: FormData) {
  await vereisBeheerder();
  const { prijslijst } = await import('../../scripts/llm/prijzen.mjs');
  const lijst = prijslijst() as Record<string, { modellen: Record<string, unknown> }>;
  const provider = String(form.get('provider'));
  const budget = Number(String(form.get('budget') ?? '').replace(',', '.'));
  if (!['openai', 'anthropic', 'uit'].includes(provider)) throw new Error('Onbekende provider');
  if (!Number.isFinite(budget) || budget < 0 || budget > 500) naarInstellingen({ ai: 'budget' }, 'ai');
  const zet = (sleutel: string, waarde: unknown) => pool().query(
    `INSERT INTO nz_app_instellingen (sleutel, waarde) VALUES ($1, $2) ON CONFLICT (sleutel) DO UPDATE SET waarde = EXCLUDED.waarde, gewijzigd_at = now()`,
    [sleutel, JSON.stringify(waarde)],
  );
  await zet('llm_provider', provider);
  await zet('llm_budget_usd', Math.round(budget * 100) / 100);
  for (const p of ['openai', 'anthropic']) {
    const model = String(form.get(`${p}_model`) ?? '');
    if (lijst[p]?.modellen[model]) await zet(`${p}_model`, model);
  }
  revalidatePath('/', 'layout');
  const terug = String(form.get('terug') ?? '') === '/beheer/ai' ? '/beheer/ai' : '/instellingen';
  redirect(`${terug}?ai=opgeslagen#ai`);
}
