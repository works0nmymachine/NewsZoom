import Link from 'next/link';
import { wegVolgen } from '@/app/acties-lezer';
import { AgendaDock, DockKnop } from '@/components/agenda-dock';
import { KaartWeergave, WeergaveKeuze } from '@/components/kaart-weergave';
import { PeriodePlekVelden } from '@/components/agenda-filtervelden';
import { VerkeerKaart, verkeerTitel } from '@/components/agenda-kaarten';
import { AgendaBronStatus, LeegAgenda } from '@/components/agenda-status';
import { EvenementKaart } from '@/components/evenement-kaart';
import { Kop } from '@/components/kop';
import { Paneel } from '@/components/paneel';
import { SchoonFormulier } from '@/components/schoon-formulier';
import { agendaBronnen, gevolgdeWegen, verkeerItems } from '@/lib/agenda-db';
import { bereik, binnenStraal, inBereik, plaatsVan, PRESETS, STATUS_NAAM, type Preset } from '@/lib/agenda-filter';
import { agenda, agendaKeuzes } from '@/lib/agenda-data';
import { instellingenVan } from '@/lib/instellingen';
import { vereisGebruiker } from '@/lib/sessie';
import { SOORT_NAAM } from '../../../scripts/connectors/datex2.mjs';

type Zoek = Promise<{ periode?: string; van?: string; tot?: string; status?: string; soort?: string; weg?: string; plaats?: string; straal?: string; weergave?: string }>;

const STATUS_KLEUR: Record<string, string> = { actief: '#dc2626', gepland: '#2563eb', opgeheven: '#64748b', geannuleerd: '#94a3b8' };
const SOORTEN = ['afsluiting', 'wegwerkzaamheden', 'ongeval', 'omleiding', 'brug', 'tunnel', 'file', 'obstakel', 'evenement', 'trein', 'tram', 'metro', 'bus'];

/**
 * Bereikbaarheid: afsluitingen, werkzaamheden, ongevallen en OV-storingen uit gekoppelde bronnen (zoals NDW).
 * Gefilterd op periode, plek en straal, gevolgde wegen, status en soort. Status is altijd die van nu.
 */
export default async function Bereikbaarheid({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const nu = new Date();
  const [alles, wegen, bronnen, inst] = await Promise.all([verkeerItems(nu, { metOpgeheven: z.status === 'alle' }), gevolgdeWegen(g.id), agendaBronnen('verkeer'), instellingenVan(g.id)]);
  const preset = (PRESETS.find((p) => p.id === z.periode)?.id ?? 'week') as Preset;
  const b = bereik(preset, nu, z.van, z.tot);
  const plaats = plaatsVan(z.plaats ?? inst.gebied?.id);
  const straal = Math.max(1, Math.min(300, Number(z.straal) || inst.straal_km || 25));
  const status = ['actief', 'gepland', 'alle'].includes(z.status ?? '') ? z.status! : 'actueel';
  const soorten = (z.soort ?? '').split(',').filter((s) => SOORTEN.includes(s));
  const lijst = alles
    .filter((v) => (z.weg === 'gevolgd' ? v.wegen.some((w) => wegen.includes(w)) : z.weg ? v.wegen.includes(z.weg) : binnenStraal(v, plaats, straal) || v.wegen.some((w) => wegen.includes(w))))
    .filter((v) => status === 'alle' || (status === 'actueel' ? v.status === 'actief' || v.status === 'gepland' : v.status === status))
    .filter((v) => v.status !== 'actief' ? inBereik({ start: v.start, eind: v.eind }, b, nu) || (status === 'alle' && v.status !== 'gepland') : true)
    .filter((v) => !soorten.length || soorten.includes(v.type))
    // Actief: gevolgde wegen en snelwegen eerst, dan ernst, dan het meest recent begonnen (langlopende werken zakken).
    // Gepland: eerstvolgende eerst.
    .sort((a, c) => (a.status === 'actief' ? 0 : 1) - (c.status === 'actief' ? 0 : 1)
      || (c.wegen.some((w) => wegen.includes(w)) ? 1 : 0) - (a.wegen.some((w) => wegen.includes(w)) ? 1 : 0)
      || (c.wegen.some((w) => /^A/.test(w)) ? 1 : 0) - (a.wegen.some((w) => /^A/.test(w)) ? 1 : 0)
      || (c.ernst === 'hoog' ? 1 : 0) - (a.ernst === 'hoog' ? 1 : 0)
      || (a.status === 'actief' ? String(c.start).localeCompare(String(a.start)) : String(a.start).localeCompare(String(c.start))));
  const actief = lijst.filter((v) => v.status === 'actief');
  const gepland = lijst.filter((v) => v.status === 'gepland');
  const voorbij = lijst.filter((v) => v.status === 'opgeheven' || v.status === 'geannuleerd');
  const geenBronnen = bronnen.length === 0;
  const voorbeeld = geenBronnen ? agenda().evenementen.filter((e) => e.categorie === 'verstoring') : [];
  const keuzes = geenBronnen ? await agendaKeuzes(g.id) : [];
  const hier = `/agenda?${new URLSearchParams(Object.entries(z).filter(([, v]) => v) as [string, string][])}`;
  const metWeergave = (w?: string) => `/agenda?${new URLSearchParams(Object.entries({ ...z, weergave: w }).filter(([, v]) => v) as [string, string][])}`;
  const opKaart = z.weergave === 'kaart';
  const dFmtK = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const filterActief = !!(z.soort || z.status || z.straal || z.periode || z.plaats);

  return (
    <main className="pagina met-agendadock">
      <Kop titel="Bereikbaarheid" sub={`${PRESETS.find((p) => p.id === preset)?.naam} · ${z.weg === 'gevolgd' ? 'gevolgde wegen' : z.weg ?? `${plaats.naam} +${straal} km`}`} />
      {wegen.length > 0 && <p className="snel-links">{wegen.map((w) => <Link key={w} className={`weg${z.weg === w ? ' weg-gevolgd' : ''}`} href={`/agenda?weg=${w}`}>{w}</Link>)}<Link className="chip" href="/agenda?weg=gevolgd">Alle gevolgde wegen</Link></p>}

      {geenBronnen && voorbeeld.length > 0 && <>
        <p className="voorbeeld">Nog geen verkeersbronnen gekoppeld; hieronder de voorbeeldset van 27 november. <Link href="/bronnen/voorstellen?type=verkeer">Bronnen zoeken</Link></p>
        {voorbeeld.map((e) => <EvenementKaart key={e.id} e={e} keuzes={keuzes} />)}
      </>}

      {!geenBronnen && <WeergaveKeuze lijst={metWeergave(undefined)} kaart={metWeergave('kaart')} actief={opKaart ? 'kaart' : 'lijst'} />}
      {!geenBronnen && lijst.length === 0 && <LeegAgenda bronnen={bronnen} totaal={alles.length} wat="verkeer" wisFilters="/agenda" />}
      {opKaart && lijst.length > 0 && <>
        <KaartWeergave midden={plaats} zoom={11} klein punten={lijst.filter((v) => v.lat != null && v.lon != null).slice(0, 600)
          // Actieve meldingen als laatste: die liggen dan bovenop.
          .sort((a, b) => (a.status === 'actief' ? 1 : 0) - (b.status === 'actief' ? 1 : 0)).map((v) => ({
          id: String(v.id), lat: v.lat!, lon: v.lon!, titel: verkeerTitel(v), kleur: STATUS_KLEUR[v.status] ?? '#64748b', href: `/agenda/verkeer/${v.id}`,
          sub: `${STATUS_NAAM[v.status]}${v.start ? ` · ${dFmtK.format(new Date(v.start))}` : ''}${v.eind ? ` – ${dFmtK.format(new Date(v.eind))}` : ''}`,
        }))} />
        <p className="zacht kaart-legenda"><span style={{ color: STATUS_KLEUR.actief }}>●</span> Nu actief <span style={{ color: STATUS_KLEUR.gepland }}>●</span> Gepland <span style={{ color: STATUS_KLEUR.opgeheven }}>●</span> Opgeheven · {lijst.filter((v) => v.lat != null).length} meldingen</p>
      </>}
      {!opKaart && actief.length > 0 && <section className="sectie"><h2>Nu actief <span className="zacht">({actief.length})</span></h2>{actief.slice(0, 60).map((v) => <VerkeerKaart key={v.id} v={v} gevolgd={wegen} />)}</section>}
      {!opKaart && gepland.length > 0 && <details className="sectie blok" open={actief.length === 0}><summary><strong>Gepland</strong> <span className="zacht">({gepland.length})</span></summary>{gepland.slice(0, 80).map((v) => <VerkeerKaart key={v.id} v={v} gevolgd={wegen} />)}</details>}
      {!opKaart && voorbij.length > 0 && <details className="sectie blok"><summary><strong>Opgeheven of geannuleerd</strong> <span className="zacht">({voorbij.length})</span></summary>{voorbij.slice(0, 40).map((v) => <VerkeerKaart key={v.id} v={v} gevolgd={wegen} />)}</details>}
      {!geenBronnen && <AgendaBronStatus bronnen={bronnen} type="verkeer" />}

      <AgendaDock actief="agenda">
        <DockKnop label="Wegen">
          <Paneel titel="Gevolgde wegen" icoon="volgen" label="Gevolgde wegen" actief={!!z.weg}>
            <p className="zacht">Volg wegen los van je woonplaats; meldingen op deze wegen verschijnen ook buiten de straal.</p>
            <ul className="compact-lijst">{wegen.map((w) => (
              <li key={w}><Link href={`/agenda?weg=${w}`}>{w}</Link>
                <form action={wegVolgen}><input type="hidden" name="weg" value={w} /><input type="hidden" name="wat" value="stop" /><input type="hidden" name="terug" value={hier} /><button className="chip chip-zacht">Niet meer volgen</button></form></li>
            ))}</ul>
            <form action={wegVolgen} className="knoppenrij">
              <input type="hidden" name="terug" value={hier} />
              <input name="weg" placeholder="A10" maxLength={4} aria-label="Weg" className="smal" />
              <button className="chip">Volgen</button>
            </form>
            <div className="snel-links">{['A10', 'A1', 'A2', 'A4', 'A9'].filter((w) => !wegen.includes(w)).map((w) => (
              <form key={w} action={wegVolgen}><input type="hidden" name="weg" value={w} /><input type="hidden" name="terug" value={hier} /><button className="chip">+ {w}</button></form>
            ))}</div>
          </Paneel>
        </DockKnop>
        <DockKnop label="Filters">
          <Paneel titel="Filters" icoon="filter" label="Filters" actief={filterActief}>
            <SchoonFormulier action="/agenda" className="formulier">
              {Object.entries(z).filter(([k, v]) => v && !['status', 'soort', 'periode', 'van', 'tot', 'plaats', 'straal'].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <PeriodePlekVelden preset={preset} van={z.van ?? b.van} tot={z.tot ?? b.tot} plaats={plaats.id} straal={straal} />
              <fieldset className="filtergroep"><legend>Status</legend><div className="keuzes">
                {[['', 'Actief en gepland'], ['actief', 'Nu actief'], ['gepland', 'Gepland'], ['alle', 'Ook opgeheven']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="status" value={k} defaultChecked={(z.status ?? '') === k} /><span>{n}</span></label>)}
              </div></fieldset>
              <label>Soort<select name="soort" defaultValue={z.soort ?? ''}><option value="">Alle soorten</option>{SOORTEN.map((s) => <option key={s} value={s}>{SOORT_NAAM[s]}</option>)}</select></label>
              <button className="knop knop-klein knop-hoofd">Toon</button>
              {filterActief && <Link className="chip chip-zacht" href="/agenda">Filters wissen</Link>}
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </main>
  );
}
