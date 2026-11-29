import Link from 'next/link';
import type { AgendaItem, VerkeerItem } from '@/lib/agenda-db';
import { STATUS_NAAM } from '@/lib/agenda-filter';
import { CATEGORIE_ICOON, CATEGORIE_NAAM } from '@/lib/agenda';
import type { EvenementCategorie } from '@/lib/finance-agenda-types';
import { SOORT_NAAM } from '../../scripts/connectors/datex2.mjs';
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
        <h3 className="kaart-titel"><a href={`/agenda?periode=maand${v.wegen[0] ? `&weg=${v.wegen[0]}` : ''}#v${v.id}`}>{v.titel}</a></h3>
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
      <h3 className="kaart-titel">{v.titel}</h3>
      {v.beschrijving && <p className="kaart-samenvatting">{v.beschrijving}</p>}
      <p className="kaart-meta">
        <span>{SOORT_NAAM[v.type] ?? v.type}</span>
        {v.beheerder && <span>{v.beheerder}</span>}
        <span>{v.bron_naam}{v.bronnen > 1 ? ` + ${v.bronnen - 1} andere bron${v.bronnen > 2 ? 'nen' : ''}` : ''}</span>
        {v.lat != null && v.lon != null && <a href={`https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lon}#map=15/${v.lat}/${v.lon}`} target="_blank" rel="noopener noreferrer">Kaart ↗</a>}
      </p>
    </article>
  );
}

/** Eén evenement of film uit de database. Geen verzonnen tijden: zonder voorstellingstijden alleen de datum. */
export function AgendaKaart({ e }: { e: AgendaItem }) {
  const cat = e.categorie as EvenementCategorie;
  const film = e.hoofdcategorie === 'film';
  return (
    <article className="kaart" data-cat={film ? 'film' : cat}>
      <p className="evenement-datum">
        <DatumContext start={e.start} eind={film && e.categorie === 'release' ? null : e.eind} />
        {film && e.categorie === 'release' ? `Release ${e.start ? dFmt.format(new Date(e.start)) : 'onbekend'}` : wanneerVan(e.start, e.eind, e.hele_dag)}
        {e.status === 'geannuleerd' && <span className="label status-actueel">Geannuleerd</span>}
        {e.status === 'uitverkocht' && <span className="label">Uitverkocht</span>}
        {e.status === 'verplaatst' && <span className="label">Verplaatst</span>}
      </p>
      <h3 className="kaart-titel"><Link href={`/agenda/evenement/${e.id}`}>{e.titel}</Link></h3>
      <p className="kaart-meta">
        <span className="cat-naam" data-cat={film ? 'film' : cat}>{film ? '🎬 ' : `${CATEGORIE_ICOON[cat] ?? '✨'} `}{film ? ({ release: 'Bioscoop', filmfestival: 'Filmfestival', 'speciale-vertoning': 'Speciale vertoning' } as Record<string, string>)[e.categorie] ?? 'Film' : CATEGORIE_NAAM[cat] ?? e.categorie}</span>
        {e.locatie ? <Link className="podium-link" href={`/agenda/uit?locatie=${encodeURIComponent(e.locatie)}`}>{[e.locatie, e.plaats].filter(Boolean).join(', ')}</Link> : e.plaats && <span>{e.plaats}</span>}
        {e.gratis && <span className="label label-zacht">Gratis</span>}
        {e.prijs && !e.gratis && <span>{e.prijs}</span>}
        {e.familie && <span className="label label-zacht">Gezin</span>}
        <span className="zacht">{e.bron_naam}</span>
      </p>
      {e.beschrijving && <p className="kaart-uitleg">{e.beschrijving.slice(0, 140)}</p>}
    </article>
  );
}
