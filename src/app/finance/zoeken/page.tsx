import Link from 'next/link';
import { instrumentToevoegen } from '@/app/acties-finance';
import { Kop } from '@/components/kop';
import { eigenInstrumenten, finance } from '@/lib/finance';
import { vereisGebruiker } from '@/lib/sessie';
import { zoekInstrumenten } from '../../../../scripts/koersen-ophalen.mjs';

export const metadata = { title: 'Instrument toevoegen · NewsZoom' };

const SOORT: Record<string, string> = { aandeel: 'Aandeel', etf: 'ETF', index: 'Index', crypto: 'Crypto' };
const FOUT: Record<string, string> = { ongeldig: 'Dat instrument kon niet worden toegevoegd.', geenkoersen: 'Voor dit instrument kwamen geen koersen binnen; het is niet toegevoegd.' };

/** Zoek een aandeel, ETF, index of cryptomunt en voeg hem toe aan je watchlist. */
export default async function Zoeken({ searchParams }: { searchParams: Promise<{ q?: string; fout?: string }> }) {
  const z = await searchParams;
  await vereisGebruiker();
  const q = (z.q ?? '').trim().slice(0, 40);
  type Gevonden = { bron: string; bron_id: string; ticker: string; naam: string; soort: string; beurs: string | null };
  const [resultaten, eigen] = await Promise.all([q.length >= 2 ? (zoekInstrumenten(q) as Promise<Gevonden[]>) : Promise.resolve([] as Gevonden[]), eigenInstrumenten()]);
  const vast = finance().instrumenten;
  const bestaand = (r: { bron: string; bron_id: string; ticker: string }) =>
    eigen.find((e) => e.bron === r.bron && e.bron_id === r.bron_id)?.id ?? vast.find((v) => v.ticker && v.ticker.toUpperCase() === r.ticker.toUpperCase())?.id;
  return (
    <main className="pagina">
      <Kop titel="Instrument toevoegen" sub="Aandelen, ETF's en indices, ook Europees, en crypto" terug="/finance" />
      <form action="/finance/zoeken" className="zoekregel">
        <input name="q" defaultValue={q} placeholder="AEX, ASML, Apple, Ethereum…" aria-label="Zoeken" enterKeyHint="search" autoFocus />
        <button className="knop knop-klein knop-hoofd">Zoek</button>
      </form>
      {z.fout && <p className="fout" role="alert">{FOUT[z.fout] ?? 'Niet gelukt.'}</p>}
      {q.length >= 2 && resultaten.length === 0 && <p className="leeg">Niets gevonden voor “{q}”. Probeer de ticker (bijvoorbeeld ASML) of de Engelse naam.</p>}
      <ul className="bron-rijen">
        {resultaten.map((r) => {
          const id = bestaand(r);
          return (
            <li key={`${r.bron}:${r.bron_id}`} className="bron-rij">
              <span className="bron-naam" title={r.naam}>{r.ticker} <span className="zacht">· {r.naam}</span></span>
              <span className="bron-aantal">{SOORT[r.soort]}{r.beurs ? ` · ${r.beurs}` : ''}</span>
              {id ? <Link className="chip" href={`/finance/${id}`}>Openen</Link> : (
                <form action={instrumentToevoegen}>
                  {Object.entries({ bron: r.bron, bron_id: r.bron_id, soort: r.soort, naam: r.naam, ticker: r.ticker, beurs: r.beurs ?? '', q }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
                  <button className="chip">Toevoegen</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <p className="zacht">Dagelijkse slotkoersen zonder sleutel: Yahoo Finance voor aandelen, ETF&apos;s en indices wereldwijd (in de valuta van de beurs; .AS = Amsterdam, .DE = Xetra, .PA = Parijs, ^ = index), CoinGecko voor crypto. Yahoo is een onofficiële bron; valt die weg, dan zoekt NewsZoom alleen Amerikaanse noteringen via Nasdaq.</p>
    </main>
  );
}
