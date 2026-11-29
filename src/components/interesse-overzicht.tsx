import Link from 'next/link';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Kop } from '@/components/kop';
import type { Item } from '@/lib/inhoud';
import type { Kruimel } from '@/lib/kruimels';
import type { paginaContext } from '@/lib/pagina';
import { basisTekst, samenvattingVan } from '@/lib/samenvatting';
import { kaarten, reden } from '@/lib/selectie';
import { wanneer } from '@/lib/weergave';

type Ctx = Awaited<ReturnType<typeof paginaContext>>;

/**
 * Eén interesse (zelf ingetypt, of een gevolgd onderwerp) zoals een nieuwsonderwerp: een korte samenvatting van
 * de nieuwste artikelen, achtergrond bij het nieuwste bericht, en de laatste artikelen als kaarten.
 */
export async function InteresseOverzicht({ titel, sub, items, ctx, extra, zoekLink, hier }: {
  titel: string; sub: string; items: Item[]; ctx: Ctx; extra?: React.ReactNode; zoekLink: string; hier: string;
}) {
  const { gebruiker, regels, inhoud, opties } = ctx;
  const feed = items.filter((i) => i.herkomst === 'feed').sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd));
  const lijst = kaarten(feed, regels, new Date(), { ...opties, breed: true }).slice(0, 20);
  // Samenvatting: de vijf nieuwste verschillende onderwerpen (één artikel per kaart).
  const basis = lijst.slice(0, 5).map((k) => k.item.id);
  const s = basis.length ? await samenvattingVan(basis, gebruiker.id) : null;
  const nieuwste = lijst[0]?.item;
  const pad: Kruimel[] = [{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: titel, href: hier }];
  return (
    <main className="pagina">
      {s?.bezig && <meta httpEquiv="refresh" content="6" />}
      <Kop titel={titel} sub={sub} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }]} />
      {extra}

      <section className="sectie bericht-samenvatting" aria-live="polite">
        <h2>Samenvatting</h2>
        {!basis.length ? <p className="leeg">Nog geen artikelen in de afgelopen week. Nieuwe berichten verschijnen hier vanzelf.</p>
          : s?.samenvatting ? <>
            <p>{s.samenvatting.tekst}</p>
            <p className="zacht">Korte samenvatting door AI uit {basis.length === 1 ? 'het nieuwste artikel' : `de ${basis.length} nieuwste artikelen`}, {basisTekst(s.samenvatting.basis)}. Niet gecontroleerd door een redactie.</p>
          </> : <>
            {nieuwste && <p><strong>Nieuwste:</strong> {nieuwste.aiSamenvatting ?? nieuwste.samenvatting ?? nieuwste.titel}</p>}
            {s?.bezig ? <p className="zacht">Samenvatting van de {basis.length} nieuwste artikelen wordt gemaakt…</p>
              : s?.taak?.status === 'mislukt' ? <p className="zacht">Samenvatten lukte niet: {s.taak.fout}</p>
              : !s?.ai ? <p className="zacht">Tekst uit de feed. Een samenvatting van alle artikelen samen kan pas als er een taalmodel is ingesteld.</p> : null}
          </>}
      </section>

      {nieuwste && (
        <p className="snel-links">
          <Link className="chip" href={`/achtergrond/${encodeURIComponent(nieuwste.id)}`}>Achtergrond bij het nieuwste bericht</Link>
          <Link className="chip chip-zacht" href={zoekLink}>Alles zoeken</Link>
        </p>
      )}

      {lijst.length > 0 && (
        <section className="sectie">
          <h2>Laatste artikelen <span className="zacht" style={{ fontWeight: 400 }}>({feed.length} deze week{nieuwste ? `, nieuwste ${wanneer(nieuwste.gepubliceerd)}` : ''})</span></h2>
          {lijst.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} reden={reden(k, inhoud)} inhoud={inhoud} regels={regels} toonCategorie pad={pad} />)}
        </section>
      )}
    </main>
  );
}
