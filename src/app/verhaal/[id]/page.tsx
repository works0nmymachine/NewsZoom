import Link from 'next/link';
import { eerderBijVerhaal } from '@/lib/feeds';
import { metPad, padUit } from '@/lib/kruimels';
import { notFound } from 'next/navigation';
import { AutoAchtergrondStatus } from '@/components/auto-achtergrond';
import { BerichtKaart } from '@/components/bericht-kaart';
import { ImpactBlok } from '@/components/impact';
import { Kop } from '@/components/kop';
import { VolgKnoppen } from '@/components/volg-knoppen';
import { aiBeschikbaar, alsDossier, autoAchtergrond } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import type { Laag, Link as BronLink } from '@/lib/inhoud-types';
import { paginaContext } from '@/lib/pagina';
import { impactVan } from '@/lib/verhaallijnen';
import { kaarten, perDag } from '@/lib/selectie';
import { alineas, datumKort, wanneer } from '@/lib/weergave';

type Params = Promise<{ id: string }>;
type Zoek = Promise<{ laag?: string; bericht?: string; alle?: string; k?: string | string[] }>;

const LAGEN = [
  { id: 'sinds', naam: 'Sinds je laatste bezoek' },
  { id: 'kort', naam: 'Kort' },
  { id: 'week', naam: 'Deze week' },
  { id: 'maanden', naam: 'Afgelopen maanden' },
  { id: 'begin', naam: 'Vanaf het begin' },
] as const;

export default async function VerhaalPagina({ params, searchParams }: { params: Params; searchParams: Zoek }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const { gebruiker, regels, inhoud } = await paginaContext();
  const verhaal = inhoud.verhalen.get(id);
  if (!verhaal) notFound();

  const berichten = inhoud.items.filter((i) => i.verhaal === id).sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd));
  const geopend = z.bericht ? berichten.find((b) => b.id === z.bericht) : undefined;

  const vorige = await pool().query(`SELECT gelezen_at FROM nz_leesmomenten WHERE gebruiker = $1 AND verhaal = $2`, [gebruiker.id, id]);
  const vorigBezoek: Date | null = vorige.rows[0]?.gelezen_at ?? null;
  await pool().query(
    `INSERT INTO nz_leesmomenten (gebruiker, verhaal) VALUES ($1, $2) ON CONFLICT (gebruiker, verhaal) DO UPDATE SET gelezen_at = now()`,
    [gebruiker.id, id],
  );
  const sindsdien = vorigBezoek ? berichten.filter((b) => new Date(b.gepubliceerd) > vorigBezoek) : [];
  // Zonder handmatig dossier: de automatisch samengestelde achtergrond, als die er is.
  const auto = verhaal.dossier ? null : await autoAchtergrond(`verhaal:${id}`);
  const autoKlaar = auto?.status === 'klaar' && auto.inhoud ? auto.inhoud : null;

  const beschikbaar = LAGEN.filter((l) => (l.id === 'sinds' ? !!vorigBezoek : l.id === 'kort' || !!verhaal.dossier || !!autoKlaar));
  const standaard = 'kort';
  const laag = beschikbaar.find((l) => l.id === z.laag)?.id ?? standaard;
  const d = verhaal.dossier ?? (autoKlaar ? alsDossier(autoKlaar) : undefined);
  const watVerandert = verhaal.watVerandert ?? (autoKlaar?.watVerandert?.tekst ? { ...autoKlaar.watVerandert, bronnen: [] } : undefined);
  const partijen = verhaal.partijen?.length ? verhaal.partijen : autoKlaar?.partijen;
  const inhoudLaag: Laag | null =
    laag === 'kort' ? (d?.kort ?? null)
    : laag === 'week' ? (d?.dezeWeek ?? null)
    : laag === 'maanden' ? (d?.afgelopenMaanden ?? null)
    : laag === 'begin' ? (d?.vanafBegin ?? null) : null;

  const regel = regels.find((r) => r.doelSoort === 'verhaal' && r.doelId === id);
  const basis = `/verhaal/${id}${z.bericht ? `?bericht=${encodeURIComponent(z.bericht)}&` : '?'}`;
  const dossierDatum = berichten.find((b) => b.herkomst === 'voorbeeldset')?.gepubliceerd;
  const nu = new Date();
  const verhaalKaarten = kaarten(berichten, regels, nu, { breed: true, perVerhaal: false }).sort((a, b) => b.nieuwst.localeCompare(a.nieuwst));
  const eerder = await eerderBijVerhaal(id);
  const getoond = z.alle ? verhaalKaarten : verhaalKaarten.slice(0, 15);
  const nieuwereFeed = berichten.filter((b) => b.herkomst === 'feed' && (!dossierDatum || b.gepubliceerd > dossierDatum));
  const actueel = geopend ?? berichten[0];
  const bronNaam = (l: BronLink) => inhoud.bronnen.get(l.bron)?.naam ?? l.bron;
  // Impact van het geopende bericht: tegen het handmatige dossier, of tegen het levende dossier van de verhaallijn.
  const lijn = (await pool().query(`SELECT id, status FROM nz_verhaallijnen WHERE gebruiker = $1 AND verhaal_ref = $2`, [gebruiker.id, id]).catch(() => ({ rows: [] }))).rows[0];
  const dossierSleutel = verhaal.dossier ? `verhaal:${id}` : lijn ? `verhaallijn:${lijn.id}` : null;
  const impact = actueel && dossierSleutel ? await impactVan(actueel.id, dossierSleutel) : null;

  const padHier = [...(padUit(z.k).length ? padUit(z.k) : [{ naam: 'Vandaag', href: '/' }]), { naam: verhaal.titel, href: `/verhaal/${encodeURIComponent(id)}` }];

  return (
    <main className="pagina">
      <Kop titel={verhaal.titel} sub={verhaal.onderwerpen.map((o) => inhoud.onderwerpen.get(o)?.naam ?? o).join(' · ')} pad={padUit(z.k).length ? padUit(z.k) : [{ naam: 'Vandaag', href: '/' }]} />
      <VolgKnoppen id={id} naam={verhaal.titel} huidig={regel?.actie ?? null} />
      <p className="zacht snel-links"><Link href={`/verhalen/${encodeURIComponent(id)}`}>Trefwoorden en onderwerpen van dit verhaal{gebruiker.rol === 'beheerder' ? ' bewerken' : ''}</Link></p>

      {verhaal.correcties && verhaal.correcties.length > 0 && (
        <section className="sectie blok blok-correctie">
          <h2>Aanpassingen in dit dossier</h2>
          {verhaal.correcties.map((c, n) => (
            <div key={n} className="correctie">
              <p><strong>{datumKort(c.datum)}</strong>{c.voorbeeld && <span className="label">Voorbeeld</span>} {c.wordt}</p>
              <details className="bronnen">
                <summary>Eerder en bron</summary>
                <p><span className="zacht">Eerder:</span> {c.was}</p>
                <p className="zacht">Op basis van <a href={c.bron.url} rel="noopener noreferrer" target="_blank">{bronNaam(c.bron)}: {c.bron.titel}</a></p>
              </details>
            </div>
          ))}
        </section>
      )}

      {geopend && (
        <section className="geopend">
          <p className="zacht" style={{ margin: 0 }}>Geopend bericht</p>
          <h2>{geopend.titel}</h2>
          <p className="kaart-meta"><span>{inhoud.bronnen.get(geopend.bron)?.naam}</span><span>{wanneer(geopend.gepubliceerd)}</span></p>
          {(geopend.aiSamenvatting || geopend.samenvatting || geopend.nieuw) && <p>{geopend.aiSamenvatting ?? (geopend.samenvatting || geopend.nieuw)}</p>}
          <p className="snel-links"><Link className="chip" href={`/bericht/${encodeURIComponent(geopend.id)}`}>Samenvatting en bronnen</Link><a className="chip chip-zacht" href={geopend.url} rel="noopener noreferrer" target="_blank">Lees origineel ↗</a></p>
        </section>
      )}

      <section className="sectie" id="achtergrond">
        <h2>Achtergrond</h2>
        {!verhaal.dossier && <AutoAchtergrondStatus a={auto} soort="verhaal" id={id} terug={`${basis}laag=kort#achtergrond`} beschikbaar={aiBeschikbaar()} />}
        <nav className="segmenten segmenten-klein" aria-label="Kies diepgang">
          {beschikbaar.map((l) => <Link key={l.id} href={`${basis}laag=${l.id}#achtergrond`} aria-current={l.id === laag ? 'page' : undefined}>{l.naam}</Link>)}
        </nav>
        {laag === 'sinds' && vorigBezoek && (
          sindsdien.length === 0
            ? <p className="leeg">Niets nieuws sinds je laatste bezoek op {datumKort(vorigBezoek.toISOString())}.</p>
            : <div>
                <p>Sinds je laatste bezoek op {datumKort(vorigBezoek.toISOString())}: {sindsdien.length} {sindsdien.length === 1 ? 'nieuw bericht' : 'nieuwe berichten'}.</p>
                <ul className="tijdlijn">{sindsdien.map((b) => <li key={b.id}><span className="zacht">{wanneer(b.gepubliceerd)}</span> {b.nieuw ?? b.titel}</li>)}</ul>
              </div>
        )}
        {inhoudLaag && <>
          {alineas(inhoudLaag.tekst).map((a, n) => <p key={n}>{a}</p>)}
          <Bronnen links={inhoudLaag.bronnen} naam={bronNaam} />
        </>}
        {laag === 'kort' && !d && (
          <div className="leeg">
            <p>Er is nog geen uitgebreid dossier voor dit verhaal.</p>
            <p><strong>Wel beschikbaar:</strong> de laatste ontwikkeling{verhaal.watVerandert ? ', wat het verandert' : ''} en {berichten.length} {berichten.length === 1 ? 'bericht' : 'berichten'}.</p>
            <p><strong>Ontbreekt nog:</strong> een overzicht van deze week, de afgelopen maanden en het begin. Laat hem hierboven samenstellen.</p>
          </div>
        )}
      </section>

      {geopend && actueel && (
        <details className="blok sectie" id="impact" open={impact?.taak?.status === 'wachtend' || impact?.taak?.status === 'bezig'}>
          <summary><strong>Wat verandert er?</strong> <span className="zacht">dit bericht tegenover het hele verhaal</span></summary>
          {actueel.nieuw && actueel.nieuw !== actueel.samenvatting && <p>{actueel.nieuw}</p>}
          {dossierSleutel
            ? <ImpactBlok impact={impact?.impact ?? null} taak={impact?.taak ?? null} artikel={actueel.id} dossier={dossierSleutel}
                terug={`/verhaal/${id}?bericht=${encodeURIComponent(actueel.id)}#impact`} beschikbaar={aiBeschikbaar()} />
            : <p className="zacht">Er is nog geen dossier om mee te vergelijken. Volg dit verhaal; NewsZoom bouwt dan een dossier op.</p>}
          {watVerandert && <details>
            <summary>Eerdere analyse van het dossier</summary>
            {alineas(watVerandert.tekst).map((a, n) => <p key={n}>{a}</p>)}
            {watVerandert.onzeker && <p><strong>Nog onzeker:</strong> {watVerandert.onzeker}</p>}
            <Bronnen links={watVerandert.bronnen} naam={bronNaam} />
          </details>}
        </details>
      )}
      {lijn && (
        <p className="zacht snel-links">
          <Link href={`/volgen/${lijn.id}`}>Afbakening{lijn.status === 'concept' ? ' (concept)' : ''}</Link>
          <Link href={`/dossier/${encodeURIComponent(`verhaallijn:${lijn.id}`)}`}>Levend dossier</Link>
        </p>
      )}

      {partijen && partijen.length > 0 && (
        <section className="sectie">
          <h2>Betrokken partijen</h2>
          <dl className="partijen">{partijen.map((p) => <div key={p.naam}><dt>{p.naam}</dt><dd>{p.belang}</dd></div>)}</dl>
        </section>
      )}

      <section className="sectie" id="alle">
        <h2>Artikelen <span className="zacht" style={{ fontWeight: 400 }}>({berichten.length}{dossierDatum && nieuwereFeed.length ? `, ${nieuwereFeed.length} na het dossier` : ''})</span></h2>
        {perDag(getoond, nu).map((d) => (
          <div key={d.dag}>
            <h3 className="dag-kop">{d.naam}</h3>
            {d.kaarten.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} inhoud={inhoud} regels={regels} toonVerhaal={false} nieuwSinds={vorigBezoek} pad={padHier} />)}
          </div>
        ))}
        {verhaalKaarten.length > getoond.length && <p><Link className="knop" scroll={false} href={`${basis}alle=1#alle`}>Meer tonen ({verhaalKaarten.length - getoond.length})</Link></p>}
        {berichten.length === 0 && <p className="leeg">Geen berichten van de afgelopen week.</p>}
        {eerder.length > 0 && (
          <details className="blok" open={berichten.length === 0}>
            <summary><strong>Eerder ({eerder.length}{eerder.length === 60 ? '+' : ''})</strong> <span className="zacht">ouder dan een week</span></summary>
            <ul className="tijdlijn">{eerder.map((b) => <li key={b.id}><Link href={metPad(`/bericht/${b.id}`, padHier)}>{b.titel}</Link> <span className="zacht">{b.uitgever} · {datumKort(b.gepubliceerd)}</span></li>)}</ul>
          </details>
        )}
      </section>
    </main>
  );
}

function Bronnen({ links, naam }: { links: BronLink[]; naam: (l: BronLink) => string }) {
  if (!links.length) return null;
  return (
    <details className="bronnen" open>
      <summary>Bronnen ({links.length})</summary>
      <ul>{links.map((l) => <li key={l.url}><a href={l.url} rel="noopener noreferrer" target="_blank">{naam(l)}: {l.titel}</a> <span className="zacht">{datumKort(l.datum)}</span></li>)}</ul>
    </details>
  );
}
