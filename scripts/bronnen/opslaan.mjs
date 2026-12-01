// Gekozen koppelingen uit een bronontdekking opslaan als bronnen, met hun bestemmingen. Gedeeld door de
// server-actie (na expliciet Opslaan) en de tests. Nieuwe uitgevers komen in quarantaine, tenzij een
// beheerder direct goedkeurt; de bron synchroniseert wel, maar niets verschijnt tot de uitgever is goedgekeurd.
import { randomUUID } from 'node:crypto';
import { EVENEMENT_CATEGORIEEN } from '../connectors/categorie.mjs';
import { domeinVan } from '../nieuws/normaliseer.mjs';
import { uitgeverVoor } from '../nieuws/poort.mjs';
import { PASSEND } from './routering.mjs';
import { STANDAARD_INTERVAL } from './sync.mjs';

const slug = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const REIKWIJDTE = [['vandaag-lokaal', 'lokaal'], ['vandaag-wereld', 'wereld'], ['vandaag-nederland', 'nederland']];

/**
 * @param {any} db
 * @param {{ ontdekking: { id: number, invoer: { url?: string }, organisatie: any }, keuzes: { kandidaat: any, bestemmingen: string[], categorie?: string, interval?: number }[],
 *   gebruiker: string, goedkeuren?: boolean }} a
 * @returns {Promise<string[]>} ids van de nieuwe bronnen
 */
export async function bewaarKandidaten(db, { ontdekking: o, keuzes, gebruiker, goedkeuren = false }) {
  const ids = [];
  for (const { kandidaat: k, bestemmingen, categorie = '', interval } of keuzes) {
    const url = String(k.config?.url ?? '');
    const homepage = o.invoer?.url && domeinVan(o.invoer.url) === domeinVan(url) ? o.invoer.url : `https://${o.organisatie?.domein ?? domeinVan(url)}`;
    const uitgever = await uitgeverVoor(db, { url: homepage, naam: o.organisatie?.naam || domeinVan(url), land: o.organisatie?.land ?? null, taal: o.organisatie?.taal ?? null, via: 'bron-toevoegen' });
    if (uitgever && goedkeuren && !k.config?.uitgever_per_artikel && uitgever.status !== 'goedgekeurd') {
      await db.query(`UPDATE nz_uitgevers SET status = 'goedgekeurd', besluit_bron = 'beheerder', besluit_door = $2, besluit_at = now() WHERE id = $1`, [uitgever.id, gebruiker]);
    }
    const inhoudtype = PASSEND[k.inhoudtype] ? k.inhoudtype : 'nieuws';
    const bronId = `o-${slug(o.organisatie?.naam || domeinVan(url) || 'bron')}-${slug(k.naam).slice(0, 20)}-${randomUUID().slice(0, 4)}`;
    const minuten = Math.max(1, Math.min(10080, Number(interval) || k.interval || STANDAARD_INTERVAL[inhoudtype]));
    const reikwijdte = REIKWIJDTE.find(([b]) => bestemmingen.includes(b))?.[1] ?? null;
    await db.query(
      `INSERT INTO nz_feedbronnen (id, naam, homepage, feed_url, soort, reikwijdte, onderwerpen, taal, actief, herkomst, toegevoegd_door, connector, config, inhoudtype,
         interval_minuten, volgende_sync_at, uitgever_id, ontdekking_id)
       VALUES ($1, $2, $3, $4, 'journalistiek', $5, '{}', $6, true, 'gebruiker', $7, $8, $9, $10, $11, now(), $12, $13)`,
      [bronId, `${o.organisatie?.naam ? `${o.organisatie.naam}: ` : ''}${k.naam}`.slice(0, 200), homepage, url, reikwijdte, o.organisatie?.taal ?? 'nl', gebruiker, k.connector,
        k.config, inhoudtype, minuten, uitgever?.id ?? null, o.id],
    );
    for (const b of PASSEND[inhoudtype]) {
      const advies = k.aanbevelingen?.find((a) => a.bestemming === b);
      await db.query(
        `INSERT INTO nz_bron_bestemmingen (bron, bestemming, aan, aanbevolen, reden, categorie) VALUES ($1, $2, $3, $4, $5, $6)`,
        [bronId, b, bestemmingen.includes(b), !!advies?.aanbevolen, advies?.reden ?? '', EVENEMENT_CATEGORIEEN.includes(categorie) && b === 'agenda-evenementen' ? categorie : null],
      );
    }
    ids.push(bronId);
  }
  await db.query(`UPDATE nz_bronontdekkingen SET status = 'opgeslagen', bijgewerkt_at = now() WHERE id = $1`, [o.id]);
  return ids;
}
