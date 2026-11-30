import Link from 'next/link';
import { watchlistActie } from '@/app/acties';
import { financeInteresseAanpassen } from '@/app/acties-finance';
import { pool } from '@/lib/db';
import { eigenInstrumenten, finance, koersen, REEKS_VAN, watchlistVan } from '@/lib/finance';
import { rendement, procent } from '@/lib/koersmeting';
import { MARKT } from '@/lib/marktbeeld';

type InteresseRij = { sleutel: string; soort: 'index' | 'instrument' | 'fonds'; naam: string; ticker: string | null };
type InstrumentRij = {
  sleutel: string; titel: string; ticker: string | null; href: string;
  watchId: string | null; interesse: InteresseRij | null;
  koers?: string;
};
function pad(i: InteresseRij): string {
  const id = i.sleutel.slice(i.soort.length + 1);
  if (i.soort === 'index') return `/finance/index/${encodeURIComponent(id)}`;
  if (i.soort === 'fonds') return `/finance/aandeel/${encodeURIComponent(id)}`;
  return `/finance/${encodeURIComponent(id)}`;
}

/** Eén volledig overzicht. Watchlist bewaart koersvolging; interesse activeert 3 nieuwsanalyses per dag. */
export async function FinanceMijnInstrumenten({ gebruiker }: { gebruiker: string }) {
  const [watch, extra, interesses] = await Promise.all([
    watchlistVan(gebruiker), eigenInstrumenten(),
    pool().query('SELECT sleutel, soort, naam, ticker FROM nz_finance_interesses WHERE gebruiker = $1 ORDER BY aangemaakt_at', [gebruiker])
      .then((r) => r.rows as InteresseRij[]).catch(() => []),
  ]);
  const voorbeelden = finance().instrumenten;
  const items = new Map<string, InstrumentRij>();
  for (const id of watch) {
    const eigen = extra.find((x) => x.id === id);
    const vast = voorbeelden.find((x) => x.id === id);
    const index = MARKT.find((x) => x.reeks === id);
    const titel = eigen?.kortenaam ?? vast?.naam ?? index?.naam ?? id;
    const ticker = eigen?.ticker ?? vast?.ticker ?? null;
    const href = index ? `/finance/index/${encodeURIComponent(index.reeks)}` : `/finance/${encodeURIComponent(id)}`;
    const sleutel = index ? `index:${index.reeks}` : `instrument:${id}`;
    items.set(sleutel, { sleutel, titel, ticker, href, watchId: id, interesse: null });
  }
  for (const interesse of interesses) {
    // Dezelfde scope krijgt één rij, ongeacht of hij al in een koers-watchlist staat.
    const bestaande = items.get(interesse.sleutel);
    if (bestaande) { bestaande.interesse = interesse; continue; }
    // Aandelen uit Yahoo kunnen als 'fonds:ticker' gevolgd worden en als 'instrument:y-ticker' in de watchlist staan.
    const match = interesse.soort === 'fonds' ? [...items.values()].find((x) =>
      x.ticker?.toLowerCase() === interesse.ticker?.toLowerCase() && !!interesse.ticker) : undefined;
    if (match) { match.interesse = interesse; continue; }
    items.set(interesse.sleutel, {
      sleutel: interesse.sleutel, titel: interesse.naam, ticker: interesse.ticker,
      href: pad(interesse), watchId: null, interesse,
    });
  }
  // Alleen daadwerkelijk bewaarde instrumenten laden; geen onnodige calls voor de volledige voorbeeldset.
  await Promise.all([...items.values()].filter((i) => i.watchId).map(async (i) => {
    try {
      const reeks = REEKS_VAN[i.watchId!] ?? i.watchId!;
      const punten = (await koersen(reeks)).koersen;
      const laatste = punten.at(-1);
      if (!laatste) return;
      const week = rendement(punten, new Date(new Date(laatste.datum).getTime() - 6 * 86400000).toISOString().slice(0, 10), laatste.datum);
      i.koers = `${Number(laatste.slot).toLocaleString('nl-NL', { maximumFractionDigits: 2 })}${week == null ? '' : ` · ${procent(week)} (7d)`}`;
    } catch { /* geen koers? houd opgeslagen instrument gewoon zichtbaar */ }
  }));
  const lijst = [...items.values()].sort((a, b) => Number(!!b.interesse) - Number(!!a.interesse) || a.titel.localeCompare(b.titel, 'nl'));
  return (
    <section className="sectie" id="mijn-instrumenten">
      <div className="sectie-kop">
        <h2>Mijn instrumenten <span className="zacht">({lijst.length})</span></h2>
        <Link className="chip" href="/finance/zoeken">+ Toevoegen</Link>
      </div>
      <p className="zacht">Koersvolging en automatisch gevolgd nieuws op één plek. Nieuwsinteresses worden om 06:00, 12:00 en 18:00 bijgewerkt.</p>
      {!lijst.length ? <p className="leeg">Nog geen instrumenten opgeslagen. Voeg een instrument toe of bewaar een index als interesse.</p> : (
        <ul className="bron-rijen finance-mijn-lijst">
          {lijst.map((i) => <li key={i.sleutel} className="bron-rij finance-mijn-rij">
            <Link href={i.href} className="finance-mijn-naam">
              <strong>{i.titel}</strong>
              {i.ticker && <span className="zacht">{i.ticker}</span>}
              <span className="zacht">{i.watchId ? 'Koersen' : ''}{i.watchId && i.interesse ? ' · ' : ''}{i.interesse ? 'Nieuws 3× per dag' : ''}</span>
              {i.koers && <span className="zacht">Laatste slotkoers: {i.koers}</span>}
            </Link>
            <div className="finance-mijn-acties">
              {i.interesse && <form action={financeInteresseAanpassen}>
                <input type="hidden" name="soort" value={i.interesse.soort}/>
                <input type="hidden" name="id" value={i.interesse.sleutel.slice(i.interesse.soort.length + 1)}/>
                <input type="hidden" name="naam" value={i.interesse.naam}/>
                <input type="hidden" name="ticker" value={i.interesse.ticker ?? ''}/>
                <input type="hidden" name="terug" value="/finance"/>
                <button className="chip" type="submit" name="wat" value="verwijder" title="Automatische nieuwsanalyses uitzetten">★ Nieuws</button>
              </form>}
              {i.watchId && <form action={watchlistActie}>
                <input type="hidden" name="instrument" value={i.watchId}/>
                <input type="hidden" name="terug" value="/finance"/>
                <button className="chip chip-zacht" type="submit" name="wat" value="stop" title="Uit koers-watchlist verwijderen">Koersen ×</button>
              </form>}
            </div>
          </li>)}
        </ul>
      )}
    </section>
  );
}
