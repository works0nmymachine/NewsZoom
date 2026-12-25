import { Fragment } from 'react';
import Link from 'next/link';
import { perDag, tijdVan, voorstellingenVan } from '@/lib/voorstellingen';
import { notFound } from 'next/navigation';
import { CategorieLabel } from '@/components/categorie-filter';
import { AgendaKeuzeKnoppen, DatumContext, wanneerVan } from '@/components/agenda-kaarten';
import { Icoon } from '@/components/iconen';
import { Kop } from '@/components/kop';
import { CATEGORIE_ICOON, CATEGORIE_NAAM } from '@/lib/agenda';
import { wanneerEvenement } from '@/components/evenement-kaart';
import { agenda, agendaKeuzes } from '@/lib/agenda-data';
import { agendaItemOpId, evenementDetail } from '@/lib/agenda-db';
import { mapsLink } from '@/lib/agenda-links';
import type { EvenementCategorie } from '@/lib/finance-agenda-types';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Evenement · NewsZoom' };

const FILM: Record<string, string> = { voorstelling: 'Film', release: 'Bioscoop', filmfestival: 'Filmfestival', 'speciale-vertoning': 'Speciale vertoning' };

/** Eén evenement of film: wanneer, waar, wat, prijs, met de website, de plek in Maps en "In je agenda". */
export default async function Evenement({ params }: { params: Promise<{ id: string }> }) {
  const { id: ruw } = await params;
  const id = decodeURIComponent(ruw).slice(0, 120);
  const gebruiker = await vereisGebruiker();

  // Uit de database (getal) of uit de voorbeeldset (tekst-id).
  const db = /^\d{1,12}$/.test(id) ? await agendaItemOpId(Number(id)) : null;
  const vb = db ? null : agenda().evenementen.find((e) => e.id === id) ?? null;
  if (!db && !vb) notFound();
  const keuzes = db ? await agendaKeuzes(gebruiker.id) : [];
  const detail = db ? await evenementDetail(db) : null;

  const film = db?.hoofdcategorie === 'film';
  const tijden = film ? voorstellingenVan(db?.extra, new Date()) : null;
  const info = (db?.extra ?? {}) as { regie?: string; duur?: string };
  const titel = db?.titel ?? vb!.titel;
  const start = tijden?.[0]?.start ?? db?.start ?? vb!.start;
  const eind = db?.eind ?? vb?.eind ?? null;
  const locatie = db?.locatie ?? vb?.locatie ?? null;
  const plaats = db?.plaats ?? (vb ? [vb.wijk, vb.plaats].filter(Boolean).join(', ') : null);
  const adres = detail?.adres ?? null;
  const website = db?.url ?? vb?.bron.url ?? null;
  const beschrijving = [db?.beschrijving, detail?.beschrijving, vb?.beschrijving].filter((x): x is string => !!x && x.length > 0);
  const lang = beschrijving.sort((a, b) => b.length - a.length)[0];
  const kort = beschrijving.find((b) => b !== lang && b.length < 120);
  const prijs = db?.gratis || vb?.gratis ? 'Gratis' : db?.prijs ?? detail?.prijs ?? null;
  const status = db?.status ?? vb?.status;
  const tags = ((db?.extra as { tags?: string[]; genre?: string[] } | undefined)?.tags ?? (db?.extra as { genre?: string[] } | undefined)?.genre ?? (vb?.genre ? [vb.genre] : [])) as string[];
  const maps = mapsLink({ locatie, adres, plaats, lat: db?.lat, lon: db?.lon });
  const cat = (db?.categorie ?? vb!.categorie) as EvenementCategorie;

  return (
    <main className="pagina">
      <Kop titel={film ? 'Film' : 'Evenement'} pad={[{ naam: 'Uitgaan', href: '/agenda/uit' },
        film ? { naam: 'Films', href: '/agenda/films' } : cat in CATEGORIE_NAAM ? { naam: CATEGORIE_NAAM[cat], href: `/agenda/uit?cat=${encodeURIComponent(cat)}` } : { naam: 'Alles', href: '/agenda/uit?cat=alle' }]} />
      <article className="bericht evenement-detail" data-cat={film ? 'film' : cat}>
        <p className="evenement-datum">
          <DatumContext start={start} eind={film && db?.categorie === 'release' ? null : eind} />
          {db ? (film && db.categorie === 'release' ? `Release ${start ? wanneerVan(start, null, true) : ''}` : wanneerVan(start, eind, db.hele_dag)) : wanneerEvenement(vb!)}
          {status === 'geannuleerd' && <span className="label status-actueel">Geannuleerd</span>}
          {status === 'uitverkocht' && <span className="label">Uitverkocht</span>}
          {(status === 'verplaatst' || status === 'gewijzigd') && <span className="label">Gewijzigd</span>}
        </p>
        <h2 className="bericht-titel">{titel}</h2>
        {kort && <p className="zacht">{kort}</p>}
        <p className="kaart-meta">
          {film ? <span className="cat-naam" data-cat="film">🎬 {FILM[db?.categorie ?? ''] ?? 'Film'}</span> : db ? <span className="cat-naam" data-cat={cat}>{CATEGORIE_ICOON[cat] ?? '✨'} {CATEGORIE_NAAM[cat] ?? cat}</span> : <CategorieLabel c={cat} />}
          {tags.slice(0, 4).map((t) => <span key={t} className="label label-zacht">{t}</span>)}
        </p>

        <dl className="evenement-gegevens">
          {locatie && <><dt>Waar</dt><dd><Link href={`/agenda/uit?locatie=${encodeURIComponent(locatie)}`}>{locatie}</Link>{adres ? <><br /><span className="zacht">{adres}</span></> : plaats ? <span className="zacht">, {plaats}</span> : null}</dd></>}
          {info.regie && <><dt>Regie</dt><dd>{info.regie}</dd></>}
          {info.duur && <><dt>Duur</dt><dd>{info.duur}</dd></>}
          {prijs && <><dt>Prijs</dt><dd>{prijs}{db?.prijs || detail?.prijs ? <span className="zacht"> (volgens de website)</span> : null}</dd></>}
          {detail?.deuren && <><dt>Deuren open</dt><dd>{wanneer(detail.deuren)}</dd></>}
          {vb?.organisator && <><dt>Organisator</dt><dd>{vb.organisator}</dd></>}
          {vb?.aanmelden && <><dt>Aanmelden</dt><dd>Verplicht</dd></>}
        </dl>

        {lang && lang !== kort && <p className="evenement-tekst">{lang}</p>}

        {tijden && (tijden.length === 0 ? <p className="leeg">Geen komende voorstellingen meer.</p> : (
          <section className="sectie">
            <h3>Voorstellingen</h3>
            <dl className="evenement-gegevens">
              {perDag(tijden).map(([dag, v]) => <Fragment key={dag}><dt>{dag}</dt><dd className="filters-rij">{v.map((x) => x.url
                ? <a key={x.start + x.zaal} className="chip chip-klein" href={x.url} target="_blank" rel="noopener noreferrer">{tijdVan(x.start)}{x.zaal ? ` · ${x.zaal}` : ''} ↗</a>
                : <span key={x.start + x.zaal}>{tijdVan(x.start)}{x.zaal ? ` · ${x.zaal}` : ''}</span>)}</dd></Fragment>)}
            </dl>
          </section>
        ))}

        <div className="bericht-acties knoppenrij">
          {website && <a className="knop knop-hoofd" href={website} target="_blank" rel="noopener noreferrer">{status === 'uitverkocht' ? 'Website' : film ? 'Website en tijden' : 'Website en tickets'} <Icoon naam="extern" grootte={16} /></a>}
          {maps && <a className="knop" href={maps} target="_blank" rel="noopener noreferrer">Bekijk in Maps <Icoon naam="extern" grootte={16} /></a>}
          {start && <a className="chip" href={`/agenda/evenement/${encodeURIComponent(id)}/ics`}>In je agenda zetten</a>}
          {locatie && !film && <Link className="chip" href={`/agenda/uit?locatie=${encodeURIComponent(locatie)}`}>Hele agenda van {locatie}</Link>}
        </div>
        {db && <AgendaKeuzeKnoppen id={db.id} titel={titel} locatie={locatie} keuzes={keuzes} film={film} />}
        <p className="zacht">Bron: {db?.bron_naam ?? vb?.bron.naam}{!db ? ' · voorbeeldset' : ''}{detail ? ` · extra informatie van de website, ${wanneer(detail.at)}` : ''}.</p>
      </article>
    </main>
  );
}
