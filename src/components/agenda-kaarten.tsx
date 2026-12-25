import { perDag, tijdVan, type Voorstelling } from '@/lib/voorstellingen';
import { zonderContact } from '../../scripts/connectors/verkeer-tekst.mjs';
import Link from 'next/link';
import { AgendaKnop } from './agenda-knoppen';
import { KaartMenu } from './kaart-menu';
import type { AgendaItem, VerkeerItem } from '@/lib/agenda-db';
import { STATUS_NAAM } from '@/lib/agenda-filter';
import { agendaBeoordeel, CATEGORIE_ICOON, CATEGORIE_NAAM, reeksSleutel, type AgendaKeuze } from '@/lib/agenda';
import type { EvenementCategorie } from '@/lib/finance-agenda-types';
import { SOORT_NAAM } from '../../scripts/connectors/datex2.mjs';
import { isOv, wegNummers } from '@/lib/verkeer-groepen.mjs';
import { agendaContext } from '@/lib/datumcontext';

/** "vandaag", "morgen", "dit weekend", "nu, nog 3 dagen" … naast de datum. */
export function DatumContext({ start, eind }: { start: string | null; eind?: string | null }) {
  const c = agendaContext(start, eind ?? null);
  if (!c) return null;
  return <span className={`datum-context${c.nu ? ' datum-nu' : ''}`}>{c.tekst}</span>;
}

const dFmt = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'short' });
const tFmt = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });

export function wanneerVan(start: string | null, eind: string | null, heleDag = false): string {
  if (!start) return 'Datum onbekend';
  const s = new Date(start);
  const begin = `${dFmt.format(s)}${heleDag ? '' : ` ${tFmt.format(s)}`}`;
  if (!eind) return begin;
  const e = new Date(eind);
  if (dFmt.format(e) === dFmt.format(s)) return heleDag ? begin : `${begin}–${tFmt.format(e)}`;
  return `${begin} t/m ${dFmt.format(e)}${heleDag ? '' : ` ${tFmt.format(e)}`}`;
}

/** Eén verkeersmelding, compact: status, soort, wegen, tijd, plek en bron. */
/** Titel van een melding: met wegnummer als dat er is, anders met straat en plaats (als die al is opgezocht). */
export function verkeerTitel(v: Pick<VerkeerItem, 'titel' | 'wegen' | 'adres' | 'type' | 'plaats' | 'beschrijving'>): string {
  if(isOv(v))return v.titel;
  const wegen=[...new Set([...v.wegen,...wegNummers(v.titel,v.beschrijving,v.adres)])];
  const plek=v.adres||v.plaats;
  return [wegen.length?wegen.join(' / '):plek||'Weg onbekend',SOORT_NAAM[v.type]??'Verkeersmelding',wegen.length?plek:null].filter(Boolean).join(' · ');
}

export function VerkeerKaart({ v, gevolgd = [], compact = false }: { v: VerkeerItem; gevolgd?: string[]; compact?: boolean }) {
  if (compact) {
    // Op Vandaag: één regel status en tijd, de titel, en een link naar de details in de Agenda.
    return (
      <article className={`kaart verkeer-kaart verkeer-compact status-${v.status} ernst-${v.ernst}`}>
        <p className="evenement-datum">
          <span className={`label verkeer-status-${v.status}`}>{STATUS_NAAM[v.status]}</span>
          {v.wegen.map((w) => <span key={w} className="weg">{w}</span>)}
          {v.status === 'gepland' && <DatumContext start={v.start} eind={v.eind} />}
          <span>{wanneerVan(v.start, v.eind)}</span>
        </p>
        <h3 className="kaart-titel"><Link prefetch={false} href={`/agenda/verkeer/${v.id}`}>{verkeerTitel(v)}</Link></h3>
      </article>
    );
  }
  return (
    <article id={`v${v.id}`} className={`kaart verkeer-kaart status-${v.status} ernst-${v.ernst}`}>
      <p className="evenement-datum">
        <span className={`label verkeer-status-${v.status}`}>{STATUS_NAAM[v.status]}</span>
        {v.wegen.map((w) => <span key={w} className={`weg${gevolgd.includes(w) ? ' weg-gevolgd' : ''}`}>{w}</span>)}
        {(v.status === 'gepland' || v.status === 'actief') && <DatumContext start={v.start} eind={v.eind} />}
        <span>{wanneerVan(v.start, v.eind)}</span>
      </p>
      <h3 className="kaart-titel"><Link prefetch={false} href={`/agenda/verkeer/${v.id}`}>{verkeerTitel(v)}</Link></h3>
      {v.beschrijving && <p className="kaart-samenvatting">{zonderContact(v.beschrijving)}</p>}
      {(v.adres || v.plaats) && <p className="zacht" style={{ margin: '0.1rem 0' }}>Waar: {v.adres || v.plaats}</p>}
      <p className="kaart-meta">
        <span>{SOORT_NAAM[v.type] ?? v.type}</span>
        {v.beheerder && <span>{v.beheerder}</span>}
        {(v.meldingen??1)>1&&<span>{v.meldingen} meldingen gebundeld</span>}
        <span>{v.bron_naam}{v.bronnen > 1 ? ` + ${v.bronnen - 1} andere bron${v.bronnen > 2 ? 'nen' : ''}` : ''}</span>
        <Link prefetch={false} href={`/agenda/verkeer/${v.id}`}>Details en kaart</Link>
      </p>
    </article>
  );
}

/** Volgen en verbergen van een evenement of film, en van het podium. Zelfde keuzes als in Filters → Agenda. */
export function AgendaKeuzeKnoppen({ id, titel, locatie, keuzes, film = false }: { id: number; titel: string; locatie: string | null; keuzes: AgendaKeuze[]; film?: boolean }) {
  const eigen = keuzes.find((k) => k.doelSoort === 'evenement' && k.doelId === String(id))?.actie ?? null;
  const reeks = reeksSleutel(titel);
  const alle = keuzes.find((k) => k.doelSoort === 'reeks' && k.doelId === reeks)?.actie ?? null;
  return <>
    <section className="paneel-sectie">
      <h4>{film ? 'Deze film' : 'Dit evenement'}</h4>
      <div className="knoppenrij">
        <AgendaKnop soort="evenement" id={String(id)} naam={titel} actie="volgen" huidig={eigen} tekst="Volgen" aanTekst="Gevolgd" />
        <AgendaKnop soort="evenement" id={String(id)} naam={titel} actie="verbergen" huidig={eigen} tekst="Verbergen" aanTekst="Verborgen" zacht />
      </div>
      {!film && reeks && <div className="knoppenrij">
        <AgendaKnop soort="reeks" id={reeks} naam={`alle edities van ${titel}`} actie="volgen" huidig={alle} tekst="Ook volgende edities" aanTekst="Alle edities gevolgd" />
        <AgendaKnop soort="reeks" id={reeks} naam={`alle edities van ${titel}`} actie="verbergen" huidig={alle} tekst="Alle edities verbergen" aanTekst="Alle edities verborgen" zacht />
      </div>}
    </section>
    {locatie && !film && (
      <section className="paneel-sectie">
        <h4>Podium: {locatie}</h4>
        <PodiumKnoppen locatie={locatie} keuzes={keuzes} />
      </section>
    )}
  </>;
}

export function PodiumKnoppen({ locatie, keuzes }: { locatie: string; keuzes: AgendaKeuze[] }) {
  const huidig = keuzes.find((k) => k.doelSoort === 'locatie' && k.doelId === locatie)?.actie ?? null;
  return (
    <div className="knoppenrij">
      <AgendaKnop soort="locatie" id={locatie} naam={locatie} actie="volgen" huidig={huidig} tekst="Podium volgen" aanTekst="Podium gevolgd" />
      <AgendaKnop soort="locatie" id={locatie} naam={locatie} actie="verbergen" huidig={huidig} tekst="Podium verbergen" aanTekst="Podium verborgen" zacht />
    </div>
  );
}

/** Eén evenement of film uit de database. Geen verzonnen tijden: zonder voorstellingstijden alleen de datum. */
export function AgendaKaart({ e, tijden = null, keuzes }: { e: AgendaItem; tijden?: Voorstelling[] | null; keuzes?: AgendaKeuze[] }) {
  const cat = e.categorie as EvenementCategorie;
  const film = e.hoofdcategorie === 'film';
  return (
    <article className="kaart" data-cat={film ? 'film' : cat}>
      <p className="evenement-datum">
        <DatumContext start={tijden?.[0]?.start ?? e.start} eind={film && e.categorie === 'release' ? null : e.eind} />
        {tijden?.length ? wanneerVan(tijden[0].start, null) : film && e.categorie === 'release' ? `Release ${e.start ? dFmt.format(new Date(e.start)) : 'onbekend'}` : wanneerVan(e.start, e.eind, e.hele_dag)}
        {e.status === 'geannuleerd' && <span className="label status-actueel">Geannuleerd</span>}
        {e.status === 'uitverkocht' && <span className="label">Uitverkocht</span>}
        {e.status === 'verplaatst' && <span className="label">Verplaatst</span>}
        {keuzes && agendaBeoordeel(e, keuzes).gevolgd && <span className="label">Gevolgd</span>}
      </p>
      <h3 className="kaart-titel"><Link href={`/agenda/evenement/${e.id}`}>{e.titel}</Link></h3>
      <div className="kaart-meta">
        <span className="cat-naam" data-cat={film ? 'film' : cat}>{film ? '🎬 ' : `${CATEGORIE_ICOON[cat] ?? '✨'} `}{film ? ({ voorstelling: 'Film', release: 'Bioscoop', filmfestival: 'Filmfestival', 'speciale-vertoning': 'Speciale vertoning' } as Record<string, string>)[e.categorie] ?? 'Film' : CATEGORIE_NAAM[cat] ?? e.categorie}</span>
        {e.locatie ? <Link className="podium-link" href={`/agenda/uit?locatie=${encodeURIComponent(e.locatie)}`}>{[e.locatie, e.plaats].filter(Boolean).join(', ')}</Link> : e.plaats && <span>{e.plaats}</span>}
        {e.gratis && <span className="label label-zacht">Gratis</span>}
        {e.prijs && !e.gratis && <span>{e.prijs}</span>}
        {e.familie && <span className="label label-zacht">Gezin</span>}
        <span className="zacht">{e.bron_naam}</span>
        {keuzes && <span className="kaart-meta-menu"><KaartMenu titel={e.titel}><AgendaKeuzeKnoppen id={e.id} titel={e.titel} locatie={e.locatie} keuzes={keuzes} film={film} /></KaartMenu></span>}
      </div>
      {tijden && tijden.length > 1 && <p className="zacht">{perDag(tijden.slice(0, 6)).map(([d, v]) => `${d} ${v.map((x) => tijdVan(x.start)).join(', ')}`).join(' · ')}{tijden.length > 6 ? ` en nog ${tijden.length - 6}` : ''}</p>}
      {e.beschrijving && <p className="kaart-uitleg kaart-uitleg-kort">{e.beschrijving.slice(0, 400)}</p>}
    </article>
  );
}
