import { Suspense } from 'react';
import { SectieLaden } from '@/components/sectie-laden';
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
import { isOv,OV_SOORTEN } from '@/lib/verkeer-groepen.mjs';
import { groepeerVerkeerOpType, rangschikVerkeer } from '@/lib/verkeer-presentatie';
import { SOORT_NAAM } from '../../../scripts/connectors/datex2.mjs';

type Zoek = Promise<{ periode?: string; van?: string; tot?: string; status?: string; soort?: string; weg?: string; plaats?: string; straal?: string; weergave?: string; modus?: string; meer?:string }>;

const STATUS_KLEUR: Record<string, string> = { actief: '#dc2626', gepland: '#2563eb', opgeheven: '#64748b', geannuleerd: '#94a3b8' };
const SOORTEN = ['afsluiting', 'wegwerkzaamheden', 'ongeval', 'omleiding', 'brug', 'tunnel', 'file', 'obstakel', 'evenement', 'trein', 'tram', 'metro', 'bus'];

/**
 * Bereikbaarheid: afsluitingen, werkzaamheden, ongevallen en OV-storingen uit gekoppelde bronnen (zoals NDW).
 * Gefilterd op periode, plek en straal, gevolgde wegen, status en soort. Status is altijd die van nu.
 */
export default async function Bereikbaarheid({ searchParams }: { searchParams: Zoek }) {
  const [z,g]=await Promise.all([searchParams,vereisGebruiker()]);
  const modus=z.modus==='ov'?'ov':'weg';
  const ov=modus==='ov';
  const wissel=(m:string)=>'/agenda?'+new URLSearchParams(Object.entries({...z,modus:m,weg:undefined,soort:undefined,weergave:undefined,meer:undefined}).filter(([,v])=>v) as [string,string][]);
  return <main className="pagina met-agendadock">
    <Suspense fallback={<Kop titel="Bereikbaarheid" />}>
      <BereikbaarheidKop z={z} gebruiker={g.id} />
    </Suspense>
      <nav className="segmenten bereikbaarheid-modi" aria-label="Vervoer"><Link prefetch={false} href={wissel('weg')} aria-current={!ov?'page':undefined}>Auto / weg</Link><Link prefetch={false} href={wissel('ov')} aria-current={ov?'page':undefined}>OV</Link></nav>
      {ov&&<p className="zacht">Trein, tram, metro en bus. Meldingen zonder locatie worden landelijk getoond; alleen gekoppelde bronnen leveren meldingen.</p>}
    <Suspense key={JSON.stringify(z)} fallback={<SectieLaden tekst={ov?'OV-meldingen laden…':'Wegmeldingen laden…'} />}>
      <BereikbaarheidInhoud z={z} gebruiker={g.id} />
    </Suspense>
  </main>;
}

async function BereikbaarheidKop({z,gebruiker}:{z:Awaited<Zoek>;gebruiker:string}) {
  const inst=await instellingenVan(gebruiker);
  const preset=(PRESETS.find(p=>p.id===z.periode)?.id??'week') as Preset;
  const ov=z.modus==='ov';
  const weg=ov?undefined:z.weg;
  const plaats=plaatsVan(z.plaats??inst.gebied?.id);
  const straal=Math.max(1,Math.min(300,Number(z.straal)||inst.straal_km||25));
  return <Kop titel="Bereikbaarheid" sub={`${PRESETS.find((p) => p.id === preset)?.naam} · ${ov?'OV · ook landelijke meldingen zonder locatie':weg === 'gevolgd' ? 'gevolgde wegen' : weg ?? `${plaats.naam} +${straal} km`}`} />;
}

async function BereikbaarheidInhoud({z,gebruiker}:{z:Awaited<Zoek>;gebruiker:string}) {
  const nu = new Date();
  const modus=z.modus==='ov'?'ov':'weg';
  const ov=modus==='ov';
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  const begin=performance.now();
  const bronnenLaden=agendaBronnen('verkeer');
  const [wegen, inst] = await Promise.all([gevolgdeWegen(gebruiker), instellingenVan(gebruiker)]);
  const preset = (PRESETS.find((p) => p.id === z.periode)?.id ?? 'week') as Preset;
  const b = bereik(preset, nu, z.van, z.tot);
  const plaats = plaatsVan(z.plaats ?? inst.gebied?.id);
  const straal = Math.max(1, Math.min(300, Number(z.straal) || inst.straal_km || 25));
  const status = ['actief', 'gepland', 'alle'].includes(z.status ?? '') ? z.status! : 'actueel';
  const soortenVoorModus=SOORTEN.filter(s=>OV_SOORTEN.includes(s)===ov);
  const soorten = (z.soort ?? '').split(',').filter((s) => soortenVoorModus.includes(s));
  const weg=ov?undefined:z.weg;
  const [alles,alleBronnen]=await Promise.all([verkeerItems(nu,{strict:true,metOpgeheven:z.status==='alle',modus,gebied:weg?undefined:{...plaats,straal},wegen:ov?[]:wegen,weg,tot:b.tot}),bronnenLaden]);
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  if(performance.now()-begin>250)console.info('[nz-perf] agenda',JSON.stringify({data_ms:Math.round(performance.now()-begin),meldingen:alles.length}));
  const ovBron=(b:typeof alleBronnen[number])=>b.connector==='ns'||/\b(ov|ns|gvb|htm|ret|arriva|connexxion|keolis|trein|tram|metro|bus)\b/i.test(b.naam);
  const bronIds=new Set(alles.flatMap(v=>v.bronIds??[v.bron]));
  const bronnen=alleBronnen.filter(b=>bronIds.has(b.id)||ovBron(b)===ov);
  const lijst = alles
    .filter(v=>isOv(v)===ov)
    .filter((v) => ov ? (v.lat==null||v.lon==null||binnenStraal(v,plaats,straal)) : weg === 'gevolgd' ? v.wegen.some((w) => wegen.includes(w)) : weg ? v.wegen.includes(weg) : binnenStraal(v, plaats, straal) || v.wegen.some((w) => wegen.includes(w)))
    .filter((v) => status === 'alle' || (status === 'actueel' ? v.status === 'actief' || v.status === 'gepland' : v.status === status))
    .filter((v) => v.status !== 'actief' ? inBereik({ start: v.start, eind: v.eind }, b, nu) || (status === 'alle' && v.status !== 'gepland') : true)
    .filter((v) => !soorten.length || soorten.includes(v.type))
  const gebied={...plaats,straal};
  const actief = rangschikVerkeer(lijst.filter((v) => v.status === 'actief'), gebied, wegen);
  const gepland = rangschikVerkeer(lijst.filter((v) => v.status === 'gepland'), gebied, wegen);
  const voorbij = rangschikVerkeer(lijst.filter((v) => v.status === 'opgeheven' || v.status === 'geannuleerd'), gebied, wegen);
  const geenBronnen = bronnen.length === 0;
  const voorbeeld = geenBronnen && !ov ? agenda().evenementen.filter((e) => e.categorie === 'verstoring') : [];
  const keuzes = geenBronnen && !ov ? await agendaKeuzes(gebruiker) : [];
  const hier = `/agenda?${new URLSearchParams(Object.entries(z).filter(([, v]) => v) as [string, string][])}`;
  const metWeergave = (w?: string) => `/agenda?${new URLSearchParams(Object.entries({ ...z, weergave: w }).filter(([, v]) => v) as [string, string][])}`;
  const opKaart = !ov && z.weergave === 'kaart';
  const limiet=Math.max(25,Math.min(150,Number(z.meer)||25));
  const url=(extra:Record<string,string|undefined>)=>'/agenda?'+new URLSearchParams(Object.entries({...z,modus,...extra}).filter(([,v])=>v) as [string,string][]);
  const dFmtK = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const filterActief = !!(z.soort || z.status || z.straal || z.periode || z.plaats || weg);
  const wegKeuzes=[...new Set([...wegen,...alles.flatMap(v=>v.wegen)])].sort((a,b)=>a.localeCompare(b,'nl',{numeric:true}));

  return (
    <>
      {!ov&&wegen.length > 0 && <p className="snel-links">{wegen.map((w) => <Link key={w} className={`weg${z.weg === w ? ' weg-gevolgd' : ''}`} href={url({weg:w,meer:undefined})}>{w}</Link>)}<Link className="chip" href={url({weg:"gevolgd",meer:undefined})}>Alle gevolgde wegen</Link></p>}

      {geenBronnen && voorbeeld.length > 0 && <>
        <p className="voorbeeld">Nog geen verkeersbronnen gekoppeld; hieronder de voorbeeldset van 27 november. <Link href="/bronnen/voorstellen?type=verkeer">Bronnen zoeken</Link></p>
        {voorbeeld.map((e) => <EvenementKaart key={e.id} e={e} keuzes={keuzes} />)}
      </>}

      {!ov && !geenBronnen && <WeergaveKeuze lijst={metWeergave(undefined)} kaart={metWeergave('kaart')} actief={opKaart ? 'kaart' : 'lijst'} />}
      {lijst.length === 0 && (ov&&geenBronnen?<p className="leeg">Nog geen OV-bron gekoppeld. <Link href="/bronnen/voorstellen?type=verkeer">Bronnen zoeken</Link></p>:<LeegAgenda bronnen={bronnen} totaal={alles.length} wat="verkeer" wisFilters={`/agenda?modus=${modus}`} />)}
      {opKaart && lijst.length > 0 && <>
        <KaartWeergave midden={plaats} zoom={11} klein punten={lijst.filter((v) => v.lat != null && v.lon != null).slice(0, 600)
          // Actieve meldingen als laatste: die liggen dan bovenop.
          .sort((a, b) => (a.status === 'actief' ? 1 : 0) - (b.status === 'actief' ? 1 : 0)).map((v) => ({
          id: String(v.id), lat: v.lat!, lon: v.lon!, titel: verkeerTitel(v), kleur: STATUS_KLEUR[v.status] ?? '#64748b', href: `/agenda/verkeer/${v.id}`,
          sub: `${STATUS_NAAM[v.status]}${v.start ? ` · ${dFmtK.format(new Date(v.start))}` : ''}${v.eind ? ` – ${dFmtK.format(new Date(v.eind))}` : ''}`,
        }))} />
        <p className="zacht kaart-legenda"><span style={{ color: STATUS_KLEUR.actief }}>●</span> Nu actief <span style={{ color: STATUS_KLEUR.gepland }}>●</span> Gepland <span style={{ color: STATUS_KLEUR.opgeheven }}>●</span> Opgeheven · {lijst.filter((v) => v.lat != null).length} meldingen</p>
      </>}
      {!opKaart && actief.length > 0 && <section className="sectie"><h2>Nu actief <span className="zacht">({actief.length})</span></h2><VerkeerTypeGroepen items={actief} limiet={limiet} gevolgd={wegen} gebied={gebied}/></section>}
      {!opKaart && gepland.length > 0 && <details className="sectie blok" open={actief.length === 0}><summary><strong>Gepland</strong> <span className="zacht">({gepland.length})</span></summary><VerkeerTypeGroepen items={gepland} limiet={limiet} gevolgd={wegen} gebied={gebied}/></details>}
      {!opKaart && voorbij.length > 0 && <details className="sectie blok"><summary><strong>Opgeheven of geannuleerd</strong> <span className="zacht">({voorbij.length})</span></summary><VerkeerTypeGroepen items={voorbij} limiet={limiet} gevolgd={wegen} gebied={gebied}/></details>}
      {!opKaart && [actief,gepland,voorbij].some(a=>a.length>limiet)&&limiet<150&&<p><Link className="chip" prefetch={false} href={url({meer:String(limiet+25)})}>Meer meldingen tonen</Link></p>}
      {!geenBronnen && <AgendaBronStatus bronnen={bronnen} type="verkeer" />}

      <AgendaDock actief="agenda">
        {!ov&&<DockKnop label="Wegen">
          <Paneel titel="Gevolgde wegen" icoon="volgen" label="Gevolgde wegen" actief={!!z.weg}>
            <p className="zacht">Volg wegen los van je woonplaats; meldingen op deze wegen verschijnen ook buiten de straal.</p>
            <ul className="compact-lijst">{wegen.map((w) => (
              <li key={w}><Link href={url({weg:w,meer:undefined})}>{w}</Link>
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
        </DockKnop>}
        <DockKnop label="Filters">
          <Paneel titel="Filters" icoon="filter" label="Filters" actief={filterActief}>
            <SchoonFormulier action="/agenda" className="formulier">
              {Object.entries(z).filter(([k, v]) => v && !['status', 'soort', 'periode', 'van', 'tot', 'plaats', 'straal','meer','modus','weg'].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <input type="hidden" name="modus" value={modus}/>
              <PeriodePlekVelden preset={preset} van={z.van ?? b.van} tot={z.tot ?? b.tot} plaats={plaats.id} straal={straal} />
              <fieldset className="filtergroep"><legend>Status</legend><div className="keuzes">
                {[['', 'Actief en gepland'], ['actief', 'Nu actief'], ['gepland', 'Gepland'], ['alle', 'Ook opgeheven']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="status" value={k} defaultChecked={(z.status ?? '') === k} /><span>{n}</span></label>)}
              </div></fieldset>
              {!ov&&<label>Weg<select name="weg" defaultValue={weg??''}><option value="">Alle wegen in mijn gebied</option><option value="gevolgd">Alle gevolgde wegen</option>{wegKeuzes.map(w=><option key={w} value={w}>{w}</option>)}</select></label>}
              <label>Soort<select name="soort" defaultValue={z.soort ?? ''}><option value="">Alle soorten</option>{soortenVoorModus.map((s) => <option key={s} value={s}>{SOORT_NAAM[s]}</option>)}</select></label>
              <button className="knop knop-klein knop-hoofd">Toon</button>
              {filterActief && <Link className="chip chip-zacht" href={`/agenda?modus=${modus}`}>Filters wissen</Link>}
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </>
  );
}

function VerkeerTypeGroepen({items,limiet,gevolgd,gebied}:{items:import('@/lib/agenda-db').VerkeerItem[];limiet:number;gevolgd:string[];gebied:{lat:number;lon:number;naam:string;straal:number}}) {
  const zichtbaar=new Set(items.slice(0,limiet).map(v=>v.id));
  const binnen=items.filter(v=>binnenStraal(v,gebied,gebied.straal));
  const buiten=items.filter(v=>!binnenStraal(v,gebied,gebied.straal));
  const binnenZichtbaar=binnen.some(v=>zichtbaar.has(v.id));
  const buitenZichtbaar=buiten.some(v=>zichtbaar.has(v.id));
  const buitenGevolgd=buiten.some(v=>v.wegen.some(w=>gevolgd.includes(w)));
  const groepen=(deel:typeof items)=>groepeerVerkeerOpType(deel).map(g=>{
    const kaarten=g.items.filter(v=>zichtbaar.has(v.id));
    if(!kaarten.length)return null;
    return <details className="verkeer-typegroep" key={g.type} open={g.type!=='obstakel'}>
      <summary><strong>{SOORT_NAAM[g.type]??g.type}</strong> <span className="zacht">({g.items.length})</span></summary>
      {kaarten.map(v=><VerkeerKaart key={v.id} v={v} gevolgd={gevolgd}/>)}
    </details>;
  });
  return <>
    {binnenZichtbaar&&<div className="verkeer-gebied"><h3>{gebied.naam} +{gebied.straal} km <span className="zacht">({binnen.length})</span></h3>{groepen(binnen)}</div>}
    {buitenZichtbaar&&<div className="verkeer-gebied verkeer-buiten"><h3>{buitenGevolgd?'Gevolgde wegen buiten het gebied':'Overige meldingen'} <span className="zacht">({buiten.length})</span></h3>{groepen(buiten)}</div>}
  </>;
}
