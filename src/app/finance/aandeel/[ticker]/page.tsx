import Link from 'next/link';
import { FinanceNieuws } from '@/components/finance-nieuws';
import { notFound, redirect } from 'next/navigation';
import { watchlistActie } from '@/app/acties';
import { finance } from '@/lib/finance';
import { nieuwsPunten } from '@/lib/nieuws-punten';
import { kernNaam } from '@/lib/finance-nieuws.mjs';
import { financeKoppen } from '../../../../../scripts/ai/finance-nieuws.mjs';
import { instrumentToevoegen } from '@/app/acties-finance';
import { Icoon } from '@/components/iconen';
import { KoersGrafiek } from '@/components/koers-grafiek';
import { KoersKop } from '@/components/koers-kop';
import { Kop } from '@/components/kop';
import { aandeel, beursNieuws, geldigeTicker, samenstelling } from '@/lib/beurs';
import { pool } from '@/lib/db';
import type { Kruimel } from '@/lib/kruimels';
import { MARKT } from '@/lib/marktbeeld';
import { paginaContext } from '@/lib/pagina';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Aandeel · NewsZoom' };


/** Eén aandeel: koers, grafiek en het laatste nieuws (uit je eigen bronnen en uit Yahoo Finance). Koers bovenaan, dan de grafiek met nieuwspunten, dan het nieuws (). */
export default async function AandeelPagina({ params, searchParams }: { params: Promise<{ ticker: string }>; searchParams: Promise<{ index?: string; periode?: string; toegevoegd?: string }> }) {
  const [{ ticker: ruw }, z] = await Promise.all([params, searchParams]);
  const ticker = decodeURIComponent(ruw).toUpperCase();
  if (!geldigeTicker(ticker)) notFound();
  const ixParam = z.index ? `?index=${encodeURIComponent(z.index)}` : '';
  const vast = finance().instrumenten.find((i) => i.ticker === ticker && i.soort !== 'crypto');
  if (vast) redirect(`/finance/${vast.id}${ixParam}`);
  const ctx = await paginaContext();
  const { gebruiker } = ctx;
  const { indices } = samenstelling();
  const ix = z.index ? MARKT.find((m) => m.reeks === z.index) : undefined;
  const uitLijst = Object.values(indices).flatMap((x) => x.fondsen).find((f) => f.ticker === ticker);
  const a = await aandeel(ticker);
  if (!a && !uitLijst) notFound();
  const naam = uitLijst?.naam ?? kernNaam(a?.naam ?? ticker);
  const zoekNaam = kernNaam(uitLijst?.naam ?? a?.naam ?? ticker);
  const scope = { soort: 'fonds' as const, id: ticker, naam: zoekNaam, ticker };
  const dagen = z.periode === '30' ? 30 : z.periode === '180' ? 180 : 90;
  const [extern, watchId, koppen] = await Promise.all([
    beursNieuws(ticker, zoekNaam),
    pool().query(`SELECT i.id FROM nz_watchlist w JOIN nz_instrumenten i ON i.id = w.instrument WHERE w.gebruiker = $1 AND upper(i.ticker) = $2 AND i.soort IN ('aandeel', 'etf') LIMIT 1`, [gebruiker.id, ticker])
      .then((r) => (r.rows[0]?.id as string | undefined) ?? null).catch(() => null),
    financeKoppen(pool(), scope, dagen).catch(() => []),
  ]);
  const pad: Kruimel[] = [{ naam: 'Finance', href: '/finance' }, ...(ix ? [{ naam: ix.naam, href: `/finance/index/${ix.reeks}` }] : [])];
  const hier = `/finance/aandeel/${encodeURIComponent(ticker)}${ix ? `?index=${ix.reeks}` : ''}`;
  const link = (p: string) => `/finance/aandeel/${encodeURIComponent(ticker)}?${new URLSearchParams({ ...(ix ? { index: ix.reeks } : {}), periode: p })}`;

  const deel = (a?.koersen ?? []).slice(-Math.round(dagen * 0.69));

  return (
    <main className="pagina">
      <Kop titel={naam} sub={[ticker, a?.beurs, a?.valuta].filter(Boolean).join(' · ')} pad={pad} />
      {z.toegevoegd && <p className="gelukt" role="status">Toegevoegd aan je watchlist. De koersen worden voortaan elke paar uur bijgewerkt.</p>}
      {deel.length > 0 ? <KoersKop koersen={a!.koersen} valuta={a!.valuta} /> : <p className="leeg">Nu geen koers beschikbaar (Yahoo Finance gaf niets terug).</p>}
      {watchId ? (
        <form action={watchlistActie} className="snel-links">
          <input type="hidden" name="instrument" value={watchId} /><input type="hidden" name="terug" value={hier} />
          <button className="chip" name="wat" value="stop" aria-pressed="true">★ In watchlist</button>
        </form>
      ) : (
        <form action={instrumentToevoegen} className="snel-links">
          <input type="hidden" name="bron" value="yahoo" /><input type="hidden" name="bron_id" value={ticker} /><input type="hidden" name="ticker" value={ticker} />
          <input type="hidden" name="soort" value="aandeel" /><input type="hidden" name="naam" value={a?.naam ?? naam} /><input type="hidden" name="q" value={ticker} />
          <button className="chip">☆ Volgen in watchlist</button>
        </form>
      )}
      {deel.length > 0 && (
        <section className="sectie">
          <div className="schakel" role="group" aria-label="Periode">
            {['30', '90', '180'].map((p) => <Link key={p} href={link(p)} aria-current={String(dagen) === p ? 'page' : undefined}>{p} dagen</Link>)}
          </div>
          <KoersGrafiek koersen={deel} markeringen={nieuwsPunten(deel, koppen, [...pad, { naam, href: hier }], a!.tijdzone)} valuta={a!.valuta ?? undefined} />
          <p className="zacht">Slotkoersen, bron: Yahoo Finance (onofficieel). Punten zijn nieuwskoppen over {zoekNaam}; ze verklaren de koers niet.</p>
        </section>
      )}

      <FinanceNieuws scope={scope} gebruiker={gebruiker.id} terug={hier} pad={[...pad, { naam, href: hier }]} />

      {extern.length > 0 && (
        <section className="sectie">
          <h2>In de financiële pers</h2>
          <ul className="tijdlijn beurs-nieuws">
            {extern.map((n) => (
              <li key={n.url}>
                <a href={n.url} target="_blank" rel="noopener noreferrer">{n.titel} <Icoon naam="extern" grootte={13} /></a>
                <div className="zacht">{n.uitgever} · {wanneer(n.tijd)}</div>
              </li>
            ))}
          </ul>
          <p className="zacht">Via Yahoo Finance (onofficieel); deze artikelen openen bij de uitgever.</p>
        </section>
      )}
    </main>
  );
}
