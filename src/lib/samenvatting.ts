import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { laadConfig, zetInWachtrij } from '../../scripts/ai/wachtrij.mjs';

export type Samenvatting = { tekst: string; basis: string | null };
export type SamenvattingStand = { samenvatting: Samenvatting | null; taak: { status: string; fout: string | null } | null; ai: boolean; bezig: boolean };

const feedNr = (id: string) => /^feed-(\d+)$/.exec(id)?.[1];

/**
 * Korte samenvatting van een groep artikelen (twee of meer: bundel) of van één artikel. Bestaat hij nog niet en staat
 * AI aan, dan wordt hij aangevraagd (wachtrij, hoge prioriteit); de pagina toont intussen dat hij gemaakt wordt.
 */
export async function samenvattingVan(artikelIds: string[], gebruiker: string): Promise<SamenvattingStand> {
  const nrs = [...new Set(artikelIds.map(feedNr).filter((x): x is string => !!x))];
  const ai = aiBeschikbaar();
  const cfg = ai ? await laadConfig(pool(), 'samenvatting').catch(() => null) : null;
  const magAanvragen = !!(ai && cfg?.aan && cfg.modus !== 'uit');
  let samenvatting: Samenvatting | null = null;
  let sleutel: string | null = null;
  if (nrs.length >= 2) {
    const s = nrs.map(Number).sort((a, b) => a - b).join(',');
    sleutel = `bundel:${s}`;
    const rij = (await pool().query(`SELECT samenvatting, basis FROM nz_bundel_samenvattingen WHERE sleutel = $1`, [s]).catch(() => ({ rows: [] }))).rows[0];
    if (rij) samenvatting = { tekst: rij.samenvatting, basis: rij.basis };
    else if (magAanvragen) await zetInWachtrij(pool(), { taak: 'samenvatting', sleutel, invoer: { artikelen: nrs.map((x) => `feed-${x}`) }, gebruiker, prioriteit: 1 }).catch(() => null);
  } else if (nrs.length === 1) {
    sleutel = `feed-${nrs[0]}`;
    const rij = (await pool().query(`SELECT samenvatting, bron->'samenvatting'->>'basis' AS basis FROM nz_artikel_analyse WHERE artikel = $1`, [nrs[0]]).catch(() => ({ rows: [] }))).rows[0];
    if (rij?.samenvatting) samenvatting = { tekst: rij.samenvatting, basis: rij.basis };
    else if (magAanvragen) await zetInWachtrij(pool(), { taak: 'samenvatting', sleutel, invoer: { artikel: sleutel }, gebruiker, prioriteit: 1 }).catch(() => null);
  }
  const taak = sleutel ? (await pool().query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'samenvatting' AND sleutel = $1`, [sleutel]).catch(() => ({ rows: [] }))).rows[0] ?? null : null;
  return { samenvatting, taak, ai, bezig: !samenvatting && (taak?.status === 'wachtend' || taak?.status === 'bezig') };
}

/** Uitleg bij de bron van een samenvatting. */
export const basisTekst = (b: string | null) => (b === 'artikel' ? 'op basis van de artikelen zelf' : b === 'gemengd' ? 'op basis van de artikelen en, waar die niet te lezen waren, de aankondigingen' : 'op basis van de koppen en aankondigingen');
