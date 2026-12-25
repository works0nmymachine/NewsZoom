// Finance-samenvattingen: selectie en opslag eerst met logica, AI enkel voor tekst.
// Dezelfde methode wordt door de vaste 06/12/18-rondes en door expliciete handmatige acties gebruikt.
import { financeInhoudHash } from '../../src/lib/finance-inhoud.mjs';
import { kaleTicker, kiesFinanceArtikelen, noemtDirect, scopeSleutel, termenVoor } from '../../src/lib/finance-nieuws.mjs';
import { laadConfig, zetInWachtrij } from './wachtrij.mjs';

export const algemeneScope = { soort: 'algemeen', id: 'algemeen', naam: 'Financieel nieuws', ticker: '' };

const DIRECT_DAGEN = 14;
/**
 * Artikelen bij een finance-scope: alles van de laatste 48 uur dat past, plus voor een bedrijf, fonds of index de
 * koppen die het zelf noemen tot twee weken terug (over de meeste bedrijven is er niet elke dag nieuws).
 */
export async function financeArtikelen(db, scope, maximaal = 12) {
  const zoek = scope.soort === 'algemeen' ? [] : [...termenVoor(scope), kaleTicker(scope.ticker)].filter((t) => t.length >= 3)
    .map((t) => `%${t.replace(/[\\%_]/g, '\\$&')}%`);
  const { rows } = await db.query(`SELECT f.id, f.titel, coalesce(f.samenvatting, '') AS samenvatting,
    f.gepubliceerd, f.url, u.naam AS uitgever, u.id AS uitgever_id, m.gebeurtenis
    FROM nz_feeditems f JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
    LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id
    WHERE (f.gepubliceerd > now() - interval '48 hours'
        OR (cardinality($1::text[]) > 0 AND f.gepubliceerd > now() - make_interval(days => $2) AND f.titel ILIKE ANY($1::text[])))
      AND f.gepubliceerd <= now() AND f.syndicatie_van IS NULL
    ORDER BY f.gepubliceerd DESC LIMIT 2500`, [zoek, DIRECT_DAGEN]);
  const grens = Date.now() - 48 * 3_600_000;
  return kiesFinanceArtikelen(rows.filter((r) => new Date(r.gepubliceerd).getTime() > grens || noemtDirect(r.titel, scope)), scope, maximaal);
}

/** Koppen die het bedrijf of de index noemen, als punten in de koersgrafiek (hooguit drie per dag). */
export async function financeKoppen(db, scope, dagen = 90) {
  const zoek = [...termenVoor(scope), kaleTicker(scope.ticker)].filter((t) => t.length >= 3).map((t) => `%${t.replace(/[\\%_]/g, '\\$&')}%`);
  if (!zoek.length) return [];
  const { rows } = await db.query(`SELECT f.id, f.titel, f.gepubliceerd FROM nz_feeditems f JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
    WHERE f.gepubliceerd > now() - make_interval(days => $2) AND f.gepubliceerd <= now() AND f.syndicatie_van IS NULL AND f.titel ILIKE ANY($1::text[])
    ORDER BY f.gepubliceerd DESC LIMIT 400`, [zoek, dagen]);
  const perDag = new Map();
  return rows.filter((r) => noemtDirect(r.titel, scope)).filter((r) => {
    const d = new Date(r.gepubliceerd).toISOString().slice(0, 10);
    perDag.set(d, (perDag.get(d) ?? 0) + 1);
    return perDag.get(d) <= 3;
  });
}

/** @param {any} db @param {{soort:string,id:string,naam:string,ticker?:string,synoniemen?:string[]}} scope @param {{handmatig?:boolean,gebruiker?:string|null}} [opties] */
export async function financeScopeBijwerken(db, scope, { handmatig = false, gebruiker = null } = {}) {
  const sleutel = scopeSleutel(scope.soort, scope.id);
  const items = await financeArtikelen(db, scope);
  const ids = items.map((x) => Number(x.id));
  const inhoudHash = financeInhoudHash(items);
  const bestaande = (await db.query('SELECT inhoud_hash, artikelen, samenvatting FROM nz_finance_nieuws WHERE sleutel = $1', [sleutel])).rows[0];
  const gewijzigd = bestaande?.inhoud_hash !== inhoudHash;
  await db.query(`INSERT INTO nz_finance_nieuws (sleutel, soort, naam, artikelen, inhoud_hash)
    VALUES ($1, $2, $3, $4::bigint[], $5) ON CONFLICT (sleutel) DO UPDATE SET
      naam = EXCLUDED.naam, artikelen = EXCLUDED.artikelen, inhoud_hash=EXCLUDED.inhoud_hash,
      bijgewerkt_at = now(),
      samenvatting = CASE WHEN nz_finance_nieuws.inhoud_hash = EXCLUDED.inhoud_hash
        THEN nz_finance_nieuws.samenvatting ELSE NULL END,
      samengevat_at = CASE WHEN nz_finance_nieuws.inhoud_hash = EXCLUDED.inhoud_hash
        THEN nz_finance_nieuws.samengevat_at ELSE NULL END`,
    [sleutel, scope.soort, scope.naam, ids, inhoudHash]);
  if (!ids.length || (!gewijzigd && bestaande?.samenvatting && !handmatig)) return { sleutel, aantal: ids.length, ai: false };
  const cfg = await laadConfig(db, 'samenvatting');
  const key = ({ openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' })[cfg.provider];
  if (!cfg.aan || cfg.modus === 'uit' || !key || !process.env[key]) return { sleutel, aantal: ids.length, ai: false };
  // Geen dubbele AI-aanroep voor ongewijzigde input; ook handmatig betekent 'controleer nieuwe feiten'.
  if (!gewijzigd && bestaande?.samenvatting) return { sleutel, aantal: ids.length, ai: false };
  const taakSleutel = `finance:${sleutel}:${inhoudHash}`;
  const r = await zetInWachtrij(db, {
    taak: 'samenvatting', sleutel: taakSleutel,
    invoer: { finance: { sleutel, soort: scope.soort, naam: scope.naam, artikelen: ids, inhoudHash } },
    gebruiker, prioriteit: handmatig ? 1 : 3, opnieuw: true,
  });
  return { sleutel, aantal: ids.length, ai: true, ingepland: r.nieuw };
}

export async function financeVasteRonde(db) {
  const { rows } = await db.query(`SELECT DISTINCT ON (sleutel) sleutel, naam, soort, ticker, synoniemen
    FROM nz_finance_interesses ORDER BY sleutel, aangemaakt_at DESC`);
  const uit = [];
  for (const scope of [algemeneScope, ...rows.map((r) => ({
    soort: r.soort, id: r.sleutel.slice(r.soort.length + 1), naam: r.naam,
    ticker: r.ticker ?? '', synoniemen: r.synoniemen ?? [],
  }))]) {
    try { uit.push(await financeScopeBijwerken(db, scope)); }
    catch (e) { console.error('financeVasteRonde', scope.id, e); }
  }
  return uit;
}
