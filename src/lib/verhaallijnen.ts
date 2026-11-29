import 'server-only';
import { zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';
import { scoreAfbakening, voorlopigeAfbakening } from '../../scripts/nieuws/verhaallijnen.mjs';
import { pool } from './db';

export type Afbakening = { omvat: string[]; uitgesloten: string[]; trefwoorden: string[]; uitsluiten: string[]; entiteiten?: string[]; locaties?: string[]; context?: string };
export type Artikel = { id: number; titel: string; samenvatting: string; url: string; gepubliceerd: string; uitgever: string };

/**
 * Begint direct met volgen: verhaallijn met voorlopige afbakening (concept). De AI-functie Verhaalkoppeling
 * stelt daarna een conceptafbakening op; de lezer slaat de definitieve versie zelf op. Idempotent per verhaal.
 */
export async function maakVerhaallijn(gebruiker: string, a: { titel: string; omschrijving?: string; soort?: 'verhaal' | 'interesse'; ref?: string | null; trefwoorden?: string[]; uitsluiten?: string[] }) {
  const afbakening = { ...voorlopigeAfbakening({ titel: a.titel, omschrijving: a.omschrijving ?? '', trefwoorden: a.trefwoorden ?? [] }), uitsluiten: a.uitsluiten ?? [] };
  const c = await pool().connect();
  let id: number;
  let nieuw: boolean;
  try {
    await c.query('BEGIN');
    const bestaand = a.ref ? await c.query(`SELECT id FROM nz_verhaallijnen WHERE gebruiker = $1 AND verhaal_ref = $2`, [gebruiker, a.ref]) : { rows: [] };
    if (bestaand.rows[0]) {
      id = Number(bestaand.rows[0].id);
      nieuw = false;
    } else {
      const r = await c.query(`INSERT INTO nz_verhaallijnen (gebruiker, titel, omschrijving, soort, verhaal_ref) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [gebruiker, a.titel.slice(0, 200), (a.omschrijving ?? '').slice(0, 1000), a.soort ?? 'verhaal', a.ref ?? null]);
      id = Number(r.rows[0].id);
      nieuw = true;
      await c.query(`INSERT INTO nz_verhaallijn_versies (verhaallijn, versie, afbakening, bron) VALUES ($1, 1, $2, 'voorlopig')`, [id, afbakening]);
      await c.query(`INSERT INTO nz_signalen (gebruiker, soort, scope, doel) VALUES ($1, 'volgen', 'verhaal', $2)`, [gebruiker, a.ref ?? `lijn-${id}`]);
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  if (nieuw) {
    await zetInWachtrij(pool(), { taak: 'matching', sleutel: `afbakening:${id}:v1`, invoer: { soort: 'afbakening', verhaallijn: id }, gebruiker, prioriteit: 2 });
    if (a.ref) await zetInWachtrij(pool(), { taak: 'dossier', sleutel: `bijwerken:verhaallijn:${id}:start`, invoer: { soort: 'bijwerken', sleutel: `verhaallijn:${id}` }, prioriteit: 3 });
  }
  return { id, nieuw };
}

const ARTIKEL = `SELECT f.id, f.titel, f.samenvatting, f.url, f.gepubliceerd, u.naam AS uitgever FROM nz_feeditems f
  JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'`;
const artikel = (r: Record<string, unknown>): Artikel => ({ ...(r as Artikel), id: Number(r.id), gepubliceerd: new Date(r.gepubliceerd as string).toISOString() });

/** Verhaallijn met afbakening, versies en voorbeelden (in en uit) voor de afbakeningseditor. */
export async function lijnDetail(id: number, gebruiker: string) {
  const db = pool();
  const lijn = (await db.query(`SELECT * FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [id, gebruiker])).rows[0];
  if (!lijn) return null;
  const versies = (await db.query(`SELECT versie, afbakening, bron, at FROM nz_verhaallijn_versies WHERE verhaallijn = $1 ORDER BY versie DESC`, [id])).rows;
  const huidig = versies.find((v) => v.versie === lijn.versie) ?? versies[0];
  const n = Number(lijn.voorbeelden_aantal);
  const gekoppeld = (await db.query(`${ARTIKEL} JOIN nz_artikel_koppelingen k ON k.artikel = f.id AND k.verhaallijn = $1
    WHERE k.status = 'actief' ORDER BY f.gepubliceerd DESC LIMIT $2`, [id, n])).rows.map(artikel);
  const afgewezen = (await db.query(`${ARTIKEL} JOIN nz_artikel_koppelingen k ON k.artikel = f.id AND k.verhaallijn = $1
    WHERE k.status = 'afgewezen' ORDER BY k.at DESC LIMIT $2`, [id, n])).rows.map(artikel);
  // Bijna-treffers: zwakke match zonder koppeling. Laat zien wat er nu (nog) buiten valt.
  const recent = (await db.query(`${ARTIKEL} WHERE f.gepubliceerd > now() - interval '7 days'
    AND f.id NOT IN (SELECT artikel FROM nz_artikel_koppelingen WHERE verhaallijn = $1) ORDER BY f.gepubliceerd DESC LIMIT 600`, [id])).rows.map(artikel);
  const bijna = recent.map((a) => ({ a, s: scoreAfbakening(a, huidig?.afbakening) })).filter((x) => x.s >= 1 && x.s < 3).sort((x, y) => y.s - x.s).slice(0, Math.max(0, n - afgewezen.length)).map((x) => x.a);
  const totaal = (await db.query(`SELECT count(*) FILTER (WHERE status = 'actief')::int AS actief FROM nz_artikel_koppelingen WHERE verhaallijn = $1`, [id])).rows[0].actief;
  return {
    lijn: { ...lijn, id: Number(lijn.id) } as { id: number; titel: string; omschrijving: string; soort: string; verhaal_ref: string | null; status: 'concept' | 'opgeslagen'; versie: number; voorbeelden_aantal: number },
    afbakening: (huidig?.afbakening ?? { omvat: [], uitgesloten: [], trefwoorden: [], uitsluiten: [] }) as Afbakening,
    bron: huidig?.bron as 'voorlopig' | 'ai-concept' | 'gebruiker',
    versies: versies as { versie: number; afbakening: Afbakening; bron: string; at: Date }[],
    voorbeeldenIn: gekoppeld, voorbeeldenUit: [...afgewezen.map((a) => ({ ...a, afgewezen: true })), ...bijna.map((a) => ({ ...a, afgewezen: false }))],
    totaal,
  };
}

export type Gebeurtenis = { id: number; datum: string; titel: string; tekst: string; belangrijk: boolean; bewijs: { artikel?: number; url: string; titel: string; bron: string; datum: string }[]; herkomst: string };

/** Dossier uit de database: overzicht, gebeurtenissen, verfijningen. Geen AI-aanroep bij openen. */
export async function dossierVan(sleutel: string) {
  const db = pool();
  try {
    const d = (await db.query(`SELECT * FROM nz_dossiers WHERE sleutel = $1`, [sleutel])).rows[0] ?? null;
    const [gebeurtenissen, verfijningen, taken] = await Promise.all([
      db.query(`SELECT id, to_char(datum, 'YYYY-MM-DD') AS datum, titel, tekst, belangrijk, bewijs, herkomst FROM nz_dossier_gebeurtenissen WHERE dossier = $1 ORDER BY datum, id`, [sleutel]),
      db.query(`SELECT v.*, t.status AS taak_status FROM nz_dossier_verfijningen v LEFT JOIN nz_ai_taken t ON t.id = v.taak_id WHERE v.dossier = $1 ORDER BY v.aangemaakt_at DESC`, [sleutel]),
      db.query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'dossier' AND invoer->>'sleutel' = $1 ORDER BY aangemaakt_at DESC LIMIT 1`, [sleutel]),
    ]);
    return {
      dossier: d as {
        sleutel: string; titel: string; overzicht: string; startdatum: Date | null; onzeker: string; versie: number; bijgewerkt_at: Date; model: string | null;
        achtergrond: string; betrokkenen: { naam: string; rol: string; soort: string }[]; locaties: { naam: string }[];
      } | null,
      gebeurtenissen: gebeurtenissen.rows.map((g) => ({ ...g, id: Number(g.id) })) as Gebeurtenis[],
      verfijningen: verfijningen.rows as { id: number; vraag: string; tekst: string; bronnen: { url: string; titel: string; bron: string }[]; status: string; taak_status: string | null; aangemaakt_at: Date }[],
      laatsteTaak: (taken.rows[0] ?? null) as { status: string; fout: string | null } | null,
    };
  } catch {
    return { dossier: null, gebeurtenissen: [], verfijningen: [], laatsteTaak: null };
  }
}

export type Impact = {
  nieuw: boolean; ernst: 'klein' | 'middel' | 'groot'; wat_verandert: string; voor_wie: string; onzeker: string; vergeleken_met: { datum: string; titel: string }[]; model: string | null; at: Date;
  wat_nieuw?: string; wat_gelijk?: string; waarom?: string; verandert_beeld?: boolean | null;
};

/** Impactanalyse van één artikel tegen een dossier, plus de status van een lopende aanvraag. */
export async function impactVan(ref: string, dossier: string): Promise<{ impact: Impact | null; taak: { status: string; fout: string | null } | null }> {
  try {
    const [i, t] = await Promise.all([
      pool().query(`SELECT * FROM nz_artikel_impact WHERE artikel_ref = $1 AND dossier = $2`, [ref, dossier]),
      pool().query(`SELECT status, fout, uitvoer FROM nz_ai_taken WHERE taak = 'dossier' AND sleutel = $1`, [`impact:${dossier}:${ref}`]),
    ]);
    return { impact: i.rows[0] ?? null, taak: t.rows[0] ?? null };
  } catch {
    return { impact: null, taak: null };
  }
}
