'use server';

// Finance: een aandeel, ETF, index of cryptomunt toevoegen aan je watchlist. Koersen worden meteen opgehaald
// en getest; daarna houdt de worker ze bij. Doeladressen liggen vast (Nasdaq, CoinGecko), niets uit de invoer.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { haalInstrument, korteNaam, yahooInfo } from '../../scripts/koersen-ophalen.mjs';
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
  const geldig = ((bron === 'nasdaq' || bron === 'yahoo') && /^[A-Za-z0-9.^=-]{1,20}$/.test(bronId) && soort !== 'crypto') || (bron === 'coingecko' && /^[a-z0-9-]{1,80}$/.test(bronId) && soort === 'crypto');
  if (!geldig || !SOORTEN.includes(soort) || !naam) redirect(`/finance/zoeken?q=${q}&fout=ongeldig`);
  const id = `${bron === 'coingecko' ? 'c' : bron === 'yahoo' ? 'y' : 'n'}-${bronId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 50);
  let koersen: { datum: string; slot: number }[] = [];
  try {
    koersen = await haalInstrument({ bron, bron_id: bronId, soort }, 200);
  } catch {
    koersen = [];
  }
  if (!koersen.length) redirect(`/finance/zoeken?q=${q}&fout=geenkoersen`);
  // Valuta, beurs en tijdzone uit de bron zelf (Yahoo), anders dollar en New York (Nasdaq) of UTC (crypto).
  const info = bron === 'yahoo' ? await yahooInfo(bronId).catch(() => null) : null;
  const valuta = info?.valuta ?? 'USD';
  const tijdzone = info?.tijdzone ?? (bron === 'coingecko' ? 'UTC' : 'America/New_York');
  await pool().query(
    `INSERT INTO nz_instrumenten (id, naam, kortenaam, ticker, soort, bron, bron_id, beurs, toegevoegd_door, valuta, tijdzone) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (id) DO NOTHING`,
    [id, naam, korteNaam(naam), String(form.get('ticker') ?? '').slice(0, 20) || null, soort, bron, bronId, info?.beurs ?? (String(form.get('beurs') ?? '').slice(0, 60) || null), g.id, valuta, tijdzone],
  );
  for (const k of koersen) {
    await pool().query(`INSERT INTO nz_koersen (reeks, datum, slot) VALUES ($1, $2, $3) ON CONFLICT (reeks, datum) DO UPDATE SET slot = EXCLUDED.slot`, [id, k.datum, k.slot]);
  }
  await pool().query(
    `INSERT INTO nz_koersbronnen (reeks, bron, laatste_controle) VALUES ($1, $2, now()) ON CONFLICT (reeks) DO UPDATE SET bron = $2, laatste_controle = now(), laatste_fout = NULL`,
    [id, bron === 'coingecko' ? 'CoinGecko' : bron === 'yahoo' ? 'Yahoo Finance' : 'Nasdaq'],
  );
  await pool().query(`INSERT INTO nz_watchlist (gebruiker, instrument) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [g.id, id]);
  revalidatePath('/finance', 'layout');
  redirect(`/finance/${id}?toegevoegd=1`);
}

/** Scope voor AI-verwerking: gevalideerd, geen client-aangeleverde SQL of externe endpoints. */
function leesFinanceScope(form: FormData) {
  const soort = String(form.get('soort') ?? '');
  const id = String(form.get('id') ?? '');
  const naam = String(form.get('naam') ?? '').trim().slice(0, 150);
  const ticker = String(form.get('ticker') ?? '').trim().slice(0, 20);
  const { scopeSleutel } = requireFinanceSleutel();
  const sleutel = scopeSleutel(soort, id);
  if (!naam || (ticker && !/^[a-z0-9.^=-]{1,20}$/i.test(ticker))) throw new Error('Ongeldige finance-informatie');
  return { soort, id, naam, ticker, sleutel };
}
function requireFinanceSleutel() {
  // ESM-module wordt door de server actions in de async functies geladen.
  return { scopeSleutel: (soort: string, id: string) => {
    if (!['algemeen', 'index', 'instrument', 'fonds'].includes(soort)) throw Error('Onbekende finance-scope');
    const waarde = soort === 'algemeen' ? 'algemeen' : id.toLowerCase();
    if (!/^[a-z0-9.^=-]{1,60}$/.test(waarde)) throw Error('Ongeldige finance-scope');
    return `${soort}:${waarde}`;
  } };
}
const financeTerug = (v: string) => v.startsWith('/finance') && !v.startsWith('//') && !/[\r\n]/.test(v) && v.length < 400 ? v : '/finance';

/** Eenmalig nieuws controleren en alleen bij nieuwe input een AI-opdracht aanmaken. */
export async function financeNieuwsVernieuwen(form: FormData) {
  const g = await vereisGebruiker();
  const scope = leesFinanceScope(form);
  const { financeScopeBijwerken } = await import('../../scripts/ai/finance-nieuws.mjs');
  await financeScopeBijwerken(pool(), scope, { handmatig: true, gebruiker: g.id });
  const terug = financeTerug(String(form.get('terug') ?? '/finance')).split('#')[0];
  revalidatePath(terug.split('?')[0]);
  redirect(`${terug}${terug.includes('?') ? '&' : '?'}finance_vernieuwd=1#finance-nieuws`);
}

/** Een opgeslagen interesse loopt mee met de vaste 06/12/18-rondes; watchlist is onafhankelijk. */
export async function financeInteresseAanpassen(form: FormData) {
  const g = await vereisGebruiker();
  const scope = leesFinanceScope(form);
  if (scope.soort === 'algemeen') throw new Error('Het algemene marktbeeld wordt al automatisch verwerkt');
  if (form.get('wat') === 'verwijder') {
    await pool().query('DELETE FROM nz_finance_interesses WHERE gebruiker = $1 AND sleutel = $2', [g.id, scope.sleutel]);
  } else {
    await pool().query(`INSERT INTO nz_finance_interesses (gebruiker, sleutel, naam, soort, ticker)
      SELECT $1, $2, $3, $4, $5 WHERE
      (SELECT count(*) FROM nz_finance_interesses WHERE gebruiker = $1) < 30
      ON CONFLICT (gebruiker, sleutel) DO UPDATE SET naam = EXCLUDED.naam, ticker = EXCLUDED.ticker`,
      [g.id, scope.sleutel, scope.naam, scope.soort, scope.ticker || null]);
  }
  const terug = financeTerug(String(form.get('terug') ?? '/finance')).split('#')[0];
  revalidatePath(terug.split('?')[0]);
  redirect(`${terug}${terug.includes('?') ? '&' : '?'}finance_interesse=1#finance-nieuws`);
}
