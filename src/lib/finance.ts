import 'server-only';
import { cache } from 'react';
import { pool } from './db';
import type { Finance } from './finance-agenda-types';
import { leesDataBestand } from './inhoud';
import type { Koers } from './koersmeting';
import { MARKT, weekBeeld, type WeekBeeld } from './marktbeeld';

export function finance(): Finance {
  return leesDataBestand<Finance>('finance.json') ?? { bronnen: [], instrumenten: [], berichten: [] };
}

type KoersBestand = { opgehaald: string; reeksen: Record<string, { bron: string; koersen: Koers[]; fout?: string }> };

/** Dagkoersen uit de database (ingest-worker); zonder database-rijen de momentopname in data/mvp/koersen.json. */
export const koersen = cache(async (reeks: string): Promise<{ koersen: Koers[]; bron: string; bijgewerkt: string | null }> => {
  try {
    const { rows } = await pool().query(`SELECT to_char(datum, 'YYYY-MM-DD') AS datum, slot::float8 AS slot FROM nz_koersen WHERE reeks = $1 ORDER BY datum`, [reeks]);
    if (rows.length) {
      const b = await pool().query(`SELECT bron, laatste_controle FROM nz_koersbronnen WHERE reeks = $1`, [reeks]);
      return { koersen: rows, bron: b.rows[0]?.bron ?? 'onbekend', bijgewerkt: b.rows[0]?.laatste_controle?.toISOString() ?? null };
    }
  } catch { /* tabel ontbreekt: val terug op het bestand */ }
  const f = leesDataBestand<KoersBestand>('koersen.json');
  const r = f?.reeksen[reeks];
  return { koersen: r?.koersen ?? [], bron: r?.bron ?? 'onbekend', bijgewerkt: f?.opgehaald ?? null };
});

export const REEKS_VAN: Record<string, string> = { nvda: 'nvda', btc: 'btc' };
export const BENCHMARK_REEKS: Record<string, { reeks: string; naam: string }> = { nvda: { reeks: 'ndx', naam: 'Nasdaq-100' } };

export async function watchlistVan(gebruiker: string): Promise<Set<string>> {
  const { rows } = await pool().query(`SELECT instrument FROM nz_watchlist WHERE gebruiker = $1`, [gebruiker]);
  return new Set(rows.map((r) => r.instrument));
}

// ---------- Live marktbeeld ----------


export type MarktToelichting = { tekst: string; bijdragers: { naam: string; toelichting: string; bewijs: { artikel: number; titel: string; uitgever: string; url: string }[] }[]; model: string | null; bijgewerkt_at: Date };

/**
 * Weekcijfers uit de slotkoersen, met de AI-toelichting als die er is. Ontbreekt de toelichting voor deze stand
 * (week en laatste handelsdag), dan wordt die één keer aangevraagd als er een taalmodel is.
 */
export async function marktbeeld(nu = new Date()): Promise<{ week: WeekBeeld | null; toelichting: MarktToelichting | null; taak: { status: string; fout: string | null } | null; bijgewerkt: string | null }> {
  const reeksen: Record<string, Koers[]> = {};
  let bijgewerkt: string | null = null;
  // Eén databasequery voor alle marktindices; geen serie van afzonderlijke koers- en bronqueries.
  const reeksenIds=MARKT.map(m=>m.reeks);
  const live=await pool().query(`SELECT k.reeks, to_char(k.datum, 'YYYY-MM-DD') AS datum,
      k.slot::float8 AS slot, b.laatste_controle
    FROM nz_koersen k LEFT JOIN nz_koersbronnen b ON b.reeks=k.reeks
    WHERE k.reeks=ANY($1::text[]) ORDER BY k.reeks,k.datum`,[reeksenIds])
    .then(r=>r.rows).catch(()=>[]);
  const datums=new Map<string,string>();
  for(const rij of live){
    (reeksen[rij.reeks]??=[]).push({datum:rij.datum,slot:rij.slot});
    if(rij.laatste_controle)datums.set(rij.reeks,rij.laatste_controle.toISOString());
  }
  const bestand=leesDataBestand<KoersBestand>('koersen.json');
  for(const reeks of reeksenIds){
    const heeftLive=!!reeksen[reeks]?.length;
    if(!heeftLive)reeksen[reeks]=bestand?.reeksen[reeks]?.koersen??[];
    const d=heeftLive?datums.get(reeks):bestand?.opgehaald;
    if(d&&(!bijgewerkt||d>bijgewerkt))bijgewerkt=d;
  }
  const week = weekBeeld(reeksen, nu);
  if (!week) return { week: null, toelichting: null, taak: null, bijgewerkt };
  const sleutel = `${week.van}:${week.laatste}`;
  const db = pool();
  // Lezen start nooit automatisch nieuw AI-werk. Beide bestaande statussen kunnen parallel worden geladen.
  const [t,taak]=await Promise.all([
    db.query(`SELECT tekst, bijdragers, model, bijgewerkt_at FROM nz_marktbeelden WHERE week_van = $1 ORDER BY (sleutel = $2) DESC, bijgewerkt_at DESC LIMIT 1`,[week.van,sleutel]).then(r=>r.rows[0]??null).catch(()=>null),
    db.query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'onderzoek' AND sleutel = $1`,[`marktbeeld:${sleutel}`]).then(r=>r.rows[0]??null).catch(()=>null),
  ]);
  return { week, toelichting: t, taak, bijgewerkt };
}

// ---------- Eigen instrumenten ----------

export type EigenInstrument = { id: string; naam: string; kortenaam: string; ticker: string | null; soort: 'aandeel' | 'etf' | 'index' | 'crypto'; bron: string; bron_id: string; valuta: string; beurs: string | null; tijdzone: string | null };

export async function eigenInstrumenten(): Promise<EigenInstrument[]> {
  return (await pool().query(`SELECT * FROM nz_instrumenten ORDER BY naam`).catch(() => ({ rows: [] }))).rows;
}
