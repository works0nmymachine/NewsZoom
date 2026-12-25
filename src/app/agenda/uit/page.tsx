import Link from 'next/link';
import { AgendaDock, DockKnop } from '@/components/agenda-dock';
import { PeriodePlekVelden, DockLink } from '@/components/agenda-filtervelden';
import { AgendaKaart, PodiumKnoppen } from '@/components/agenda-kaarten';
import { AgendaBronStatus, LeegAgenda } from '@/components/agenda-status';
import { CategorieKeuze } from '@/components/categorie-keuze';
import { EvenementKaart } from '@/components/evenement-kaart';
import { KaartWeergave, WeergaveKeuze } from '@/components/kaart-weergave';
import { Kop } from '@/components/kop';
import { Paneel } from '@/components/paneel';
import { SchoonFormulier } from '@/components/schoon-formulier';
import { agendaBeoordeel, CATEGORIE_ICOON, CATEGORIE_NAAM, inPeriode, normaal, zoekScore } from '@/lib/agenda';
import { agenda, agendaKeuzes, vandaagIso } from '@/lib/agenda-data';
import { agendaBronnen, agendaItems } from '@/lib/agenda-db';
import { bereik, binnenStraal, dagVan, inBereik, plaatsVan, PRESETS, type Preset } from '@/lib/agenda-filter';
import { mapsLink } from '@/lib/agenda-links';
import type { EvenementCategorie } from '@/lib/finance-agenda-types';
import { instellingenVan } from '@/lib/instellingen';
import { vereisGebruiker } from '@/lib/sessie';
import { EVENEMENT_CATEGORIEEN } from '../../../../scripts/connectors/categorie.mjs';

type Zoek = Promise<{ periode?: string; van?: string; tot?: string; plaats?: string; straal?: string; cat?: string; prijs?: string; gezin?: string; binnen?: string; q?: string; weergave?: string; locatie?: string; genre?: string }>;

/** Kleur per categorie op de kaart (zelfde tinten als de kaarten in de lijst). */
const KLEUR: Record<string, string> = {
  festival: '#c026d3', livemuziek: '#4f46e5', theater: '#dc2626', expositie: '#0d9488', 'open-dag': '#2563eb', markt: '#ea580c',
  traditie: '#b45309', wijkfeest: '#16a34a', kinderen: '#db2777', sport: '#059669', overig: '#64748b',
};

const naam = (c: string) => CATEGORIE_NAAM[c as EvenementCategorie] ?? c;
const icoon = (c: string) => CATEGORIE_ICOON[c as EvenementCategorie] ?? '✨';

/**
 * Uitgaan: eerst kies je wat je zoekt (festivals, livemuziek, theater, films …, met aantallen), daarna zie je
 * de lijst. Evenementen uit gekoppelde bronnen; zonder bronnen de voorbeeldset. Periode, plek en de rest
 * staan in Filters.
 */
export default async function Uitgaan({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const nu = new Date();
  const [items, films, bronnen, keuzes, inst] = await Promise.all([agendaItems('evenement', nu), agendaItems('film', nu), agendaBronnen('evenementen'), agendaKeuzes(g.id), instellingenVan(g.id)]);
  // Per podium: de hele komende agenda daar (een jaar vooruit), tenzij je zelf een periode kiest.
  const podium = (z.locatie ?? '').trim().slice(0, 120);
  const zelfde = (a: string | null | undefined) => !!a && normaal(a) === normaal(podium);
  const preset = (PRESETS.find((p) => p.id === z.periode)?.id ?? 'week') as Preset;
  const gevolgdLijst = z.cat === 'gevolgd';
  const b = (podium || gevolgdLijst) && !z.periode ? { van: dagVan(nu), tot: dagVan(new Date(nu.getTime() + 365 * 86_400_000)) } : bereik(preset, nu, z.van, z.tot);
  const plaats = plaatsVan(z.plaats ?? inst.gebied?.id);
  const straal = Math.max(1, Math.min(300, Number(z.straal) || inst.straal_km || 25));
  const q = normaal((z.q ?? '').slice(0, 100));
  const verborgenCat = new Set(keuzes.filter((k) => k.doelSoort === 'categorie' && k.actie === 'verbergen').map((k) => k.doelId));
  const standaard = EVENEMENT_CATEGORIEEN.filter((c) => !verborgenCat.has(c));
  // Zonder categorie (en zonder zoekterm) eerst het keuzescherm. 'alle' = alles; '-' = niets; anders een lijst.
  const kiezen = !z.cat && !z.q && !podium;
  const gekozen = podium && !z.cat ? EVENEMENT_CATEGORIEEN : gevolgdLijst ? EVENEMENT_CATEGORIEEN : !z.cat || z.cat === 'alle' ? standaard : z.cat === '-' ? [] : z.cat.split(',').filter((c) => EVENEMENT_CATEGORIEEN.includes(c));

  const geenBronnen = bronnen.length === 0;
  const zonderCat = keuzes.filter((k) => k.doelSoort !== 'categorie');
  // Alles wat in periode, plek en de andere filters valt, nog zonder categorie: voor de aantallen en de lijst.
  const basis = geenBronnen
    ? agenda().evenementen.filter((e) => e.categorie !== 'verstoring' && e.categorie !== 'demonstratie' && (podium ? zelfde(e.locatie) && (e.eind ?? e.start) >= vandaagIso() : inPeriode(e, preset === 'maand' ? 'maand' : preset === 'vandaag' ? 'vandaag' : 'week', vandaagIso())) && agendaBeoordeel(e, zonderCat).zichtbaar && (!q || zoekScore(e, q) > 0))
    : [];
  // Eigen keuzes per evenement en podium. Op de pagina van een podium verberg je dat podium zelf niet.
  const eigen = podium ? zonderCat.filter((k) => k.doelSoort === 'evenement') : zonderCat;
  const gevolgdAantal = items.filter((e) => (e.eind ?? e.start ?? '') >= nu.toISOString() && agendaBeoordeel(e, zonderCat).gevolgd).length;
  const passend = items
    .filter((e) => inBereik(e, b, nu))
    .filter((e) => (podium ? zelfde(e.locatie) : gevolgdLijst ? agendaBeoordeel(e, zonderCat).gevolgd : binnenStraal(e, plaats, straal)))
    .filter((e) => !z.prijs || (z.prijs === 'gratis' ? e.gratis === true : e.gratis !== true))
    .filter((e) => !z.binnen || (z.binnen === 'ja' ? e.binnen === true : e.binnen === false))
    .filter((e) => !z.gezin || e.familie === true || e.categorie === 'kinderen')
    .filter((e) => !q || q.split(/\s+/).every((w) => normaal(`${e.titel} ${e.beschrijving} ${e.locatie ?? ''} ${e.plaats ?? ''}`).includes(w)));
  const zichtbaar = passend.filter((e) => agendaBeoordeel(e, eigen).zichtbaar);
  const verborgen = passend.length - zichtbaar.length;
  // Genres komen uit de tags van de bron; alleen aanbieden wat in deze periode en plek voorkomt.
  const genresVan = (e: (typeof items)[number]) => (Array.isArray(e.extra.tags) ? e.extra.tags : []).filter((t): t is string => typeof t === 'string');
  const genreTel = new Map<string, number>();
  for (const e of zichtbaar) if (kiezen || gekozen.includes(e.categorie)) for (const t of genresVan(e)) genreTel.set(t, (genreTel.get(t) ?? 0) + 1);
  const genres = [...genreTel].sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0], 'nl')).slice(0, 40);
  const echt = z.genre ? zichtbaar.filter((e) => genresVan(e).includes(z.genre!)) : zichtbaar;
  const aantallen = new Map<string, number>();
  for (const e of geenBronnen ? basis : echt) aantallen.set(e.categorie, (aantallen.get(e.categorie) ?? 0) + 1);
  // Bij Alles blijft een gevolgd evenement staan, ook als de categorie uit staat.
  const alles = !podium && (!z.cat || z.cat === 'alle');
  const lijst = echt.filter((e) => gekozen.includes(e.categorie) || (alles && agendaBeoordeel(e, eigen).gevolgd)).sort((a, c) => String(a.start).localeCompare(String(c.start)));
  const voorbeeld = basis.filter((e) => gekozen.includes(e.categorie));
  const filmAantal = films.length || agenda().films.filter((f) => f.releasedatum >= vandaagIso()).length;

  const zonder = (weg: string[]) => Object.fromEntries(Object.entries(z).filter(([k, v]) => v && !weg.includes(k))) as Record<string, string>;
  const url = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...z, ...extra }).filter(([, v]) => v) as [string, string][]);
    return `/agenda/uit${p.size ? `?${p}` : ''}`;
  };
  const filterActief = !!(z.prijs || z.gezin || z.binnen || z.genre || z.q || z.straal || z.plaats || z.periode);
  // Podia in de gekozen periode en plek, met aantallen: om direct een agenda per podium te openen.
  const podia = [...(geenBronnen
    ? agenda().evenementen.filter((e) => e.categorie !== 'verstoring' && e.categorie !== 'demonstratie' && (e.eind ?? e.start) >= vandaagIso()).map((e) => e.locatie)
    : items.filter((e) => inBereik(e, b, nu) && binnenStraal(e, plaats, straal)).map((e) => e.locatie)
  ).filter((l): l is string => !!l).reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>())].sort((a, c) => c[1] - a[1]).slice(0, 16);
  const titelCat = podium ? podium : kiezen ? null : gevolgdLijst ? 'Gevolgd' : z.cat === 'alle' || !z.cat ? 'Alles' : gekozen.length === 1 ? naam(gekozen[0]) : `${gekozen.length} categorieën`;
  const tegels = [...EVENEMENT_CATEGORIEEN, 'film'].sort((a, c) => (c === 'film' ? filmAantal : aantallen.get(c) ?? 0) - (a === 'film' ? filmAantal : aantallen.get(a) ?? 0));
  const totaal = [...aantallen.entries()].filter(([c]) => standaard.includes(c)).reduce((s, [, n]) => s + n, 0);

  return (
    <main className="pagina met-agendadock">
      <Kop titel={titelCat ?? 'Uitgaan'} sub={podium ? `${z.periode ? PRESETS.find((p) => p.id === preset)?.naam : 'Hele komende agenda'} · ${geenBronnen ? voorbeeld.length : lijst.length} evenementen` : gevolgdLijst ? 'Evenementen en podia die je volgt' : `${PRESETS.find((p) => p.id === preset)?.naam} · ${plaats.naam} +${straal} km`} terug={kiezen ? undefined : url({ cat: undefined, q: undefined, locatie: undefined })} />
      {podium && (() => {
        const eerste = items.find((e) => zelfde(e.locatie));
        const maps = mapsLink({ locatie: podium, plaats: eerste?.plaats ?? 'Amsterdam', lat: eerste?.lat, lon: eerste?.lon });
        return <><p className="snel-links">{maps && <a className="chip" href={maps} target="_blank" rel="noopener noreferrer">{podium} in Maps ↗</a>}<Link className="chip chip-zacht" href={url({ locatie: undefined })}>Alle podia</Link></p>{!geenBronnen && <PodiumKnoppen locatie={eerste?.locatie ?? podium} keuzes={keuzes} />}</>;
      })()}

      {kiezen ? (
        <section aria-label="Wat zoek je?">
          <p className="zacht">Wat zoek je?</p>
          <div className="tegels">
            <Link className="tegel" href={url({ cat: 'alle' })}><span className="tegel-icoon" aria-hidden="true">📅</span><span className="tegel-naam">Alles</span><span className="tegel-aantal">{totaal}</span></Link>
            {gevolgdAantal > 0 && <Link className="tegel" href={url({ cat: 'gevolgd' })}><span className="tegel-icoon" aria-hidden="true">⭐</span><span className="tegel-naam">Gevolgd</span><span className="tegel-aantal">{gevolgdAantal}</span></Link>}
            {tegels.map((c) => {
              const film = c === 'film';
              const n = film ? filmAantal : aantallen.get(c) ?? 0;
              return (
                <Link key={c} className={`tegel${n === 0 ? ' tegel-leeg' : ''}`} data-cat={c} href={film ? '/agenda/films' : url({ cat: c })}>
                  <span className="tegel-icoon" aria-hidden="true">{film ? '🎬' : icoon(c)}</span><span className="tegel-naam">{film ? 'Films' : naam(c)}</span><span className="tegel-aantal">{n}</span>
                </Link>
              );
            })}
          </div>
          {podia.length > 0 && <>
            <p className="zacht">Of kies een podium</p>
            <div className="filters-rij">{podia.map(([l, n]) => <Link key={l} className="chip" href={url({ locatie: l, cat: undefined })}>{l} <span className="zacht">{n}</span></Link>)}</div>
          </>}
          {geenBronnen && <p className="voorbeeld">Nog geen evenementbronnen gekoppeld; de aantallen komen uit de voorbeeldset van 27 november. <Link href="/bronnen/voorstellen?type=evenementen">Bronnen zoeken</Link> of <Link href="/bronnen/nieuw">zelf toevoegen</Link>.</p>}
        </section>
      ) : <>
        <WeergaveKeuze lijst={url({ weergave: undefined })} kaart={url({ weergave: 'kaart' })} actief={z.weergave === 'kaart' ? 'kaart' : 'lijst'} />
      </>}
      {kiezen ? null : z.weergave === 'kaart' ? (
        geenBronnen ? <p className="leeg">De kaart werkt met gekoppelde bronnen; de voorbeeldset heeft geen locaties. <Link href="/bronnen/voorstellen?type=evenementen">Bronnen zoeken</Link></p> : <>
          <KaartWeergave midden={plaats} punten={lijst.filter((e) => e.lat != null && e.lon != null).slice(0, 400).map((e) => ({
            id: String(e.id), lat: e.lat!, lon: e.lon!, titel: e.titel, kleur: KLEUR[e.categorie] ?? '#64748b', href: `/agenda/evenement/${e.id}`,
            plek: e.locatie ? { naam: e.locatie, href: `/agenda/uit?locatie=${encodeURIComponent(e.locatie)}` } : undefined,
            sub: `${e.start ? new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(e.start)) : ''} · ${e.locatie ?? ''}`,
          }))} />
          <p className="zacht">{lijst.filter((e) => e.lat != null).length} van {lijst.length} evenementen hebben een locatie op de kaart.</p>
        </>
      ) : geenBronnen ? <>
        <p className="voorbeeld">Voorbeeldset van 27 november: nog geen evenementbronnen gekoppeld. <Link href="/bronnen/voorstellen?type=evenementen">Bronnen zoeken</Link></p>
        {voorbeeld.length === 0 && <p className="leeg">Niets in deze categorie in de voorbeeldset. <Link href={url({ cat: undefined, q: undefined })}>Andere categorie kiezen</Link></p>}
        {voorbeeld.map((e) => <EvenementKaart key={e.id} e={e} keuzes={keuzes} />)}
      </> : <>
        {lijst.length === 0 && <LeegAgenda bronnen={bronnen} totaal={items.length} wat="evenementen" wisFilters="/agenda/uit" />}
        {lijst.slice(0, podium ? 400 : 120).map((e) => <AgendaKaart key={e.id} e={e} keuzes={keuzes} />)}
        {lijst.length > (podium ? 400 : 120) && <p className="zacht">En nog {lijst.length - (podium ? 400 : 120)}. Kies een kortere periode.</p>}
        {verborgen > 0 && <p className="zacht">{verborgen} verborgen door je keuzes. <Link href="/filters?sectie=agenda">Bekijken en herstellen</Link></p>}
        <AgendaBronStatus bronnen={bronnen} type="evenementen" />
      </>}

      <AgendaDock actief="uit">
        <DockKnop label="Categorie"><DockLink href={url({ cat: undefined, q: undefined })} icoon="kalender" label="Categorie kiezen" actief={!kiezen} /></DockKnop>
        <DockKnop label="Filters">
          <Paneel titel="Filters" icoon="filter" label="Filters" actief={filterActief}>
            <SchoonFormulier action="/agenda/uit" className="formulier">
              {Object.entries(zonder(['periode', 'van', 'tot', 'plaats', 'straal', 'prijs', 'gezin', 'binnen', 'genre', 'q'])).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <PeriodePlekVelden preset={preset} van={z.van ?? b.van} tot={z.tot ?? b.tot} plaats={plaats.id} straal={straal} />
              <label>Zoeken<input name="q" defaultValue={z.q ?? ''} placeholder="jazz, kerstmarkt, Melkweg" enterKeyHint="search" /></label>
              {(genres.length > 0 || z.genre) && <label>Genre
                <select name="genre" defaultValue={z.genre ?? ''}>
                  <option value="">Alle genres</option>
                  {z.genre && !genreTel.has(z.genre) && <option value={z.genre}>{z.genre}</option>}
                  {genres.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}
                </select>
              </label>}
              <fieldset className="filtergroep"><legend>Prijs</legend><div className="keuzes">
                {[['', 'Alles'], ['gratis', 'Gratis'], ['betaald', 'Betaald']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="prijs" value={k} defaultChecked={(z.prijs ?? '') === k} /><span>{n}</span></label>)}
              </div></fieldset>
              <fieldset className="filtergroep"><legend>Binnen of buiten</legend><div className="keuzes">
                {[['', 'Alles'], ['ja', 'Binnen'], ['nee', 'Buiten']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="binnen" value={k} defaultChecked={(z.binnen ?? '') === k} /><span>{n}</span></label>)}
              </div><p className="zacht">Bij Binnen of Buiten zie je alleen evenementen waarvan dat duidelijk is.</p></fieldset>
              <label className="keuze"><input type="checkbox" name="gezin" value="1" defaultChecked={!!z.gezin} /><span>Geschikt voor het gezin</span></label>
              <button className="knop knop-klein knop-hoofd">Toon</button>
              {filterActief && <Link className="chip chip-zacht" href={z.cat ? `/agenda/uit?cat=${encodeURIComponent(z.cat)}` : '/agenda/uit'}>Filters wissen</Link>}
            </SchoonFormulier>
            {!kiezen && (
              <details className="geavanceerd">
                <summary>Meerdere categorieën combineren</summary>
                <CategorieKeuze pad="/agenda/uit" z={z} gekozen={gekozen} standaard={standaard} aantallen={aantallen} bewaren
                  categorieen={EVENEMENT_CATEGORIEEN.map((c) => ({ id: c, naam: naam(c), icoon: icoon(c) }))} />
              </details>
            )}
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </main>
  );
}
