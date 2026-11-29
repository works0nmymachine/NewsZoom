import Link from 'next/link';
import { FinanceNieuws } from '@/components/finance-nieuws';
import { watchlistActie } from '@/app/acties';
import { Kop } from '@/components/kop';
import { inhoudMetFeeds, versheid } from '@/lib/feeds';
import { eigenInstrumenten, finance, koersen, marktbeeld, REEKS_VAN, watchlistVan } from '@/lib/finance';
import { patroon } from '@/lib/herkenning';
import { procent, rendement } from '@/lib/koersmeting';
import { vereisGebruiker } from '@/lib/sessie';
import { datumKort, wanneer, wanneerKort } from '@/lib/weergave';

/** Trefwoorden om feedberichten bij een instrument te vinden (in de kop). */
const TERMEN: Record<string, string[]> = { nvda: ['Nvidia', 'Jensen Huang'], btc: ['Bitcoin', 'crypto', 'cryptomunt'], databricks: ['Databricks'] };

const geld = (n: number, valuta = 'USD') => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: valuta, maximumFractionDigits: n > 1000 ? 0 : 2 }).format(n);

export default async function FinancePagina() {
  const g = await vereisGebruiker();
  const f = finance();
  const [watch, inhoud, vers, mb, eigen] = await Promise.all([watchlistVan(g.id), inhoudMetFeeds(), versheid(), marktbeeld(), eigenInstrumenten()]);
  // Zelf toegevoegde instrumenten die je volgt, naast de vaste uit de voorbeeldset.
  const mijnEigen = eigen.filter((e) => watch.has(e.id));
  const instrumenten = [...f.instrumenten, ...mijnEigen.map((e) => ({ id: e.id, naam: e.kortenaam, ticker: e.ticker ?? undefined, soort: e.soort === 'crypto' ? 'crypto' as const : 'aandeel' as const, valuta: e.valuta }))];
  const nu = new Date();
  const feedNieuws = instrumenten.map((i) => {
    const r = (TERMEN[i.id] ?? [i.naam]).map(patroon);
    const items = inhoud.items.filter((x) => x.herkomst === 'feed' && r.some((p) => p.test(x.titel)))
      .sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 4);
    return { i, items };
  }).filter((x) => x.items.length);
  const kaarten = await Promise.all(instrumenten.map(async (i) => {
    const reeks = REEKS_VAN[i.id] ?? (mijnEigen.some((e) => e.id === i.id) ? i.id : undefined);
    const k = reeks ? (await koersen(reeks)).koersen : [];
    const laatste = k.at(-1);
    const week = laatste ? rendement(k, new Date(new Date(laatste.datum).getTime() - 6 * 86400000).toISOString().slice(0, 10), laatste.datum) : null;
    return { i, laatste, week };
  }));
  kaarten.sort((a, b) => Number(watch.has(b.i.id)) - Number(watch.has(a.i.id)));
  const r = f.recap;
  // Marktnieuws uit de opgeslagen feeds in de week van het marktbeeld (ook zonder AI zichtbaar).
  const MARKT_RE = /(^|[^\p{L}])(beurs\p{L}*|\p{L}*aandel\p{L}*|wall street|nasdaq|s&p 500|dow jones|stocks?|shares|markets?|chip\p{L}*|halfgeleider\p{L}*|semiconductors?|nvidia|rente\p{L}*|inflatie|inflation|bitcoin|crypto\p{L}*|damrak|aex)($|[^\p{L}])/iu;
  const marktNieuws = mb.week ? inhoud.items.filter((x) => x.herkomst === 'feed' && x.gepubliceerd.slice(0, 10) >= mb.week!.van && x.gepubliceerd.slice(0, 10) <= mb.week!.tot && MARKT_RE.test(x.titel))
    .sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 5) : [];

  return (
    <main className="pagina">
      <Kop titel="Finance" sub="Koersen met het nieuws eromheen" versheid={vers} />
      <FinanceNieuws scope={{ soort: 'algemeen', id: 'algemeen', naam: 'Financieel nieuws' }} gebruiker={g.id} terug="/finance" />

      {mb.week ? (
        <section className="sectie blok">
          <h2>Marktbeeld {datumKort(mb.week.van)} – {datumKort(mb.week.lopend ? mb.week.laatste : mb.week.tot)}{mb.week.lopend && <> <span className="label label-zacht">Week loopt nog</span></>}</h2>
          <table className="tabel">
            <thead><tr><th>Index of sector</th><th className="getal">Koersrendement</th></tr></thead>
            <tbody>
              {mb.week.cijfers.map((c, n) => [
                n === 0 || mb.week!.cijfers[n - 1].regio !== c.regio ? <tr key={`r-${c.regio}`} className="tabel-groep"><th colSpan={2}>{c.regio}</th></tr> : null,
                <tr key={c.reeks}><td><Link href={`/finance/index/${c.reeks}`}>{c.naam}</Link>{c.sector && <> <span className="label label-zacht">Sector</span></>}{(c.noot || c.datum < mb.week!.laatste) && <div className="zacht">{[c.noot, c.datum < mb.week!.laatste ? `koers t/m ${datumKort(c.datum)}` : null].filter(Boolean).join(' · ')}</div>}</td>
                  <td className={`getal ${c.rendement < 0 ? 'daal' : 'stijg'}`}>{procent(c.rendement)}</td></tr>,
              ])}
            </tbody>
          </table>
          {mb.toelichting?.tekst ? <>
            <p>{mb.toelichting.tekst}</p>
            {mb.toelichting.bijdragers.length > 0 && <>
              <h3>Wie verklaarde de beweging?</h3>
              <ul>{mb.toelichting.bijdragers.map((b) => <li key={b.naam}><strong>{b.naam}:</strong> {b.toelichting} {b.bewijs.slice(0, 2).map((x) => <Link key={x.artikel} className="zacht" href={`/bericht/feed-${x.artikel}`}>({x.uitgever}) </Link>)}</li>)}</ul>
            </>}
            <p className="zacht">Toelichting door AI uit opgeslagen nieuws{mb.toelichting.model ? ` (${mb.toelichting.model})` : ''}, {wanneer(new Date(mb.toelichting.bijgewerkt_at).toISOString())}. Niet gecontroleerd door een redactie.</p>
          </> : mb.taak && (mb.taak.status === 'wachtend' || mb.taak.status === 'bezig') ? <p className="zacht">Toelichting wordt geschreven…</p> : null}
          {!mb.toelichting?.tekst && marktNieuws.length > 0 && <>
            <h3>Marktnieuws deze week</h3>
            <ul className="tijdlijn">{marktNieuws.map((x) => <li key={x.id}><Link href={`/bericht/${x.id}`}>{x.titel}</Link> <span className="zacht">{inhoud.bronnen.get(x.bron)?.naam ?? x.bron} · {wanneerKort(x.gepubliceerd)}</span></li>)}</ul>
          </>}
          <p className="zacht">Koersrendement van maandag tot en met {mb.week.lopend ? 'de laatste handelsdag' : 'vrijdag'}, ten opzichte van het slot van de week ervoor. Slotkoersen via Nasdaq en Yahoo Finance{mb.bijgewerkt ? `, opgehaald ${wanneer(mb.bijgewerkt)}` : ''}.</p>
        </section>
      ) : r && (
        <section className="sectie blok">
          <h2>Marktbeeld {datumKort(r.periode.van)} – {datumKort(r.periode.tot)} <span className="label">Voorbeeld</span></h2>
          <p className="voorbeeld">Dit is een voorbeeld van 27 november, met de hand gemaakt. Live cijfers verschijnen zodra de koersen van de indices binnen zijn.</p>
          <table className="tabel">
            <thead><tr><th>Index of sector</th><th className="getal">Koersrendement</th></tr></thead>
            <tbody>
              {r.indices.map((x) => <tr key={x.naam}><td><a href={x.bron.url} rel="noopener noreferrer" target="_blank">{x.naam}</a></td><td className={`getal ${x.rendement < 0 ? 'daal' : 'stijg'}`}>{procent(x.rendement)}</td></tr>)}
              {r.sectoren?.map((x) => <tr key={x.naam}><td><a href={x.bron.url} rel="noopener noreferrer" target="_blank">{x.naam}</a> <span className="label label-zacht">Sector</span></td><td className={`getal ${x.rendement < 0 ? 'daal' : 'stijg'}`}>{procent(x.rendement)}</td></tr>)}
            </tbody>
          </table>
          <p>{r.toelichting}</p>
        </section>
      )}

      <section className="sectie">
        <h2>Watchlist</h2>
        <p className="snel-links"><Link className="chip" href="/finance/zoeken">+ Instrument toevoegen</Link></p>
        <div className="koersen">
          {kaarten.map(({ i, laatste, week }) => (
            <div key={i.id} className="koers">
              <Link href={`/finance/${i.id}`} style={{ textDecoration: 'none' }}>
                <span className="zacht">{i.ticker ?? 'Niet beursgenoteerd'}{watch.has(i.id) ? ' · ★' : ''}</span>
                <strong>{i.naam}</strong>
                {laatste
                  ? <span>{geld(laatste.slot, i.valuta)} {week != null && <span className={week < 0 ? 'daal' : 'stijg'}>{procent(week)} 7 dagen</span>}<br /><span className="zacht">slot {datumKort(laatste.datum)}</span>{nu.getTime() - new Date(laatste.datum).getTime() > 4 * 86_400_000 && <> <span className="label">verouderd</span></>}</span>
                  : <span className="zacht">Geen koersdata</span>}
              </Link>
              <form action={watchlistActie}>
                <input type="hidden" name="instrument" value={i.id} />
                <input type="hidden" name="terug" value="/finance" />
                <button className="chip" name="wat" value={watch.has(i.id) ? 'stop' : 'volg'} aria-pressed={watch.has(i.id)}>{watch.has(i.id) ? '★ In watchlist' : '☆ Volgen'}</button>
              </form>
            </div>
          ))}
        </div>
      </section>

      {feedNieuws.length > 0 && (
        <section className="sectie">
          <h2>Nieuws uit de feeds</h2>
          <p className="zacht">Recente koppen die het bedrijf of de munt noemen. Zonder koersduiding.</p>
          {feedNieuws.map(({ i, items }) => (
            <div key={i.id} className="blok" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ margin: '0 0 0.25rem' }}><Link href={`/finance/${i.id}`}>{i.naam}</Link></h3>
              <ul className="tijdlijn">
                {items.map((x) => (
                  <li key={x.id}><a href={x.url} rel="noopener noreferrer" target="_blank">{x.titel}</a> <span className="zacht">{inhoud.bronnen.get(x.bron)?.naam ?? x.bron} · {wanneerKort(x.gepubliceerd)}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section className="sectie">
        <h2>Duiding uit de voorbeeldset <span className="label label-zacht">Voorbeeld</span></h2>
        <ul className="tijdlijn">
          {[...f.berichten].sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 6).map((b) => (
            <li key={b.id}><span className="zacht">{wanneer(b.gepubliceerd)} · {f.instrumenten.find((i) => i.id === b.instrument)?.naam}</span><br />
              <Link href={`/finance/${b.instrument}?bericht=${b.id}`}>{b.titel}</Link></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
