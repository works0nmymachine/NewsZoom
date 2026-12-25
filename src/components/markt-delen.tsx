import { Suspense } from 'react';
import Link from 'next/link';
import { InstrumentKoers } from '@/components/finance-mijn-instrumenten';
import { eigenInstrumenten, finance } from '@/lib/finance';
import { kernNaam } from '@/lib/finance-nieuws.mjs';
import type { Deel } from '@/lib/interesses';

/**
 * Een markt als interesse: per deelmarkt of speler filteren. Spelers met een beurskoers die je in Finance hebt
 * staan er apart onder; een koers is geen verklaring voor het nieuws.
 */
export async function MarktDelen({ delen, basis, actief }: { delen: (Deel & { aantal: number })[]; basis: string; actief?: string }) {
  const termen = new Set(delen.flatMap((d) => [d.naam, ...d.termen].map((t) => t.toLowerCase())));
  const eigen = (await eigenInstrumenten()).map((e) => ({ id: e.id, naam: e.kortenaam, ticker: e.ticker }));
  const vast = finance().instrumenten.map((i) => ({ id: i.id, naam: i.naam, ticker: i.ticker ?? null }));
  const spelers = [...vast, ...eigen].filter((i) => i.ticker && termen.has(kernNaam(i.naam).toLowerCase()));
  return (
    <section className="sectie" aria-label="Delen van deze markt">
      <nav className="filters-rij" aria-label="Kies een deel">
        <Link className="chip" href={basis} aria-current={!actief ? 'true' : undefined}>Hele markt</Link>
        {delen.map((d) => <Link key={d.naam} className="chip" href={`${basis}?deel=${encodeURIComponent(d.naam)}`} aria-current={actief === d.naam ? 'true' : undefined}>{d.naam} <span className="zacht">{d.aantal}</span></Link>)}
      </nav>
      {spelers.length > 0 && (
        <ul className="bron-rijen">
          {spelers.map((s) => (
            <li key={s.id} className="bron-rij">
              <Link className="bron-naam" href={`/finance/${encodeURIComponent(s.id)}`}>{s.naam} <span className="zacht">{s.ticker}</span></Link>
              <Suspense fallback={null}><InstrumentKoers id={s.id} /></Suspense>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
