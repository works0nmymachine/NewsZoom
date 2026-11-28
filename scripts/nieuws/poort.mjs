// Bronpoort: alleen goedgekeurde uitgevers komen in nieuws, dossiers, zoeken en Scan met AI.
// Onbekende uitgevers gaan in quarantaine (status 'wachtend') en beheerders krijgen één gebundelde melding.
import { domeinVan } from './normaliseer.mjs';

/** Zoekt of maakt de uitgever bij een domein. Nieuwe uitgevers zijn nooit automatisch goedgekeurd. */
/** @param {any} db @param {{ url: string, naam?: string | null, land?: string | null, taal?: string | null, via?: string }} a */
export async function uitgeverVoor(db, { url, naam, land = null, taal = null, via = 'onbekend' }) {
  const domein = domeinVan(url);
  if (!domein) return null;
  const { rows } = await db.query(
    `INSERT INTO nz_uitgevers (domein, naam, land, taal, status, ontdekt_via, beoordeling)
     VALUES ($1, $2, $3, $4, 'wachtend', $5, $6)
     ON CONFLICT (domein) DO UPDATE SET laatst_gezien_at = now(),
       land = COALESCE(nz_uitgevers.land, EXCLUDED.land), taal = COALESCE(nz_uitgevers.taal, EXCLUDED.taal)
     RETURNING id, status, (xmax = 0) AS nieuw`,
    [domein, String(naam || domein).slice(0, 200), land, taal, via, { https: String(url).startsWith('https://'), eerste_url: String(url).slice(0, 500) }],
  );
  const r = rows[0];
  if (r.nieuw) await meldBeheerders(db);
  return { id: Number(r.id), status: r.status, nieuw: r.nieuw, domein };
}

/** Goedgekeurde domeinen, als Set. */
export async function goedgekeurdeDomeinen(db) {
  const { rows } = await db.query(`SELECT domein FROM nz_uitgevers WHERE status = 'goedgekeurd'`);
  return new Set(rows.map((r) => r.domein));
}

/**
 * Splitst links in goedgekeurd en tegengehouden. Tegengehouden domeinen worden als wachtende uitgever
 * vastgelegd, zodat een beheerder ze kan beoordelen. Afgewezen uitgevers blijven uitgesloten.
 */
export async function filterLinks(db, links, via) {
  const toegestaan = await goedgekeurdeDomeinen(db);
  const goed = [];
  const tegengehouden = [];
  for (const l of links) {
    const d = domeinVan(l.url);
    if (d && toegestaan.has(d)) goed.push(l);
    else if (d) {
      tegengehouden.push({ ...l, domein: d });
      await uitgeverVoor(db, { url: l.url, naam: l.bron || d, via });
    }
  }
  return { goed, tegengehouden };
}

/** Eén ongelezen melding per beheerder met het aantal wachtende bronnen (gebundeld, wordt bijgewerkt). */
export async function meldBeheerders(db) {
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM nz_uitgevers WHERE status = 'wachtend'`);
  const n = rows[0].n;
  if (!n) return;
  await db.query(
    `INSERT INTO nz_meldingen (gebruiker, soort, titel, tekst, link, groep_sleutel, aantal)
     SELECT id, 'bronnen', $1, 'Nieuwe uitgevers staan in quarantaine tot je ze beoordeelt.', '/beheer/bronnen', 'bronnen-wachtend', $2
     FROM nz_gebruikers WHERE rol = 'beheerder'
     ON CONFLICT (gebruiker, groep_sleutel) WHERE gelezen_at IS NULL AND groep_sleutel IS NOT NULL
     DO UPDATE SET titel = EXCLUDED.titel, aantal = EXCLUDED.aantal, bijgewerkt_at = now()`,
    [`${n} ${n === 1 ? 'bron wacht' : 'bronnen wachten'} op beoordeling`, n],
  );
}

/** Persoonlijke melding (bijvoorbeeld: je achtergrond is klaar). */
/** @param {any} db @param {string | null | undefined} gebruiker @param {{ soort: string, titel: string, tekst?: string, link?: string | null }} m */
export async function meld(db, gebruiker, { soort, titel, tekst = '', link = null }) {
  if (!gebruiker) return;
  await db.query(`INSERT INTO nz_meldingen (gebruiker, soort, titel, tekst, link) VALUES ($1, $2, $3, $4, $5)`,
    [gebruiker, soort, String(titel).slice(0, 200), String(tekst).slice(0, 1000), link]);
}
