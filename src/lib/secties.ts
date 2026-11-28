import 'server-only';
import { cache } from 'react';
import { pool } from './db';

export type SectieSoort = 'breaking' | 'volgen' | 'nederland' | 'wereld' | 'lokaal' | 'interesses' | 'eigen';
export type Sectie = {
  id: string; titel: string; soort: SectieSoort; filter: { onderwerpen?: string[]; zoektermen?: string[] };
  volgorde: number; verborgen: boolean; ingeklapt: boolean; aantal: number; ai_instructies: string;
};

/** Standaard: breaking bovenaan (compact), dan Volgen, dan de vaste secties. Vijf berichten per sectie. */
export const STANDAARD_SECTIES: Sectie[] = [
  { id: 'breaking', titel: 'Breaking', soort: 'breaking', filter: {}, volgorde: 0, verborgen: false, ingeklapt: false, aantal: 3, ai_instructies: '' },
  { id: 'volgen', titel: 'Volgen', soort: 'volgen', filter: {}, volgorde: 1, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '' },
  { id: 'nederland', titel: 'Nederland', soort: 'nederland', filter: {}, volgorde: 2, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '' },
  { id: 'wereld', titel: 'Wereld', soort: 'wereld', filter: {}, volgorde: 3, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '' },
  { id: 'interesses', titel: 'Uit je interesses', soort: 'interesses', filter: {}, volgorde: 4, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '' },
  { id: 'lokaal', titel: 'Lokaal', soort: 'lokaal', filter: {}, volgorde: 5, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '' },
  { id: 'techniek', titel: 'Technologie', soort: 'eigen', filter: { onderwerpen: ['techniek'] }, volgorde: 6, verborgen: false, ingeklapt: true, aantal: 5, ai_instructies: '' },
];

/** Secties van de lezer: opgeslagen rijen, aangevuld met standaardsecties die nog geen rij hebben. */
export const sectiesVan = cache(async (gebruiker: string): Promise<Sectie[]> => {
  let rijen: Sectie[] = [];
  try {
    rijen = (await pool().query(`SELECT id, titel, soort, filter, volgorde, verborgen, ingeklapt, aantal, ai_instructies FROM nz_secties WHERE gebruiker = $1`, [gebruiker])).rows;
  } catch { /* migratie nog niet gedraaid */ }
  const uit = [...rijen];
  for (const s of STANDAARD_SECTIES) if (!uit.some((r) => r.id === s.id)) uit.push({ ...s });
  return uit.sort((a, b) => a.volgorde - b.volgorde);
});

/** Snelkoppelingen voor een scherm: berekend uit het gebruik, met stabiele posities (opgeslagen). */
export async function snelkoppelingenVoor(gebruiker: string, scherm: string): Promise<string[]> {
  const { kiesSnelkoppelingen } = await import('./snelkoppelingen');
  try {
    const [gebruik, huidig] = await Promise.all([
      pool().query(`SELECT actie, (score * power(0.5, extract(epoch FROM now() - laatst_at) / (14 * 86400)))::float8 AS score, vastgepind
                    FROM nz_actiegebruik WHERE gebruiker = $1 AND scherm = $2`, [gebruiker, scherm]),
      pool().query(`SELECT acties FROM nz_snelkoppelingen WHERE gebruiker = $1 AND scherm = $2`, [gebruiker, scherm]),
    ]);
    const oud: string[] = huidig.rows[0]?.acties ?? [];
    const nieuw = kiesSnelkoppelingen(gebruik.rows, oud);
    if (nieuw.join() !== oud.join()) {
      await pool().query(`INSERT INTO nz_snelkoppelingen (gebruiker, scherm, acties) VALUES ($1, $2, $3)
                          ON CONFLICT (gebruiker, scherm) DO UPDATE SET acties = EXCLUDED.acties, bijgewerkt_at = now()`, [gebruiker, scherm, nieuw]);
    }
    return nieuw;
  } catch {
    return [];
  }
}
