'use server';

// Finance: een aandeel, ETF, index of cryptomunt toevoegen aan je watchlist. Koersen worden meteen opgehaald
// en getest; daarna houdt de worker ze bij. Doeladressen liggen vast (Nasdaq, CoinGecko), niets uit de invoer.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { haalInstrument, korteNaam } from '../../scripts/koersen-ophalen.mjs';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';

const SOORTEN = ['aandeel', 'etf', 'index', 'crypto'];

export async function instrumentToevoegen(form: FormData) {
  const g = await vereisGebruiker();
  const bron = String(form.get('bron'));
  const bronId = String(form.get('bron_id') ?? '').trim();
  const soort = String(form.get('soort'));
  const naam = String(form.get('naam') ?? '').trim().slice(0, 200);
  const q = encodeURIComponent(String(form.get('q') ?? ''));
  const geldig = (bron === 'nasdaq' && /^[A-Za-z0-9.^-]{1,15}$/.test(bronId) && soort !== 'crypto') || (bron === 'coingecko' && /^[a-z0-9-]{1,80}$/.test(bronId) && soort === 'crypto');
  if (!geldig || !SOORTEN.includes(soort) || !naam) redirect(`/finance/zoeken?q=${q}&fout=ongeldig`);
  const id = `${bron === 'coingecko' ? 'c' : 'n'}-${bronId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 50);
  let koersen: { datum: string; slot: number }[] = [];
  try {
    koersen = await haalInstrument({ bron, bron_id: bronId, soort }, 200);
  } catch {
    koersen = [];
  }
  if (!koersen.length) redirect(`/finance/zoeken?q=${q}&fout=geenkoersen`);
  await pool().query(
    `INSERT INTO nz_instrumenten (id, naam, kortenaam, ticker, soort, bron, bron_id, beurs, toegevoegd_door) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (id) DO NOTHING`,
    [id, naam, korteNaam(naam), String(form.get('ticker') ?? '').slice(0, 20) || null, soort, bron, bronId, String(form.get('beurs') ?? '').slice(0, 60) || null, g.id],
  );
  for (const k of koersen) {
    await pool().query(`INSERT INTO nz_koersen (reeks, datum, slot) VALUES ($1, $2, $3) ON CONFLICT (reeks, datum) DO UPDATE SET slot = EXCLUDED.slot`, [id, k.datum, k.slot]);
  }
  await pool().query(
    `INSERT INTO nz_koersbronnen (reeks, bron, laatste_controle) VALUES ($1, $2, now()) ON CONFLICT (reeks) DO UPDATE SET bron = $2, laatste_controle = now(), laatste_fout = NULL`,
    [id, bron === 'coingecko' ? 'CoinGecko' : 'Nasdaq'],
  );
  await pool().query(`INSERT INTO nz_watchlist (gebruiker, instrument) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [g.id, id]);
  revalidatePath('/finance', 'layout');
  redirect(`/finance/${id}?toegevoegd=1`);
}
