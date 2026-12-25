import Link from 'next/link';
import { FinanceNieuws } from '@/components/finance-nieuws';
import { notFound, redirect } from 'next/navigation';
import { Icoon } from '@/components/iconen';
import { beursNieuws } from '@/lib/beurs';
import { pool } from '@/lib/db';
import type { Kruimel } from '@/lib/kruimels';
import { MARKT } from '@/lib/marktbeeld';
import { nieuwsPunten } from '@/lib/nieuws-punten';
import { financeKoppen } from '../../../../scripts/ai/finance-nieuws.mjs';
import { KoersGrafiek, type Markering } from '@/components/koers-grafiek';
import { KoersKop } from '@/components/koers-kop';
import { Kop } from '@/components/kop';
import { watchlistActie } from '@/app/acties';
import { BENCHMARK_REEKS, eigenInstrumenten, finance, koersen, REEKS_VAN, watchlistVan } from '@/lib/finance';
import type { Instrument } from '@/lib/finance-agenda-types';
import { meet, procent, VENSTER_NAAM, zoneTijd, type Meting, type Venster } from '@/lib/koersmeting';
import { vereisGebruiker } from '@/lib/sessie';
import { datumKort, wanneer } from '@/lib/weergave';

type Params = Promise<{ id: string }>;
type Zoek = Promise<{ bericht?: string; venster?: string; periode?: string; toegevoegd?: string; index?: string }>;

const tijdFmt = (iso: string, tz: string) => new Intl.DateTimeFormat('nl-NL', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));

/** Was het bericht voor, tijdens of na de beursuren (New York, 9:30–16:00)? */
function beursmoment(iso: string, tz: string): string {
  const d = new Date(iso);
  const datum = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
  const dag = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(d);
  if (dag === 'Sat' || dag === 'Sun') return 'in het weekend, buiten beursuren';
  if (d < zoneTijd(datum, '09:30', tz)) return 'vóór de opening';
  if (d < zoneTijd(datum, '16:00', tz)) return 'tijdens beursuren';
  return 'na beurssluiting';
}

export default async function InstrumentPagina({ params, searchParams }: { params: Params; searchParams: Zoek }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const gebruiker = await vereisGebruiker();
  const f = finance();
  // Vast uit de voorbeeldset, of zelf toegevoegd (nz_instrumenten): dan is de reeks het instrument-id.
  const eigen = f.instrumenten.some((i) => i.id === id) ? undefined : (await eigenInstrumenten()).find((e) => e.id === id);
  const inst: Instrument | undefined = f.instrumenten.find((i) => i.id === id)
    ?? (eigen ? { id: eigen.id, naam: eigen.kortenaam, ticker: eigen.ticker ?? undefined, soort: eigen.soort === 'crypto' ? 'crypto' : 'aandeel', valuta: eigen.valuta, beurs: eigen.beurs ?? undefined, tijdzone: eigen.tijdzone ?? (eigen.soort === 'crypto' ? 'UTC' : 'America/New_York') } : undefined);
  if (!inst) notFound();
  // Eén pagina per aandeel: een zelf toegevoegd aandeel of ETF opent dezelfde pagina als via een index.
  if (eigen?.ticker && eigen.bron !== 'coingecko' && (eigen.soort === 'aandeel' || eigen.soort === 'etf')) redirect(`/finance/aandeel/${encodeURIComponent(eigen.ticker.toUpperCase())}${z.toegevoegd ? '?toegevoegd=1' : ''}`);
  const ix = z.index ? MARKT.find((m) => m.reeks === z.index) : undefined;
  const pad: Kruimel[] = [{ naam: 'Finance', href: '/finance' }, ...(ix ? [{ naam: ix.naam, href: `/finance/index/${ix.reeks}` }] : [])];
  const hier = `/finance/${id}${ix ? `?index=${ix.reeks}` : ''}`;
  const scope = { soort: 'instrument' as const, id: inst.id, naam: inst.naam, ticker: inst.ticker };
  const watch = await watchlistVan(gebruiker.id);
  const crypto = inst.soort === 'crypto';
  const vensters: Venster[] = crypto ? ['24u', '7d'] : ['1d', '5d'];
  const venster = vensters.find((v) => v === z.venster) ?? vensters[0];
  const reeks = REEKS_VAN[inst.id] ?? (eigen ? eigen.id : undefined);
  const data = reeks ? await koersen(reeks) : null;
  const bench = BENCHMARK_REEKS[inst.id] ? await koersen(BENCHMARK_REEKS[inst.id].reeks) : null;
  const tz = inst.tijdzone ?? 'UTC';
  const berichten = f.berichten.filter((b) => b.instrument === id).sort((a, b) => a.gepubliceerd.localeCompare(b.gepubliceerd));
  const gekozen = berichten.find((b) => b.id === z.bericht);
  const metingen = new Map<string, Meting>(berichten.map((b) => [b.id, data && data.koersen.length ? meet(data.koersen, b.gepubliceerd, venster, { soort: crypto ? 'crypto' : 'aandeel', tijdzone: tz }) : { beschikbaar: false, reden: 'Geen koersdata.', venster }]));
  const dagen = z.periode === '180' ? 180 : z.periode === '30' ? 30 : 90;
  const link = (extra: Record<string, string | undefined>) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries({ bericht: gekozen?.id, venster, periode: String(dagen), index: ix?.reeks, ...extra })) if (v) s.set(k, v);
    return `/finance/${id}?${s}`;
  };
  const bronNaam = (bid: string) => f.bronnen.find((b) => b.id === bid)?.naam ?? bid;
  const gm = gekozen ? metingen.get(gekozen.id) : undefined;
  // Grafiek: het gekozen deel van de reeks en de nieuwsberichten op hun handelsdag (slot op of vóór publicatie).
  const reeksDeel = data ? data.koersen.slice(-Math.round(dagen * (crypto ? 1 : 0.69))) : [];
  const markeringen: Markering[] = reeksDeel.length ? berichten.flatMap((b) => {
    const d = new Intl.DateTimeFormat('en-CA', { timeZone: crypto ? 'UTC' : tz }).format(new Date(b.gepubliceerd));
    const k = reeksDeel.filter((x) => x.datum <= d).at(-1);
    if (!k) return [];
    const m = metingen.get(b.id);
    return [{ id: b.id, datum: k.datum, slot: k.slot, titel: b.titel, procent: m?.beschikbaar ? `${procent(m.procent)} ${VENSTER_NAAM[m.venster]}` : undefined, href: `${link({ bericht: b.id })}#bericht` }];
  }) : [];
  // Echte koppen uit je bronnen naast de uitgewerkte voorbeelden.
  const [koppen, extern] = await Promise.all([financeKoppen(pool(), scope, dagen).catch(() => []), inst.ticker && !crypto ? beursNieuws(inst.ticker, inst.naam) : Promise.resolve([])]);
  markeringen.push(...nieuwsPunten(reeksDeel, koppen, [...pad, { naam: inst.naam, href: hier }], crypto ? 'UTC' : tz));
  const benchMeting = gekozen && bench?.koersen.length ? meet(bench.koersen, gekozen.gepubliceerd, venster, { soort: 'aandeel', tijdzone: tz }) : undefined;

  return (
    <main className="pagina">
      <Kop pad={pad} titel={inst.naam} sub={[inst.ticker, inst.beurs, inst.valuta].filter(Boolean).join(' · ') || 'Bedrijf zonder beursnotering'} />
      {z.toegevoegd && <p className="gelukt" role="status">Toegevoegd aan je watchlist. De koersen worden voortaan elke paar uur bijgewerkt.</p>}
      {data && data.koersen.length > 0 && <KoersKop koersen={data.koersen} valuta={inst.valuta} crypto={crypto} />}
      <form action={watchlistActie} className="snel-links">
        <input type="hidden" name="instrument" value={inst.id} />
        <input type="hidden" name="terug" value={hier} />
        <button className="chip" name="wat" value={watch.has(inst.id) ? 'stop' : 'volg'} aria-pressed={watch.has(inst.id)}>{watch.has(inst.id) ? '★ In watchlist' : '☆ Volgen'}</button>
      </form>

      {data && data.koersen.length > 0 ? (
        <section className="sectie">
          <div className="werkbalk">
            <div className="schakel" role="group" aria-label="Periode">
              {['30', '90', '180'].map((p) => <Link key={p} href={link({ periode: p })} aria-current={String(dagen) === p ? 'page' : undefined}>{p} dagen</Link>)}
            </div>
            <div className="schakel" role="group" aria-label="Meetvenster">
              {vensters.map((v) => <Link key={v} href={link({ venster: v })} aria-current={v === venster ? 'page' : undefined}>{v === '1d' ? '1 handelsdag' : v === '5d' ? '5 handelsdagen' : v === '24u' ? '24 uur' : '7 dagen'}</Link>)}
            </div>
          </div>
          <KoersGrafiek koersen={reeksDeel} markeringen={markeringen} gekozen={gekozen?.id} valuta={inst.valuta}
            venster={gm?.beschikbaar ? { van: gm.referentie.datum, tot: gm.eind.datum } : undefined} />
          <p className="zacht">Schuif met je vinger over de grafiek voor de koers per dag. Dagelijkse slotkoersen ({crypto ? 'om 00:00 UTC' : `16:00 ${tz === 'America/New_York' ? 'New Yorkse tijd' : tz}`}), bron: {data.bron}{data.bijgewerkt ? `, bijgewerkt ${wanneer(data.bijgewerkt)}` : ''}. Gemarkeerde punten zijn nieuwsberichten.</p>
        </section>
      ) : (
        <section className="sectie leeg">
          <p><strong>Geen koersgrafiek.</strong> {inst.naam} heeft geen beursnotering. Een gemelde waardering is geen koerspunt. Grafiek en koerswijziging komen zodra er betrouwbare koersdata zijn.</p>
        </section>
      )}

      {gekozen && (
        <section className="sectie blok" id="bericht">
          <p className="zacht">{tijdFmt(gekozen.gepubliceerd, tz)}{!crypto && ` · ${beursmoment(gekozen.gepubliceerd, tz)}`}</p>
          <h2><a href={gekozen.url} rel="noopener noreferrer" target="_blank">{gekozen.titel} ↗</a></h2>
          <p className="zacht">{bronNaam(gekozen.bron)}</p>
          {gm && <MetingRegel m={gm} />}
          {gm?.beschikbaar && benchMeting?.beschikbaar && (
            <p className="zacht">Ter vergelijking: {BENCHMARK_REEKS[inst.id].naam} {procent(benchMeting.procent)} in hetzelfde venster.</p>
          )}
          <h3>Wat wist de markt al?</h3>
          <dl className="wist">
            <dt>Eerder bekend</dt>
            <dd>{gekozen.eerderBekend ? <>{gekozen.eerderBekend.tekst}{gekozen.eerderBekend.link && <> <a href={gekozen.eerderBekend.link.url} rel="noopener noreferrer" target="_blank">({bronNaam(gekozen.eerderBekend.link.bron)}, {datumKort(gekozen.eerderBekend.link.datum)})</a></>}</> : 'Geen eerdere publicatie gevonden.'}</dd>
            <dt>Nieuw in dit bericht</dt><dd>{gekozen.nieuw}</dd>
            <dt>Mogelijke invloed</dt><dd>{gekozen.mogelijkeInvloed}</dd>
            <dt>Onzekerheid</dt><dd>{gekozen.onzekerheid}</dd>
          </dl>
          <p className="zacht">Het percentage beschrijft de gemeten beweging na publicatie, niet de oorzaak. Bredere marktbewegingen kunnen meespelen.</p>
        </section>
      )}

      <FinanceNieuws scope={scope} gebruiker={gebruiker.id} terug={hier} pad={[...pad, { naam: inst.naam, href: hier }]} />

      {extern.length > 0 && (
        <section className="sectie">
          <h2>In de financiële pers</h2>
          <ul className="tijdlijn beurs-nieuws">
            {extern.map((n) => <li key={n.url}><a href={n.url} target="_blank" rel="noopener noreferrer">{n.titel} <Icoon naam="extern" grootte={13} /></a><div className="zacht">{n.uitgever} · {wanneer(n.tijd)}</div></li>)}
          </ul>
          <p className="zacht">Via Yahoo Finance (onofficieel); deze artikelen openen bij de uitgever.</p>
        </section>
      )}

      {berichten.length > 0 && <section className="sectie">
        <h2>Nieuwstijdlijn <span className="label label-zacht">Voorbeeld</span></h2>
        {[...berichten].reverse().map((b) => {
          const m = metingen.get(b.id)!;
          return (
            <article key={b.id} className={`kaart${b.id === gekozen?.id ? ' geopend' : ''}`}>
              <p className="kaart-meta"><span>{tijdFmt(b.gepubliceerd, tz)}</span>{!crypto && <span>{beursmoment(b.gepubliceerd, tz)}</span>}<span>{bronNaam(b.bron)}</span></p>
              <h3 className="kaart-titel"><Link href={link({ bericht: b.id })}>{b.titel}</Link></h3>
              <MetingRegel m={m} />
              <p className="nieuw"><strong>Nieuw:</strong> {b.nieuw}</p>
            </article>
          );
        })}
      </section>}
    </main>
  );
}

function MetingRegel({ m }: { m: Meting }) {
  if (!m.beschikbaar) return <p className="zacht">{m.reden}</p>;
  return (
    <p>
      <strong className={m.procent < 0 ? 'daal' : 'stijg'}>{procent(m.procent)} {VENSTER_NAAM[m.venster]}</strong>
      <span className="zacht"> · van {m.referentie.slot.toLocaleString('nl-NL')} ({datumKort(m.referentie.datum)}) naar {m.eind.slot.toLocaleString('nl-NL')} ({datumKort(m.eind.datum)}){m.benadering ? '; benadering op basis van dagkoersen' : ''}</span>
    </p>
  );
}
