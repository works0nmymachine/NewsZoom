import Link from 'next/link';
import { FinanceNieuws } from '@/components/finance-nieuws';
import { notFound } from 'next/navigation';
import { KoersGrafiek } from '@/components/koers-grafiek';
import { KoersKop } from '@/components/koers-kop';
import { Kop } from '@/components/kop';
import { samenstelling, standen } from '@/lib/beurs';
import { koersen } from '@/lib/finance';
import { procent } from '@/lib/koersmeting';
import { MARKT } from '@/lib/marktbeeld';
import { pool } from '@/lib/db';
import { nieuwsPunten } from '@/lib/nieuws-punten';
import { financeKoppen } from '../../../../../scripts/ai/finance-nieuws.mjs';
import { vereisGebruiker } from '@/lib/sessie';
import { datumKort, wanneer } from '@/lib/weergave';

export const metadata = { title: 'Index · NewsZoom' };

const SORTERING = [['index', 'Standaard'], ['stijgers', 'Stijgers'], ['dalers', 'Dalers'], ['naam', 'Naam']] as const;

/** Eén index: koers en grafiek, en de aandelen die erin zitten met hun laatste koers. Tik op een aandeel voor koers en nieuws. */
export default async function IndexPagina({ params, searchParams }: { params: Promise<{ reeks: string }>; searchParams: Promise<{ sort?: string; periode?: string }> }) {
  const [{ reeks }, z] = await Promise.all([params, searchParams]);
  const gebruiker = await vereisGebruiker();
  const m = MARKT.find((x) => x.reeks === reeks);
  if (!m) notFound();
  const [data, { peildatum, indices }] = await Promise.all([koersen(reeks), Promise.resolve(samenstelling())]);
  const ix = indices[reeks];
  const st = ix ? await standen(ix.fondsen.map((f) => f.ticker)) : new Map();
  const sort = SORTERING.find(([k]) => k === z.sort)?.[0] ?? 'index';
  const dagen = z.periode === '30' ? 30 : z.periode === '180' ? 180 : 90;
  const fondsen = [...(ix?.fondsen ?? [])].sort((a, b) => {
    const pa = st.get(a.ticker)?.procent ?? null, pb = st.get(b.ticker)?.procent ?? null;
    if (sort === 'naam') return a.naam.localeCompare(b.naam, 'nl');
    if (sort === 'stijgers') return (pb ?? -999) - (pa ?? -999);
    if (sort === 'dalers') return (pa ?? 999) - (pb ?? 999);
    return 0;
  });
  const metKoers = fondsen.filter((f) => st.has(f.ticker)).length;
  const link = (extra: Record<string, string>) => `/finance/index/${reeks}?${new URLSearchParams({ sort, periode: String(dagen), ...extra })}`;
  const deel = data.koersen.slice(-Math.round(dagen * 0.69));
  const koppen = await financeKoppen(pool(), { soort: 'index', id: reeks, naam: m.naam, ticker: reeks }, dagen).catch(() => []);
  const bedrag = (v: number) => v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <main className="pagina">
      <Kop titel={m.naam} sub={`${m.regio} · index`} pad={[{ naam: 'Finance', href: '/finance' }]} />
      {data.koersen.length > 0 ? <>
        <KoersKop koersen={data.koersen} />
        <div className="werkbalk">
          <div className="schakel" role="group" aria-label="Periode">
            {['30', '90', '180'].map((p) => <Link key={p} href={link({ periode: p })} aria-current={String(dagen) === p ? 'page' : undefined}>{p} dagen</Link>)}
          </div>
        </div>
        <KoersGrafiek koersen={deel} markeringen={nieuwsPunten(deel, koppen, [{ naam: 'Finance', href: '/finance' }, { naam: m.naam, href: `/finance/index/${reeks}` }])} />
        <p className="zacht">Dagelijkse slotkoersen, bron: {data.bron}{data.bijgewerkt ? `, bijgewerkt ${wanneer(data.bijgewerkt)}` : ''}.</p>
      </> : <p className="leeg">Nog geen koersen voor deze index.</p>}

      <FinanceNieuws scope={{ soort: 'index', id: reeks, naam: m.naam, ticker: reeks }} gebruiker={gebruiker.id} terug={`/finance/index/${reeks}`} pad={[{ naam: 'Finance', href: '/finance' }, { naam: m.naam, href: `/finance/index/${reeks}` }]} />

      <section className="sectie">
        <div className="sectie-kop"><h2>Aandelen {ix ? <span className="zacht" style={{ fontWeight: 400 }}>({ix.fondsen.length}{ix.grootste ? ' grootste' : ''})</span> : null}</h2></div>
        {!ix ? <p className="leeg">De samenstelling van deze index is nog niet bekend.</p> : <>
          <nav className="segmenten" aria-label="Sorteren">
            {SORTERING.map(([k, n]) => <Link key={k} href={link({ sort: k })} aria-current={k === sort ? 'page' : undefined}>{n}</Link>)}
          </nav>
          <ul className="bron-rijen fondsen">
            {fondsen.map((f) => {
              const s = st.get(f.ticker);
              return (
                <li key={f.ticker} className="bron-rij">
                  <Link className="fonds-naam" href={`/finance/aandeel/${encodeURIComponent(f.ticker)}?index=${reeks}`}>
                    <span>{f.naam}</span><span className="zacht">{f.ticker}</span>
                  </Link>
                  <span className="fonds-koers">{s ? bedrag(s.slot) : '–'}</span>
                  <span className={`fonds-procent ${s?.procent == null ? 'zacht' : s.procent < 0 ? 'daal' : 'stijg'}`}>{s?.procent != null ? procent(s.procent) : ''}</span>
                </li>
              );
            })}
          </ul>
          <p className="zacht">Koers: laatste slotkoers en de verandering ten opzichte van de dag ervoor (Yahoo Finance, onofficieel){metKoers < fondsen.length ? `; voor ${fondsen.length - metKoers} aandelen nu geen koers` : ''}. Samenstelling: {ix.bron}{peildatum ? `, peildatum ${datumKort(peildatum)}` : ''}; kan afwijken van de actuele samenstelling.</p>
        </>}
      </section>
    </main>
  );
}
