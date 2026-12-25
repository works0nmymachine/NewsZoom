import { Suspense } from 'react';
import { SectieLaden } from '@/components/sectie-laden';
import Link from 'next/link';
import { wegVolgen } from '@/app/acties-lezer';
import { AgendaDock, DockKnop } from '@/components/agenda-dock';
import { KaartWeergave } from '@/components/kaart-weergave';
import { PeriodePlekVelden } from '@/components/agenda-filtervelden';
import { verkeerTitel } from '@/components/agenda-kaarten';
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
import { rangschikVerkeer } from '@/lib/verkeer-presentatie';
import { richtingTekst } from '@/lib/verkeer-richting';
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
  return <main className="pagina met-agendadock">
    <Suspense fallback={<Kop titel="Bereikbaarheid" />}>
      <BereikbaarheidKop z={z} gebruiker={g.id} />
    </Suspense>
    <Suspense key={JSON.stringify(z)} fallback={<SectieLaden tekst={ov?'OV-meldingen laden…':'Wegmeldingen laden…'} />}>
      <BereikbaarheidInhoud z={z} gebruiker={g.id} />
    </Suspense>
  </main>;
}

async function BereikbaarheidKop({z,gebruiker}:{z:Awaited<Zoek>;gebruiker:string}) {
  const inst=await instellingenVan(gebruiker);
  const preset=(PRESETS.find(p=>p.id===z.periode)?.id??(z.modus==='ov'?'maand':'week')) as Preset;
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
  const preset = (PRESETS.find((p) => p.id === z.periode)?.id ?? (z.modus === 'ov' ? 'maand' : 'week')) as Preset;
  const b = bereik(preset, nu, z.van, z.tot);
  const plaats = plaatsVan(z.plaats ?? inst.gebied?.id);
  const straal = Math.max(1, Math.min(300, Number(z.straal) || inst.straal_km || 25));
  const status = ['actief', 'gepland', 'alle'].includes(z.status ?? '') ? z.status! : 'actueel';
  const soortenVoorModus=SOORTEN.filter(s=>OV_SOORTEN.includes(s)===ov);
  const soorten = (z.soort ?? '').split(',').filter((s) => soortenVoorModus.includes(s));
  const weg=ov?undefined:z.weg;
  const [alles,alleBronnen]=await Promise.all([verkeerItems(nu,{strict:true,metOpgeheven:true,modus,gebied:weg?undefined:{...plaats,straal},wegen:ov?[]:wegen,weg,tot:b.tot}),bronnenLaden]);
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  if(performance.now()-begin>250)console.info('[nz-perf] agenda',JSON.stringify({data_ms:Math.round(performance.now()-begin),meldingen:alles.length}));
  const ovBron=(b:typeof alleBronnen[number])=>b.connector==='ns'||/\b(ov|ns|gvb|htm|ret|arriva|connexxion|keolis|trein|tram|metro|bus)\b/i.test(b.naam);
  const bronIds=new Set(alles.flatMap(v=>v.bronIds??[v.bron]));
  const bronnen=alleBronnen.filter(b=>bronIds.has(b.id)||ovBron(b)===ov);
  // Basis: modus, plek of weg en periode. Status en soort kiezen daarna met tabs en chips (met aantallen).
  const basis = alles
    .filter(v=>isOv(v)===ov)
    .filter((v) => ov ? (v.lat==null||v.lon==null||binnenStraal(v,plaats,straal)) : weg === 'gevolgd' ? v.wegen.some((w) => wegen.includes(w)) : weg ? v.wegen.includes(weg) : binnenStraal(v, plaats, straal) || v.wegen.some((w) => wegen.includes(w)))
    .filter((v) => v.status === 'actief' || inBereik({ start: v.start, eind: v.eind }, b, nu) || v.status === 'opgeheven' || v.status === 'geannuleerd');
  const gebied={...plaats,straal};
  const perStatus = {
    actief: basis.filter((v) => v.status === 'actief'),
    gepland: basis.filter((v) => v.status === 'gepland'),
    voorbij: basis.filter((v) => v.status === 'opgeheven' || v.status === 'geannuleerd'),
  };
  const tab: keyof typeof perStatus = status === 'gepland' ? 'gepland' : status === 'alle' ? 'voorbij' : status === 'actief' || perStatus.actief.length || !perStatus.gepland.length ? 'actief' : 'gepland';
  const inTab = rangschikVerkeer(perStatus[tab], gebied, wegen);
  const soortTelling = [...inTab.reduce((m, v) => m.set(v.type, (m.get(v.type) ?? 0) + 1), new Map<string, number>())].sort((a, c) => c[1] - a[1]);
  const lijst = inTab.filter((v) => !soorten.length || soorten.includes(v.type));
  const geenBronnen = bronnen.length === 0;
  const voorbeeld = geenBronnen && !ov ? agenda().evenementen.filter((e) => e.categorie === 'verstoring') : [];
  const keuzes = geenBronnen && !ov ? await agendaKeuzes(gebruiker) : [];
  const hier = `/agenda?${new URLSearchParams(Object.entries(z).filter(([, v]) => v) as [string, string][])}`;
  const metWeergave = (w?: string) => `/agenda?${new URLSearchParams(Object.entries({ ...z, weergave: w }).filter(([, v]) => v) as [string, string][])}`;
  const opKaart = !ov && z.weergave === 'kaart';
  const limiet=Math.max(30,Math.min(300,Number(z.meer)||30));
  const url=(extra:Record<string,string|undefined>)=>'/agenda?'+new URLSearchParams(Object.entries({...z,modus,...extra}).filter(([,v])=>v) as [string,string][]);
  // Naar een andere plek of modus: soort, status, weergave en paginering opnieuw.
  const naar=(extra:Record<string,string|undefined>)=>url({soort:undefined,status:undefined,weergave:undefined,meer:undefined,...extra});
  const dFmtK = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const filterActief = !!(z.straal || z.periode || z.plaats);
  const TAB_NAAM = { actief: 'Nu', gepland: 'Gepland', voorbij: 'Voorbij' } as const;

  return (
    <>
      <nav className="chip-rij" aria-label="Waar">
        <Link prefetch={false} className="chip" aria-current={!ov && !weg ? 'page' : undefined} href={naar({ modus: 'weg', weg: undefined })}>In de buurt</Link>
        {wegen.map((w) => <Link prefetch={false} key={w} className="chip" aria-current={!ov && weg === w ? 'page' : undefined} href={naar({ modus: 'weg', weg: w })}>{w}</Link>)}
        {wegen.length > 1 && <Link prefetch={false} className="chip" aria-current={!ov && weg === 'gevolgd' ? 'page' : undefined} href={naar({ modus: 'weg', weg: 'gevolgd' })}>Alle gevolgde</Link>}
        <Link prefetch={false} className="chip" aria-current={ov ? 'page' : undefined} href={naar({ modus: 'ov', weg: undefined })}>OV</Link>
      </nav>
      {ov && <p className="zacht">Trein, tram, metro en bus. Meldingen zonder locatie worden landelijk getoond.</p>}

      {geenBronnen && voorbeeld.length > 0 && <>
        <p className="voorbeeld">Nog geen verkeersbronnen gekoppeld; hieronder de voorbeeldset van 27 november. <Link href="/bronnen/voorstellen?type=verkeer">Bronnen zoeken</Link></p>
        {voorbeeld.map((e) => <EvenementKaart key={e.id} e={e} keuzes={keuzes} />)}
      </>}

      {!geenBronnen && (
        <div className="verkeer-balk">
          <nav className="segmenten segmenten-klein" aria-label="Status">
            {(['actief', 'gepland', 'voorbij'] as const).map((t) => (
              <Link prefetch={false} key={t} href={url({ status: t === 'actief' ? 'actief' : t === 'gepland' ? 'gepland' : 'alle', soort: undefined, meer: undefined })} aria-current={tab === t ? 'page' : undefined}>
                {TAB_NAAM[t]} <span className="aantal">{perStatus[t].length}</span>
              </Link>
            ))}
          </nav>
          {!ov && <Link prefetch={false} className="chip chip-klein" href={opKaart ? metWeergave(undefined) : metWeergave('kaart')}>{opKaart ? 'Lijst' : 'Kaart'}</Link>}
        </div>
      )}
      {soortTelling.length > 1 && (
        <nav className="chip-rij" aria-label="Soort">
          <Link prefetch={false} className="chip chip-klein" aria-current={!soorten.length ? 'page' : undefined} href={url({ soort: undefined, meer: undefined })}>Alles {inTab.length}</Link>
          {soortTelling.map(([s, n]) => <Link prefetch={false} key={s} className="chip chip-klein" aria-current={soorten.includes(s) ? 'page' : undefined} href={url({ soort: soorten.includes(s) ? undefined : s, meer: undefined })}>{SOORT_NAAM[s] ?? s} {n}</Link>)}
        </nav>
      )}

      {lijst.length === 0 && (ov&&geenBronnen?<p className="leeg">Nog geen OV-bron gekoppeld. <Link href="/bronnen/voorstellen?type=verkeer">Bronnen zoeken</Link></p>:basis.length===0?<LeegAgenda bronnen={bronnen} totaal={alles.length} wat="verkeer" wisFilters={`/agenda?modus=${modus}`} />:<p className="leeg">Geen meldingen met deze status.</p>)}
      {opKaart && lijst.length > 0 && <>
        <KaartWeergave midden={plaats} zoom={11} klein punten={lijst.filter((v) => v.lat != null && v.lon != null).slice(0, 600).map((v) => ({
          id: String(v.id), lat: v.lat!, lon: v.lon!, titel: verkeerTitel(v), kleur: STATUS_KLEUR[v.status] ?? '#64748b', href: `/agenda/verkeer/${v.id}`,
          sub: `${STATUS_NAAM[v.status]}${v.start ? ` · ${dFmtK.format(new Date(v.start))}` : ''}${v.eind ? ` – ${dFmtK.format(new Date(v.eind))}` : ''}`,
        }))} />
        <p className="zacht kaart-legenda">{lijst.filter((v) => v.lat != null).length} meldingen op de kaart</p>
      </>}
      {!opKaart && lijst.length > 0 && (
        <ul className="verkeer-rijen">
          {lijst.slice(0, limiet).map((v) => <VerkeerRij key={v.id} v={v} gevolgd={wegen} buiten={!ov && !binnenStraal(v, gebied, straal)} />)}
        </ul>
      )}
      {!opKaart && lijst.length > limiet && <p><Link className="chip" prefetch={false} scroll={false} href={url({meer:String(limiet+50)})}>Meer meldingen ({lijst.length - limiet})</Link></p>}
      {!geenBronnen && <AgendaBronStatus bronnen={bronnen} type="verkeer" />}

      <AgendaDock actief="agenda">
        {!ov&&<DockKnop label="Wegen">
          <Paneel titel="Gevolgde wegen" icoon="volgen" label="Gevolgde wegen" actief={wegen.length > 0}>
            <p className="zacht">Meldingen op deze wegen zie je ook buiten je straal. Tik bovenaan op een weg om alleen die te zien.</p>
            {wegen.length > 0 && <div className="snel-links">{wegen.map((w) => (
              <form key={w} action={wegVolgen}><input type="hidden" name="weg" value={w} /><input type="hidden" name="wat" value="stop" /><input type="hidden" name="terug" value={hier} />
                <button className="chip" aria-label={`${w} niet meer volgen`}>{w} ✕</button></form>
            ))}</div>}
            <form action={wegVolgen} className="weg-toevoegen">
              <input type="hidden" name="terug" value={hier} />
              <input name="weg" placeholder="Bijv. A7" maxLength={4} aria-label="Weg" autoCapitalize="characters" />
              <button className="knop knop-klein knop-hoofd">Volgen</button>
            </form>
            <div className="snel-links">{['A10', 'A1', 'A2', 'A4', 'A5', 'A7', 'A8', 'A9'].filter((w) => !wegen.includes(w)).map((w) => (
              <form key={w} action={wegVolgen}><input type="hidden" name="weg" value={w} /><input type="hidden" name="terug" value={hier} /><button className="chip chip-zacht">+ {w}</button></form>
            ))}</div>
          </Paneel>
        </DockKnop>}
        <DockKnop label="Filters">
          <Paneel titel="Periode en plek" icoon="filter" label="Periode en plek" actief={filterActief}>
            <SchoonFormulier action="/agenda" className="formulier">
              {Object.entries(z).filter(([k, v]) => v && !['periode', 'van', 'tot', 'plaats', 'straal','meer','modus'].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <input type="hidden" name="modus" value={modus}/>
              <PeriodePlekVelden preset={preset} van={z.van ?? b.van} tot={z.tot ?? b.tot} plaats={plaats.id} straal={straal} />
              <button className="knop knop-klein knop-hoofd">Toon</button>
              {filterActief && <Link className="chip chip-zacht" href={`/agenda?modus=${modus}`}>Standaard</Link>}
            </SchoonFormulier>
          </Paneel>
        </DockKnop>
      </AgendaDock>
    </>
  );
}

const tKort = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
const dKort = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'short' });
const zelfdeDag = (a: Date, c: Date) => dKort.format(a) === dKort.format(c);
const moment = (iso: string, nu: Date) => { const d = new Date(iso); return zelfdeDag(d, nu) ? tKort.format(d) : `${dKort.format(d)} ${tKort.format(d)}`; };

/** Eén melding als compacte rij: weg, wat en waar, en wanneer. Tik voor details en kaart. */
function VerkeerRij({ v, gevolgd, buiten }: { v: import('@/lib/agenda-db').VerkeerItem; gevolgd: string[]; buiten: boolean }) {
  const nu = new Date();
  const wegenV = v.wegen.slice(0, 2);
  const plek = v.adres || v.plaats || null;
  const wat = SOORT_NAAM[v.type] ?? 'Melding';
  const richting = richtingTekst(v);
  const ov = isOv(v);
  const tijd = v.status === 'actief'
    ? [v.start ? `sinds ${moment(v.start, nu)}` : null, v.eind ? `tot ${moment(v.eind, nu)}` : null].filter(Boolean).join(' · ')
    : v.start ? `${moment(v.start, nu)}${v.eind ? ` – ${moment(v.eind, nu)}` : ''}` : 'tijd onbekend';
  return (
    <li className={`verkeer-rij status-${v.status} ernst-${v.ernst}`}>
      <Link prefetch={false} href={`/agenda/verkeer/${v.id}`}>
        <span className="verkeer-rij-wegen">{wegenV.length ? wegenV.map((w) => <span key={w} className={`weg${gevolgd.includes(w) ? ' weg-gevolgd' : ''}`}>{w}</span>) : ov ? <span className="weg">{wat}</span> : <span className="weg weg-geen" aria-hidden="true">•</span>}</span>
        <span className="verkeer-rij-tekst">
          {ov ? <strong>{v.titel}</strong> : <strong>{wat}{v.ernst === 'hoog' && !/afsluiting/i.test(wat) ? ' · dicht' : ''}</strong>}{!ov && plek ? <span className="zacht"> · {plek}</span> : null}
          {ov && v.beschrijving && v.beschrijving.replace(/\.$/, '') !== v.titel && <span className="zacht verkeer-rij-uitleg">{v.beschrijving}</span>}
          {!ov && richting && <span className="verkeer-richting">{v.koers != null && v.richting !== 'beide' ? <span className="pijl" style={{ transform: `rotate(${Math.round(v.koers)}deg)` }} aria-hidden="true">↑</span> : <span className="pijl" aria-hidden="true">{richting === 'beide richtingen' ? '⇅' : '→'}</span>}{richting}</span>}
          <span className="verkeer-rij-tijd">{tijd}{buiten ? ' · buiten je gebied' : ''}{(v.meldingen ?? 1) > 1 ? ` · ${v.meldingen} meldingen` : ''}</span>
        </span>
      </Link>
    </li>
  );
}
