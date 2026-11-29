import Link from 'next/link';
import { AutoAchtergrondStatus } from '@/components/auto-achtergrond';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Kop } from '@/components/kop';
import { aiBeschikbaar, autoAchtergrond } from '@/lib/achtergrond';
import type { Item } from '@/lib/inhoud';
import type { Kruimel } from '@/lib/kruimels';
import type { paginaContext } from '@/lib/pagina';
import { basisTekst, samenvattingVan } from '@/lib/samenvatting';
import { kaarten, perDag } from '@/lib/selectie';
import { alineas, datumKort } from '@/lib/weergave';

type Ctx = Awaited<ReturnType<typeof paginaContext>>;

const LAGEN = [
  { id: 'nieuw', naam: 'Nieuwste' },
  { id: 'kort', naam: 'Kort' },
  { id: 'week', naam: 'Deze week' },
  { id: 'maanden', naam: 'Afgelopen maanden' },
  { id: 'begin', naam: 'Vanaf het begin' },
] as const;

/**
 * Een interesse (zelf ingetypt, gevolgd onderwerp) in dezelfde opzet als een verhaal: achtergrond met diepgang en
 * bronnen, betrokken partijen, en alle artikelen per dag. De achtergrond laat je samenstellen (AI); tot die er is,
 * staat er een korte samenvatting van de nieuwste artikelen.
 */
export async function InteresseOverzicht({ titel, sub, items, ctx, extra, hier, soort, id, laag: gevraagd, alle }: {
  titel: string; sub: string; items: Item[]; ctx: Ctx; extra?: React.ReactNode; hier: string;
  soort: 'interesse' | 'onderwerp'; id: string; laag?: string; alle?: boolean;
}) {
  const { gebruiker, regels, inhoud, opties } = ctx;
  const feed = items.filter((i) => i.herkomst === 'feed').sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd));
  const nu = new Date();
  const lijst = kaarten(feed, regels, nu, { ...opties, breed: true, perVerhaal: false }).sort((a, b) => b.nieuwst.localeCompare(a.nieuwst));
  const getoond = alle ? lijst : lijst.slice(0, 15);
  const basis = lijst.slice(0, 5).map((k) => k.item.id);
  const s = basis.length ? await samenvattingVan(basis, gebruiker.id) : null;
  const nieuwste = lijst[0]?.item;
  const auto = await autoAchtergrond(`${soort}:${id}`);
  const klaar = auto?.status === 'klaar' && auto.inhoud ? auto.inhoud : null;
  const beschikbaar = LAGEN.filter((l) => l.id === 'nieuw' || !!klaar);
  const laag = beschikbaar.find((l) => l.id === gevraagd)?.id ?? (klaar ? 'kort' : 'nieuw');
  const tekstLaag = klaar && laag !== 'nieuw' ? klaar.dossier[laag === 'kort' ? 'kort' : laag === 'week' ? 'dezeWeek' : laag === 'maanden' ? 'afgelopenMaanden' : 'vanafBegin'] : null;
  const pad: Kruimel[] = [{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: titel, href: hier }];
  const met = (q: string) => `${hier}${hier.includes('?') ? '&' : '?'}${q}`;

  return (
    <main className="pagina">
      {(s?.bezig || auto?.status === 'wachtend' || auto?.status === 'bezig') && <meta httpEquiv="refresh" content="8" />}
      <Kop titel={titel} sub={sub} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }]} />
      {extra}

      <section className="sectie" id="achtergrond">
        <h2>Achtergrond</h2>
        <AutoAchtergrondStatus a={auto} soort={soort} id={id} terug={`${met('laag=kort')}#achtergrond`} beschikbaar={aiBeschikbaar() && basis.length > 0} />
        {beschikbaar.length > 1 && (
          <nav className="segmenten segmenten-klein" aria-label="Kies diepgang">
            {beschikbaar.map((l) => <Link key={l.id} href={`${met(`laag=${l.id}`)}#achtergrond`} aria-current={l.id === laag ? 'page' : undefined}>{l.naam}</Link>)}
          </nav>
        )}
        {tekstLaag ? <>
          {alineas(tekstLaag.tekst).map((a, n) => <p key={n}>{a}</p>)}
          {tekstLaag.bronnen.length > 0 && (
            <details className="bronnen" open>
              <summary>Bronnen ({tekstLaag.bronnen.length})</summary>
              <ul>{tekstLaag.bronnen.map((l) => <li key={l.url}><a href={l.url} rel="noopener noreferrer" target="_blank">{l.bron}: {l.titel}</a> <span className="zacht">{datumKort(l.datum)}</span></li>)}</ul>
            </details>
          )}
        </> : !basis.length ? <p className="leeg">Nog geen artikelen in de afgelopen week. Nieuwe berichten verschijnen hier vanzelf.</p>
          : s?.samenvatting ? <div aria-live="polite">
            <p>{s.samenvatting.tekst}</p>
            <p className="zacht">Korte samenvatting door AI uit {basis.length === 1 ? 'het nieuwste artikel' : `de ${basis.length} nieuwste artikelen`}, {basisTekst(s.samenvatting.basis)}. Niet gecontroleerd door een redactie.</p>
          </div> : <div aria-live="polite">
            {nieuwste && <p><strong>Nieuwste:</strong> {nieuwste.aiSamenvatting ?? nieuwste.samenvatting ?? nieuwste.titel}</p>}
            {s?.bezig ? <p className="zacht">Samenvatting van de {basis.length} nieuwste artikelen wordt gemaakt…</p>
              : s?.taak?.status === 'mislukt' ? <p className="zacht">Samenvatten lukte niet: {s.taak.fout}</p>
              : null}
          </div>}
      </section>

      {klaar?.partijen && klaar.partijen.length > 0 && (
        <section className="sectie">
          <h2>Betrokken partijen</h2>
          <dl className="partijen">{klaar.partijen.map((p) => <div key={p.naam}><dt>{p.naam}</dt><dd>{p.belang}</dd></div>)}</dl>
        </section>
      )}

      <section className="sectie" id="alle">
        <h2>Artikelen <span className="zacht" style={{ fontWeight: 400 }}>({feed.length} deze week)</span></h2>
        {lijst.length === 0 && <p className="leeg">Nog niets gevonden. De interesse blijft bewaard; nieuwe berichten verschijnen hier vanzelf.</p>}
        {perDag(getoond, nu).map((d) => (
          <div key={d.dag}>
            <h3 className="dag-kop">{d.naam}</h3>
            {d.kaarten.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} inhoud={inhoud} regels={regels} toonCategorie pad={pad} />)}
          </div>
        ))}
        {lijst.length > getoond.length && <p><Link className="knop" scroll={false} href={`${met('alle=1')}#alle`}>Meer tonen ({lijst.length - getoond.length})</Link></p>}
      </section>
    </main>
  );
}
