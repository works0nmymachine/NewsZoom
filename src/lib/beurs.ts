// Koersen en nieuws per aandeel op aanvraag, voor de index- en aandeelpagina's in Finance.
// Bron: Yahoo Finance (onofficieel, zonder garantie). Kort bewaard in het geheugen, zodat een pagina niet bij
// elke weergave tientallen verzoeken doet. Valt Yahoo weg, dan tonen de pagina's dat in plaats van oude cijfers.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Koers } from '@/lib/koersmeting';

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.5)' };
const geheugen = new Map<string, { tot: number; waarde: unknown }>();
async function bewaard<T>(sleutel: string, minuten: number, maak: () => Promise<T>): Promise<T> {
  const nu = Date.now();
  const hit = geheugen.get(sleutel);
  if (hit && hit.tot > nu) return hit.waarde as T;
  const waarde = await maak();
  if (geheugen.size > 500) geheugen.clear();
  geheugen.set(sleutel, { tot: nu + minuten * 60_000, waarde });
  return waarde;
}

export const geldigeTicker = (t: string) => /^[A-Za-z0-9.^=-]{1,20}$/.test(t);

export type Fonds = { ticker: string; naam: string };
export type IndexSamenstelling = { bron: string; grootste: boolean; fondsen: Fonds[] };

/** Samenstelling uit data/indices.json (gemaakt met scripts/indices-samenstelling.mjs). */
export function samenstelling(): { peildatum: string | null; indices: Record<string, IndexSamenstelling> } {
  try {
    const j = JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'indices.json'), 'utf8'));
    return { peildatum: j.peildatum ?? null, indices: j.indices ?? {} };
  } catch {
    return { peildatum: null, indices: {} };
  }
}

export type Stand = { slot: number; vorig: number | null; procent: number | null; datum: string | null };

/** Laatste slotkoers en dagverandering voor een lijst tickers (Yahoo spark, per twintig). */
export async function standen(tickers: string[]): Promise<Map<string, Stand>> {
  const uit = new Map<string, Stand>();
  const geldig = [...new Set(tickers.filter(geldigeTicker))];
  const groepen: string[][] = [];
  for (let i = 0; i < geldig.length; i += 20) groepen.push(geldig.slice(i, i + 20));
  await Promise.all(groepen.map(async (g) => {
    const data = await bewaard(`spark:${g.join(',')}`, 15, async () => {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${encodeURIComponent(g.join(','))}&range=5d&interval=1d`, { headers: UA, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`Yahoo HTTP ${r.status}`);
      return (await r.json()) as Record<string, { timestamp?: number[]; close?: (number | null)[] }>;
    }).catch(() => ({} as Record<string, { timestamp?: number[]; close?: (number | null)[] }>));
    for (const [t, d] of Object.entries(data)) {
      const punten = (d.close ?? []).map((c, n) => ({ c, t: d.timestamp?.[n] })).filter((x): x is { c: number; t: number } => Number.isFinite(x.c) && !!x.t);
      const laatste = punten.at(-1);
      const vorig = punten.at(-2);
      if (laatste) uit.set(t, { slot: laatste.c, vorig: vorig?.c ?? null, procent: vorig ? (laatste.c / vorig.c - 1) * 100 : null, datum: new Date(laatste.t * 1000).toISOString().slice(0, 10) });
    }
  }));
  return uit;
}

export type Aandeel = { ticker: string; naam: string; valuta: string | null; beurs: string | null; tijdzone: string; koersen: Koers[] };

/** Dagkoersen van één jaar en de gegevens van het aandeel (naam, valuta, beurs). */
export async function aandeel(ticker: string): Promise<Aandeel | null> {
  if (!geldigeTicker(ticker)) return null;
  return bewaard(`chart:${ticker}`, 30, async () => {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1y&interval=1d`, { headers: UA, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const res = (await r.json())?.chart?.result?.[0];
    if (!res) return null;
    const m = res.meta ?? {};
    const tz = m.exchangeTimezoneName ?? 'UTC';
    const dag = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    const slot: (number | null)[] = res.indicators?.quote?.[0]?.close ?? [];
    const per = new Map<string, number>();
    (res.timestamp ?? []).forEach((t: number, n: number) => { const s = slot[n]; if (s != null && Number.isFinite(s)) per.set(dag.format(new Date(t * 1000)), Math.round(s * 100) / 100); });
    return {
      ticker, naam: String(m.longName ?? m.shortName ?? ticker), valuta: m.currency ?? null, beurs: m.fullExchangeName ?? null, tijdzone: tz,
      koersen: [...per].map(([datum, s]) => ({ datum, slot: s })).sort((a, b) => a.datum.localeCompare(b.datum)),
    };
  }).catch(() => null);
}

export type BeursNieuws = { titel: string; uitgever: string; url: string; tijd: string };

/** Laatste nieuws over een aandeel uit Yahoo Finance (zoeken op de ticker zonder beursachtervoegsel, anders op naam). */
export async function beursNieuws(ticker: string, naam: string): Promise<BeursNieuws[]> {
  const zoek = async (q: string) => bewaard(`nieuws:${q}`, 20, async () => {
    const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=10`, { headers: UA, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return [];
    const news = ((await r.json())?.news ?? []) as { title?: string; publisher?: string; link?: string; providerPublishTime?: number }[];
    return news.filter((n) => n.title && n.link && /^https:\/\//.test(n.link)).map((n) => ({
      titel: String(n.title), uitgever: String(n.publisher ?? ''), url: String(n.link), tijd: new Date((n.providerPublishTime ?? 0) * 1000).toISOString(),
    }));
  }).catch(() => [] as BeursNieuws[]);
  const basis = ticker.replace(/\.[A-Z]{1,3}$/, '').replace(/-[AB]$/, '');
  const a = await zoek(basis);
  return (a.length ? a : await zoek(naam.split(/[ ,]/)[0])).sort((x, y) => y.tijd.localeCompare(x.tijd)).slice(0, 8);
}
