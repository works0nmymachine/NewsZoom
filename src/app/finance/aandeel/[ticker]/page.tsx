import Link from 'next/link';
import { FinanceNieuws } from '@/components/finance-nieuws';
import { notFound } from 'next/navigation';
import { instrumentToevoegen } from '@/app/acties-finance';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Icoon } from '@/components/iconen';
import { KoersGrafiek } from '@/components/koers-grafiek';
import { KoersKop } from '@/components/koers-kop';
import { Kop } from '@/components/kop';
import { aandeel, beursNieuws, geldigeTicker, samenstelling } from '@/lib/beurs';
import { pool } from '@/lib/db';
import { patroon } from '@/lib/herkenning';
import type { Kruimel } from '@/lib/kruimels';
import { MARKT } from '@/lib/marktbeeld';
import { paginaContext } from '@/lib/pagina';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Aandeel · NewsZoom' };

// Naam zonder rechtsvorm, om in koppen te zoeken ("ASML Holding N.V." → "ASML").
const kern = (naam: string) => naam.replace(/\b(N\.?V\.?|S\.?A\.?|SE|AG|plc|PLC|Inc\.?|Corp(oration)?\.?|Holding(s)?|Group|Company|Co\.?|Ltd\.?|Limited|& Co\.? KGaA|KGaA)\b/g, '').replace(/[,.]+\s*$/, '').replace(/\s+/g, ' ').trim();

/** Eén aandeel: koers, grafiek en het laatste nieuws (uit je eigen bronnen en uit Yahoo Finance). */
export default async function AandeelPagina({ params, searchParams }: { params: Promise<{ ticker: string }>; searchParams: Promise<{ index?: string; periode?: string }> }) {
  const [{ ticker: ruw }, z] = await Promise.all([params, searchParams]);
  const ticker = decodeURIComponent(ruw).toUpperCase();
  if (!geldigeTicker(ticker)) notFound();
  const ctx = await paginaContext();
  const { gebruiker, inhoud, regels } = ctx;
  const { indices } = samenstelling();
  const ix = z.index ? MARKT.find((m) => m.reeks === z.index) : undefined;
  const uitLijst = Object.values(indices).flatMap((x) => x.fondsen).find((f) => f.ticker === ticker);
  const a = await aandeel(ticker);
  if (!a && !uitLijst) notFound();
  const naam = uitLijst?.naam ?? kern(a?.naam ?? ticker);
  const zoekNaam = kern(uitLijst?.naam ?? a?.naam ?? ticker);
  const [extern, inWatch] = await Promise.all([
    beursNieuws(ticker, zoekNaam),
    pool().query(`SELECT 1 FROM nz_watchlist WHERE gebruiker = $1 AND instrument = $2`, [gebruiker.id, `y-${ticker.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`]).then((r) => r.rowCount! > 0).catch(() => false),
  ]);
  // Eigen bronnen: koppen die de naam (zonder rechtsvorm) of de ticker noemen.
  const termen = [zoekNaam, ...(ticker.replace(/\..*$/, '').length >= 3 ? [ticker.replace(/\..*$/, '')] : [])].filter((t) => t.length >= 3).map(patroon);
  const eigen = inhoud.items.filter((i) => i.herkomst === 'feed' && termen.some((p) => p.test(i.titel))).sort((x, y) => y.gepubliceerd.localeCompare(x.gepubliceerd)).slice(0, 8);
  const pad: Kruimel[] = [{ naam: 'Finance', href: '/finance' }, ...(ix ? [{ naam: ix.naam, href: `/finance/index/${ix.reeks}` }] : [])];
  const hier = `/finance/aandeel/${encodeURIComponent(ticker)}${ix ? `?index=${ix.reeks}` : ''}`;
  const dagen = z.periode === '30' ? 30 : z.periode === '180' ? 180 : 90;
  const link = (p: string) => `/finance/aandeel/${encodeURIComponent(ticker)}?${new URLSearchParams({ ...(ix ? { index: ix.reeks } : {}), periode: p })}`;

  return (
    <main className="pagina">
      <Kop titel={naam} sub={[ticker, a?.beurs, a?.valuta].filter(Boolean).join(' · ')} pad={pad} />
      <FinanceNieuws scope={{ soort: 'fonds', id: ticker, naam, ticker }} gebruiker={gebruiker.id} terug={hier} />
      {a && a.koersen.length > 0 ? <KoersKop koersen={a.koersen} valuta={a.valuta} /> : <p className="leeg">Nu geen koers beschikbaar (Yahoo Finance gaf niets terug).</p>}
      {inWatch ? <p className="snel-links"><span className="chip" aria-pressed="true">★ In je watchlist</span></p> : (
        <form action={instrumentToevoegen} className="snel-links">
          <input type="hidden" name="bron" value="yahoo" /><input type="hidden" name="bron_id" value={ticker} /><input type="hidden" name="ticker" value={ticker} />
          <input type="hidden" name="soort" value="aandeel" /><input type="hidden" name="naam" value={a?.naam ?? naam} /><input type="hidden" name="q" value={ticker} />
          <button className="chip">☆ Volgen in watchlist</button>
        </form>
      )}

      <section className="sectie">
        <h2>Laatste nieuws</h2>
        {eigen.length === 0 && extern.length === 0 && <p className="leeg">Nog geen nieuws gevonden over {naam}.</p>}
        {eigen.map((i) => <BerichtKaart key={i.id} item={i} inhoud={inhoud} regels={regels} toonCategorie pad={[...pad, { naam, href: hier }]} />)}
        {extern.length > 0 && <>
          {eigen.length > 0 && <h3 className="zacht" style={{ fontSize: '0.9rem', margin: '0.75rem 0 0.25rem' }}>Ook in de financiële pers</h3>}
          <ul className="tijdlijn beurs-nieuws">
            {extern.map((n) => (
              <li key={n.url}>
                <a href={n.url} target="_blank" rel="noopener noreferrer">{n.titel} <Icoon naam="extern" grootte={13} /></a>
                <div className="zacht">{n.uitgever} · {wanneer(n.tijd)}</div>
              </li>
            ))}
          </ul>
          <p className="zacht">Via Yahoo Finance (onofficieel); deze artikelen openen bij de uitgever.</p>
        </>}
      </section>

      {a && a.koersen.length > 0 && (
        <section className="sectie">
          <h2>Koers</h2>
          <div className="werkbalk">
            <div className="schakel" role="group" aria-label="Periode">
              {['30', '90', '180'].map((p) => <Link key={p} href={link(p)} aria-current={String(dagen) === p ? 'page' : undefined}>{p} dagen</Link>)}
            </div>
          </div>
          <KoersGrafiek koersen={a.koersen.slice(-Math.round(dagen * 0.69))} markeringen={[]} valuta={a.valuta ?? undefined} />
          <p className="zacht">Dagelijkse slotkoersen ({a.beurs ?? 'beurs onbekend'}), bron: Yahoo Finance (onofficieel).</p>
        </section>
      )}
    </main>
  );
}
