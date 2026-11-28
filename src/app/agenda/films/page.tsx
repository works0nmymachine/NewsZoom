import Link from 'next/link';
import { AgendaDock, DockKnop } from '@/components/agenda-dock';
import { AgendaKaart } from '@/components/agenda-kaarten';
import { AgendaBronStatus, LeegAgenda } from '@/components/agenda-status';
import { CategorieKeuze } from '@/components/categorie-keuze';
import { DockLink } from '@/components/agenda-filtervelden';
import { Kop } from '@/components/kop';
import { Paneel } from '@/components/paneel';
import { agenda, vandaagIso } from '@/lib/agenda-data';
import { agendaBronnen, agendaItems } from '@/lib/agenda-db';
import { vereisGebruiker } from '@/lib/sessie';

type Zoek = Promise<{ cat?: string; genre?: string; tijd?: string }>;
const CATS = { release: 'Bioscoopreleases', filmfestival: 'Filmfestivals', 'speciale-vertoning': 'Speciale vertoningen' } as const;
const dFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Films uit gekoppelde bronnen (bioscopen via schema.org, TMDB met key). Geen verzonnen voorstellingstijden. */
export default async function Films({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  await vereisGebruiker();
  const nu = new Date();
  const [items, bronnen] = await Promise.all([agendaItems('film', nu), agendaBronnen('films')]);
  const alleCats = Object.keys(CATS);
  const gekozen = z.cat ? (z.cat === '-' ? [] : z.cat.split(',').filter((c) => c in CATS)) : alleCats;
  const cat = gekozen.length === 1 ? gekozen[0] : undefined;
  const tijd = z.tijd === 'komend' ? 'komend' : z.tijd === 'draait' ? 'draait' : undefined;
  const genres = [...new Set(items.flatMap((f) => (f.extra.genre as string[] | undefined) ?? []))].sort();
  const lijst = items
    .filter((f) => gekozen.includes(f.categorie))
    .filter((f) => !z.genre || ((f.extra.genre as string[] | undefined) ?? []).includes(z.genre))
    .filter((f) => !tijd || (tijd === 'komend' ? f.start && new Date(f.start) > nu : !f.start || new Date(f.start) <= nu))
    .sort((a, b) => String(b.start ?? '').localeCompare(String(a.start ?? '')));
  const geenBronnen = bronnen.length === 0;
  const voorbeeld = geenBronnen ? agenda().films.filter((f) => f.releasedatum >= vandaagIso()) : [];
  const url = (extra: Record<string, string | undefined>) => `/agenda/films?${new URLSearchParams(Object.entries({ ...z, ...extra }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <main className="pagina met-agendadock">
      <Kop titel="Uitgaan · Films" sub={cat ? CATS[cat as keyof typeof CATS] : 'Bioscoop, festivals en speciale vertoningen'} terug="/agenda/uit" />
      {geenBronnen ? <>
        <p className="voorbeeld">Nog geen filmbronnen gekoppeld; dit is de voorbeeldset van 27 november. <Link href="/bronnen/voorstellen?type=films">Bronnen zoeken</Link> of <Link href="/bronnen/nieuw">zelf toevoegen</Link>.</p>
        {voorbeeld.map((f) => (
          <article key={f.id} className="kaart" data-cat="film"><p className="evenement-datum">{dFmt.format(new Date(`${f.releasedatum}T00:00:00Z`))}</p>
            <h3 className="kaart-titel">{f.titel}</h3><p className="kaart-meta"><span>{f.genre}</span><a href={f.bron.url} rel="noopener noreferrer" target="_blank">{f.bron.naam} ↗</a></p></article>
        ))}
      </> : <>
        {lijst.length === 0 && <LeegAgenda bronnen={bronnen} totaal={items.length} wat="films" wisFilters="/agenda/films" />}
        {lijst.slice(0, 100).map((f) => <AgendaKaart key={f.id} e={f} />)}
        <p className="zacht">Voorstellingstijden staan alleen bij een film als de bron ze levert; kijk anders bij de bioscoop.</p>
        <AgendaBronStatus bronnen={bronnen} type="films" />
      </>}
      <AgendaDock actief="films">
        <DockKnop label="Categorie"><DockLink href="/agenda/uit" icoon="kalender" label="Andere categorie kiezen" actief /></DockKnop>
        <DockKnop label="Filters">
          <Paneel titel="Filters" icoon="filter" label="Filters" actief={!!z.cat || !!tijd || !!z.genre}>
            <p className="paneel-sub">Soort</p>
            <CategorieKeuze pad="/agenda/films" z={z} gekozen={gekozen} standaard={alleCats}
              aantallen={new Map(alleCats.map((c) => [c, items.filter((f) => f.categorie === c).length]))}
              categorieen={Object.entries(CATS).map(([id, naam]) => ({ id, naam, icoon: ({ release: '🎬', filmfestival: '🎞️', 'speciale-vertoning': '⭐' } as Record<string, string>)[id] }))} />
            <p className="paneel-sub">Wanneer</p>
            <div className="filters-rij">
              <Link className="chip" href={url({ tijd: undefined })} aria-current={!tijd ? 'true' : undefined}>Alle data</Link>
              <Link className="chip" href={url({ tijd: 'draait' })} aria-current={tijd === 'draait' ? 'true' : undefined}>Draait al</Link>
              <Link className="chip" href={url({ tijd: 'komend' })} aria-current={tijd === 'komend' ? 'true' : undefined}>Komt nog</Link>
            </div>
            {genres.length > 0 && <>
              <p className="paneel-sub">Genre</p>
              <div className="filters-rij">
                <Link className="chip" href={url({ genre: undefined })} aria-current={!z.genre ? 'true' : undefined}>Alle genres</Link>
                {genres.map((g) => <Link key={g} className="chip" href={url({ genre: g })} aria-current={z.genre === g ? 'true' : undefined}>{g}</Link>)}
              </div>
            </>}
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </main>
  );
}
