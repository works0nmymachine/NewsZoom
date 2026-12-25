import Link from 'next/link';
import { AutoAchtergrondStatus } from '@/components/auto-achtergrond';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Kop } from '@/components/kop';
import { aiBeschikbaar, autoAchtergrond } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { dossierVan } from '@/lib/verhaallijnen';
import type { Item } from '@/lib/inhoud';
import type { Kruimel } from '@/lib/kruimels';
import type { paginaContext } from '@/lib/pagina';
import { basisTekst, samenvattingVan } from '@/lib/samenvatting';
import { kaarten, perDag } from '@/lib/selectie';
import { alineas, datumKort, wanneer, wanneerKort } from '@/lib/weergave';

type Ctx = Awaited<ReturnType<typeof paginaContext>>;

// Groeiend dossier (eigen interesse met verhaallijn): automatisch bijgewerkt door de worker.
const DOSSIER_LAGEN = [
  { id: 'nieuw', naam: 'Nieuwste' },
  { id: 'stand', naam: 'Stand van zaken' },
  { id: 'achtergrond', naam: 'Achtergrond' },
  { id: 'tijdlijn', naam: 'Tijdlijn' },
] as const;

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
export async function InteresseOverzicht({ titel, sub, items, ctx, extra, hier, soort, id, laag: gevraagd, alle, lijn, titelFilter }: {
  titel: string; sub: string; items: Item[]; ctx: Ctx; extra?: React.ReactNode; hier: string;
  soort: 'interesse' | 'onderwerp'; id: string; laag?: string; alle?: boolean; lijn?: number | null; titelFilter?: (titel: string) => boolean;
}) {
  if (lijn) return <GroeiendDossier {...{ titel, sub, items, ctx, extra, hier, laag: gevraagd, alle, lijn, titelFilter }} />;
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

type Opgeslagen = { id: number; titel: string; gepubliceerd: Date; uitgever: string };

/**
 * Eigen interesse als groeiend dossier: alle artikelen die ooit pasten (ook ouder dan een week) en een levend
 * dossier dat de worker automatisch bijwerkt zodra er nieuwe artikelen bijkomen (als AI aan staat).
 */
async function GroeiendDossier({ titel, sub, items, ctx, extra, hier, laag: gevraagd, alle, lijn, titelFilter }: {
  titel: string; sub: string; items: Item[]; ctx: Ctx; extra?: React.ReactNode; hier: string; laag?: string; alle?: boolean; lijn: number; titelFilter?: (titel: string) => boolean;
}) {
  const { gebruiker, regels, inhoud, opties } = ctx;
  const sleutel = `verhaallijn:${lijn}`;
  const [{ dossier, gebeurtenissen, laatsteTaak }, opgeslagen] = await Promise.all([
    dossierVan(sleutel),
    pool().query(
      `SELECT f.id::int, f.titel, f.gepubliceerd, coalesce(u.naam, '') AS uitgever FROM nz_artikel_koppelingen k JOIN nz_feeditems f ON f.id = k.artikel
       JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
       WHERE k.verhaallijn = $1 AND k.status = 'actief' ORDER BY f.gepubliceerd DESC LIMIT 300`, [lijn],
    ).then((r) => r.rows as Opgeslagen[]).catch(() => [] as Opgeslagen[]),
  ]);
  const nu = new Date();
  const feed = items.filter((i) => i.herkomst === 'feed');
  const lijst = kaarten(feed, regels, nu, { ...opties, breed: true, perVerhaal: false }).sort((a, b) => b.nieuwst.localeCompare(a.nieuwst));
  const getoond = alle ? lijst : lijst.slice(0, 15);
  const inBeeld = new Set(feed.map((i) => i.id));
  const eerder = opgeslagen.filter((a) => !inBeeld.has(`feed-${a.id}`) && (!titelFilter || titelFilter(a.titel)));
  const basis = lijst.slice(0, 5).map((k) => k.item.id);
  const s = basis.length ? await samenvattingVan(basis, gebruiker.id) : null;
  const nieuwste = lijst[0]?.item;
  const ai = aiBeschikbaar();
  const beschikbaar = DOSSIER_LAGEN.filter((l) => l.id === 'nieuw' || (l.id === 'stand' && dossier?.overzicht) || (l.id === 'achtergrond' && dossier?.achtergrond) || (l.id === 'tijdlijn' && gebeurtenissen.length));
  const laag = beschikbaar.find((l) => l.id === gevraagd)?.id ?? (dossier?.overzicht ? 'stand' : 'nieuw');
  const pad: Kruimel[] = [{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: titel, href: hier }];
  const met = (q: string) => `${hier}${hier.includes('?') ? '&' : '?'}${q}`;
  const bezig = ai && (laatsteTaak?.status === 'wachtend' || laatsteTaak?.status === 'bezig');

  return (
    <main className="pagina">
      {(s?.bezig || bezig) && <meta httpEquiv="refresh" content="10" />}
      <Kop titel={titel} sub={sub} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }]} />
      {extra}

      <section className="sectie" id="achtergrond">
        <h2>Achtergrond</h2>
        {beschikbaar.length > 1 && (
          <nav className="segmenten segmenten-klein" aria-label="Kies diepgang">
            {beschikbaar.map((l) => <Link key={l.id} href={`${met(`laag=${l.id}`)}#achtergrond`} aria-current={l.id === laag ? 'page' : undefined}>{l.naam}</Link>)}
          </nav>
        )}
        {laag === 'stand' && dossier && <>{alineas(dossier.overzicht).map((a, n) => <p key={n}>{a}</p>)}{dossier.onzeker && <p className="zacht"><strong>Onzeker:</strong> {dossier.onzeker}</p>}</>}
        {laag === 'achtergrond' && dossier && alineas(dossier.achtergrond).map((a, n) => <p key={n}>{a}</p>)}
        {laag === 'tijdlijn' && (
          <ol className="tijdlijn">{[...gebeurtenissen].reverse().map((g) => (
            <li key={g.id}><span className="zacht">{datumKort(g.datum)}</span> <strong>{g.titel}</strong>{g.tekst ? <div className="zacht">{g.tekst}</div> : null}</li>
          ))}</ol>
        )}
        {laag === 'nieuw' && (!basis.length ? <p className="leeg">Deze week nog geen nieuwe artikelen.</p>
          : s?.samenvatting ? <div aria-live="polite">
            <p>{s.samenvatting.tekst}</p>
            <p className="zacht">Korte samenvatting door AI uit {basis.length === 1 ? 'het nieuwste artikel' : `de ${basis.length} nieuwste artikelen`}, {basisTekst(s.samenvatting.basis)}.</p>
          </div> : <div aria-live="polite">
            {nieuwste && <p><strong>Nieuwste:</strong> {nieuwste.aiSamenvatting ?? nieuwste.samenvatting ?? nieuwste.titel}</p>}
            {s?.bezig && <p className="zacht">Samenvatting van de {basis.length} nieuwste artikelen wordt gemaakt…</p>}
          </div>)}
        <p className="zacht">
          {dossier ? `Groeiend dossier uit ${opgeslagen.length} artikelen · versie ${dossier.versie} · bijgewerkt ${wanneer(new Date(dossier.bijgewerkt_at).toISOString())}. Wordt automatisch aangevuld bij nieuwe artikelen. Niet gecontroleerd door een redactie.`
            : bezig ? 'Het dossier wordt samengesteld uit de verzamelde artikelen…'
            : ai ? `Het dossier wordt automatisch opgebouwd uit de verzamelde artikelen (${opgeslagen.length})${laatsteTaak?.status === 'mislukt' ? `; laatste poging mislukt: ${laatsteTaak.fout}` : ''}. Staat de AI-functie Dossier uit, dan gebeurt dat niet.`
            : `NewsZoom verzamelt de artikelen (${opgeslagen.length}); samenvattingen en het dossier komen zodra er een taalmodel is ingesteld.`}
          {' '}<Link href={`/dossier/${encodeURIComponent(sleutel)}#verfijnen`}>Dieper graven</Link>
        </p>
      </section>

      {dossier?.betrokkenen && dossier.betrokkenen.length > 0 && (
        <section className="sectie">
          <h2>Betrokken partijen</h2>
          <dl className="partijen">{dossier.betrokkenen.map((p) => <div key={p.naam}><dt>{p.naam}</dt><dd>{p.rol || (p.soort === 'organisatie' ? 'Organisatie' : 'Persoon')}</dd></div>)}</dl>
        </section>
      )}

      <section className="sectie" id="alle">
        <h2>Artikelen <span className="zacht" style={{ fontWeight: 400 }}>({titelFilter ? feed.length + eerder.length : opgeslagen.length || feed.length} verzameld)</span></h2>
        {lijst.length === 0 && eerder.length === 0 && <p className="leeg">Nog niets gevonden. De interesse blijft bewaard; nieuwe berichten worden vanzelf toegevoegd.</p>}
        {perDag(getoond, nu).map((d) => (
          <div key={d.dag}>
            <h3 className="dag-kop">{d.naam}</h3>
            {d.kaarten.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} inhoud={inhoud} regels={regels} toonCategorie pad={pad} />)}
          </div>
        ))}
        {lijst.length > getoond.length && <p><Link className="knop" scroll={false} href={`${met('alle=1')}#alle`}>Meer tonen ({lijst.length - getoond.length})</Link></p>}
        {eerder.length > 0 && <>
          <h3 className="dag-kop">Eerder</h3>
          <ul className="compact-lijst">{(alle ? eerder : eerder.slice(0, 20)).map((a) => (
            <li key={a.id}><Link href={`/bericht/feed-${a.id}?${new URLSearchParams(pad.map((k) => ['k', `${k.naam}|${k.href}`]))}`}>{a.titel}</Link> <span className="zacht">· {a.uitgever} · {wanneerKort(new Date(a.gepubliceerd).toISOString())}</span></li>
          ))}</ul>
          {!alle && eerder.length > 20 && <p><Link className="knop" scroll={false} href={`${met('alle=1')}#alle`}>Alle {eerder.length} eerdere artikelen</Link></p>}
        </>}
      </section>
    </main>
  );
}
