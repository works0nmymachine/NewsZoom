import Link from 'next/link';
import { AgendaDock, DockKnop } from '@/components/agenda-dock';
import { AgendaKaart } from '@/components/agenda-kaarten';
import { AgendaBronStatus, LeegAgenda } from '@/components/agenda-status';
import { CategorieFilter } from '@/components/categorie-filter';
import { EvenementKaart } from '@/components/evenement-kaart';
import { Kop } from '@/components/kop';
import { Paneel } from '@/components/paneel';
import { SchoonFormulier } from '@/components/schoon-formulier';
import { agendaBeoordeel, CATEGORIE_NAAM, inPeriode, normaal, zoekScore } from '@/lib/agenda';
import { agenda, agendaKeuzes, vandaagIso } from '@/lib/agenda-data';
import { agendaBronnen, agendaItems } from '@/lib/agenda-db';
import { bereik, binnenStraal, inBereik, plaatsVan, PLAATSEN, PRESETS, type Preset } from '@/lib/agenda-filter';
import type { EvenementCategorie } from '@/lib/finance-agenda-types';
import { instellingenVan } from '@/lib/instellingen';
import { vereisGebruiker } from '@/lib/sessie';
import { EVENEMENT_CATEGORIEEN } from '../../../../scripts/connectors/categorie.mjs';

type Zoek = Promise<{ periode?: string; van?: string; tot?: string; plaats?: string; straal?: string; cat?: string; prijs?: string; gezin?: string; q?: string }>;

/** Evenementen uit gekoppelde bronnen (Melkweg, open data, iCal, schema.org), gefilterd op echte gegevens. */
export default async function Uitgaan({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const nu = new Date();
  const [items, bronnen, keuzes, inst] = await Promise.all([agendaItems('evenement', nu), agendaBronnen('evenementen'), agendaKeuzes(g.id), instellingenVan(g.id)]);
  const preset = (PRESETS.find((p) => p.id === z.periode)?.id ?? 'week') as Preset;
  const b = bereik(preset, nu, z.van, z.tot);
  const plaats = plaatsVan(z.plaats ?? inst.gebied?.id);
  const straal = Math.max(1, Math.min(300, Number(z.straal) || inst.straal_km || 25));
  const cats = (z.cat ?? '').split(',').filter((c) => EVENEMENT_CATEGORIEEN.includes(c));
  const q = normaal((z.q ?? '').slice(0, 100));
  const verborgenCat = new Set(keuzes.filter((k) => k.doelSoort === 'categorie' && k.actie === 'verbergen').map((k) => k.doelId));
  const lijst = items
    .filter((e) => inBereik(e, b, nu))
    .filter((e) => binnenStraal(e, plaats, straal))
    .filter((e) => (cats.length ? cats.includes(e.categorie) : !verborgenCat.has(e.categorie)))
    .filter((e) => !z.prijs || (z.prijs === 'gratis' ? e.gratis === true : e.gratis !== true))
    .filter((e) => !z.gezin || e.familie === true || e.categorie === 'kinderen')
    .filter((e) => !q || q.split(/\s+/).every((w) => normaal(`${e.titel} ${e.beschrijving} ${e.locatie ?? ''} ${e.plaats ?? ''}`).includes(w)))
    .sort((a, c) => String(a.start).localeCompare(String(c.start)));
  const aantallen = new Map<string, number>();
  for (const e of items.filter((x) => inBereik(x, b, nu))) aantallen.set(e.categorie, (aantallen.get(e.categorie) ?? 0) + 1);
  const geenBronnen = bronnen.length === 0;
  // Zonder gekoppelde evenementbronnen: de voorbeeldset, duidelijk gelabeld.
  const voorbeeld = geenBronnen ? agenda().evenementen.filter((e) => e.categorie !== 'verstoring' && e.categorie !== 'demonstratie' && inPeriode(e, preset === 'maand' ? 'maand' : preset === 'vandaag' ? 'vandaag' : 'week', vandaagIso()) && agendaBeoordeel(e, keuzes).zichtbaar && (!q || zoekScore(e, q) > 0)) : [];
  const filterActief = !!(z.cat || z.prijs || z.gezin || z.q || z.straal || z.plaats);
  const behoud = (weg: string[]) => Object.entries(z).filter(([k, v]) => v && !weg.includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

  return (
    <main className="pagina met-agendadock">
      <Kop titel="Uitgaan" sub={`${PRESETS.find((p) => p.id === preset)?.naam} · ${plaats.naam} +${straal} km${lijst.length ? ` · ${lijst.length}` : ''}`} />
      {geenBronnen ? <>
        <p className="voorbeeld">Nog geen evenementbronnen gekoppeld; dit is de voorbeeldset van 27 november. <Link href="/bronnen/nieuw">Bron toevoegen</Link>, bijvoorbeeld Melkweg.</p>
        {voorbeeld.map((e) => <EvenementKaart key={e.id} e={e} keuzes={keuzes} />)}
      </> : <>
        {lijst.length === 0 && <LeegAgenda bronnen={bronnen} totaal={items.length} wat="evenementen" wisFilters="/agenda/uit" />}
        {lijst.slice(0, 120).map((e) => <AgendaKaart key={e.id} e={e} />)}
        {lijst.length > 120 && <p className="zacht">En nog {lijst.length - 120}. Kies een kortere periode of een categorie.</p>}
        <AgendaBronStatus bronnen={bronnen} />
      </>}

      <AgendaDock actief="uit">
        <DockKnop label="Periode">
          <Paneel titel="Periode" icoon="kalender" label="Periode" actief={!!z.periode}>
            <SchoonFormulier action="/agenda/uit" className="formulier">
              {behoud(['periode', 'van', 'tot'])}
              <div className="keuzes">{PRESETS.map((p) => <label key={p.id} className="keuze"><input type="radio" name="periode" value={p.id} defaultChecked={p.id === preset} /><span>{p.naam}</span></label>)}</div>
              <div className="velden-rij"><label>Van<input type="date" name="van" defaultValue={z.van ?? b.van} /></label><label>Tot<input type="date" name="tot" defaultValue={z.tot ?? b.tot} /></label></div>
              <button className="knop knop-klein knop-hoofd">Toon</button>
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
        <DockKnop label="Plek">
          <Paneel titel="Plek en afstand" icoon="kompas" label="Plek en afstand" actief={!!z.plaats || !!z.straal}>
            <SchoonFormulier action="/agenda/uit" className="formulier">
              {behoud(['plaats', 'straal'])}
              <label>Plaats<select name="plaats" defaultValue={plaats.id}>{PLAATSEN.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}</select></label>
              <label>Straal (km)<input type="number" name="straal" min={1} max={300} defaultValue={straal} /></label>
              <button className="knop knop-klein knop-hoofd">Toon</button>
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
        <DockKnop label="Soort">
          <Paneel titel="Categorieën" icoon="filter" label="Categorieën" actief={!!z.cat}>
            <p className="zacht">Snel kiezen voor deze lijst:</p>
            <div className="filters-rij">
              <Link className="chip" href={`/agenda/uit?${new URLSearchParams(Object.entries({ ...z, cat: undefined }).filter(([, v]) => v) as [string, string][])}`} aria-current={!z.cat ? 'true' : undefined}>Alle</Link>
              {EVENEMENT_CATEGORIEEN.filter((c) => aantallen.has(c)).map((c) => (
                <Link key={c} className="cat-chip" data-cat={c} aria-pressed={!cats.length || cats.includes(c)} href={`/agenda/uit?${new URLSearchParams(Object.entries({ ...z, cat: c }).filter(([, v]) => v) as [string, string][])}`}>
                  <span className="cat-tekst">{CATEGORIE_NAAM[c as EvenementCategorie] ?? c}</span><span className="cat-aantal">{aantallen.get(c)}</span>
                </Link>
              ))}
            </div>
            <p className="zacht">Blijvend verbergen of tonen (je agendafilters):</p>
            <CategorieFilter categorieen={EVENEMENT_CATEGORIEEN as EvenementCategorie[]} keuzes={keuzes} aantallen={aantallen} />
          </Paneel>
        </DockKnop>
        <DockKnop label="Filters">
          <Paneel titel="Filters en zoeken" icoon="zoek" label="Filters en zoeken" actief={filterActief}>
            <SchoonFormulier action="/agenda/uit" className="formulier">
              {behoud(['prijs', 'gezin', 'q'])}
              <label>Zoeken<input name="q" defaultValue={z.q ?? ''} placeholder="jazz, kerstmarkt, Melkweg" enterKeyHint="search" /></label>
              <fieldset className="filtergroep"><legend>Prijs</legend><div className="keuzes">
                {[['', 'Alles'], ['gratis', 'Gratis'], ['betaald', 'Betaald']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="prijs" value={k} defaultChecked={(z.prijs ?? '') === k} /><span>{n}</span></label>)}
              </div></fieldset>
              <label className="keuze"><input type="checkbox" name="gezin" value="1" defaultChecked={!!z.gezin} /><span>Geschikt voor het gezin</span></label>
              <button className="knop knop-klein knop-hoofd">Toon</button>
              {filterActief && <Link className="chip chip-zacht" href="/agenda/uit">Filters wissen</Link>}
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </main>
  );
}
