// Een eigen interesse als groeiend dossier: een verhaallijn (soort 'interesse') die blijvend de passende artikelen
// verzamelt. De planner koppelt nieuwe artikelen (zelfde regel als hier) en werkt het levende dossier bij met AI.
import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import type { Samengevoegd } from '@/lib/inhoud';
import { interesseTekst, past, type Interesse } from '@/lib/interesses';
import { maakVerhaallijn } from '@/lib/verhaallijnen';
import { zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';

const feedNr = (id: string) => /^feed-(\d+)$/.exec(id)?.[1];

/**
 * Zorgt dat de interesse een verhaallijn heeft en koppelt de passende artikelen van de afgelopen week die nog niet
 * gekoppeld zijn. Staat er nieuw werk klaar en is er nog geen dossier, dan wordt dat aangevraagd.
 */
export async function interesseLijn(gebruiker: string, it: Interesse & { verhaallijn?: string | number | null }, inhoud: Samengevoegd): Promise<number | null> {
  try {
    let lijn = it.verhaallijn ? Number(it.verhaallijn) : null;
    if (lijn) {
      const bestaat = await pool().query(`SELECT 1 FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [lijn, gebruiker]);
      if (!bestaat.rowCount) lijn = null;
    }
    if (!lijn) {
      const r = await maakVerhaallijn(gebruiker, { titel: it.naam, soort: 'interesse', trefwoorden: it.zoektermen.length ? it.zoektermen : [it.naam], uitsluiten: it.uitsluitingen });
      lijn = r.id;
      await pool().query(`UPDATE nz_interesses SET verhaallijn = $3 WHERE id = $1 AND gebruiker = $2`, [it.id, gebruiker, lijn]);
    }
    if (it.gedempt) return lijn;
    const ids = inhoud.items.filter((i) => i.herkomst === 'feed' && past(interesseTekst(i), it)).map((i) => feedNr(i.id)).filter((x): x is string => !!x);
    let nieuw = 0;
    if (ids.length) {
      const r = await pool().query(
        `INSERT INTO nz_artikel_koppelingen (verhaallijn, artikel, bron, zekerheid) SELECT $1, x::bigint, 'regel', 1 FROM unnest($2::text[]) x ON CONFLICT DO NOTHING`,
        [lijn, ids],
      );
      nieuw = r.rowCount ?? 0;
    }
    if (nieuw > 0 && aiBeschikbaar()) {
      const heeft = await pool().query(`SELECT 1 FROM nz_dossiers WHERE sleutel = $1`, [`verhaallijn:${lijn}`]).catch(() => ({ rowCount: 0 }));
      if (!heeft.rowCount) await zetInWachtrij(pool(), { taak: 'dossier', sleutel: `bijwerken:verhaallijn:${lijn}:start`, invoer: { soort: 'bijwerken', sleutel: `verhaallijn:${lijn}` }, gebruiker, prioriteit: 3 }).catch(() => null);
    }
    return lijn;
  } catch (e) {
    console.error('interesseLijn', e);
    return null;
  }
}

/** Afbakening bijwerken na het aanpassen van zoektermen of uitsluitingen; artikelen die niet meer passen gaan eruit. */
export async function interesseLijnBijwerken(gebruiker: string, it: Interesse & { verhaallijn?: string | number | null }) {
  if (!it.verhaallijn) return;
  const lijn = Number(it.verhaallijn);
  await pool().query(`UPDATE nz_verhaallijnen SET titel = $3 WHERE id = $1 AND gebruiker = $2`, [lijn, gebruiker, it.naam.slice(0, 200)]);
  await pool().query(
    `UPDATE nz_verhaallijn_versies v SET afbakening = v.afbakening || jsonb_build_object('trefwoorden', $2::jsonb, 'uitsluiten', $3::jsonb)
     FROM nz_verhaallijnen l WHERE l.id = $1 AND v.verhaallijn = l.id AND v.versie = l.versie`,
    [lijn, JSON.stringify(it.zoektermen.length ? it.zoektermen : [it.naam]), JSON.stringify(it.uitsluitingen)],
  );
  const { rows } = await pool().query(
    `SELECT k.artikel, f.titel, coalesce(f.samenvatting, '') AS samenvatting, f.bron, coalesce(u.naam, '') AS uitgever
     FROM nz_artikel_koppelingen k JOIN nz_feeditems f ON f.id = k.artikel LEFT JOIN nz_uitgevers u ON u.id = f.uitgever_id
     WHERE k.verhaallijn = $1 AND k.status = 'actief' AND k.bron = 'regel'`, [lijn],
  );
  const weg = rows.filter((r) => !past(interesseTekst({ titel: r.titel, samenvatting: r.samenvatting, uitgever: r.uitgever, bron: r.bron ?? '' }), it)).map((r) => r.artikel);
  if (weg.length) await pool().query(`DELETE FROM nz_artikel_koppelingen WHERE verhaallijn = $1 AND artikel = ANY($2::bigint[]) AND bron = 'regel'`, [lijn, weg]);
}
