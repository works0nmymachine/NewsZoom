import { Suspense } from 'react';
import { SectieLaden } from '@/components/sectie-laden';
import Link from 'next/link';
import { scanStarten, sectieInstellen, samenvattingenVernieuwen } from '@/app/acties-lezer';
import { BerichtKaart } from '@/components/bericht-kaart';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Icoon } from '@/components/iconen';
import { KlapSectie } from '@/components/klap-sectie';
import { Kop } from '@/components/kop';
import { LokaleTijd } from '@/components/lokale-tijd';
import { VandaagSortering } from '@/components/vandaag-sortering';
import { VerkeerKaart } from '@/components/agenda-kaarten';
import { Paneel } from '@/components/paneel';
import { ScrollHerstel } from '@/components/scroll-herstel';
import { verkeerVoorVandaag } from '@/lib/agenda-db';
import { plaatsVan } from '@/lib/agenda-filter';
import { versheid } from '@/lib/feeds';
import { pool } from '@/lib/db';
import { gevolgd } from '@/lib/filters';
import { GEBIEDEN, noemtGebied } from '@/lib/gebieden';
import type { Item } from '@/lib/inhoud';
import { bezoek, instellingenVan } from '@/lib/instellingen';
import { vereisGebruiker } from '@/lib/sessie';
import { paginaContext } from '@/lib/pagina';
import { metOntdekking } from '@/lib/persoonlijk';
import { sectiesVan, snelkoppelingenVoor, type Sectie } from '@/lib/secties';
import { kaarten, reden, recent, sorteerKaarten, top, type Kaart } from '@/lib/selectie';
import { datumLang, tijd } from '@/lib/weergave';

const UREN = 36; // Vandaag toont het nieuws van de afgelopen anderhalve dag; is dat te weinig, dan het nieuwste
const normaal = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

type Zoek = Promise<{ meer?: string; samenvatting?: string; indeling?: string }>;

const RUBRIEKEN = [
  {
    "id": "politiek",
    "titel": "Politiek",
    "onderwerpen": [
      "binnenland-politiek",
      "gemeentepolitiek",
      "internationale-politiek"
    ]
  },
  {
    "id": "economie",
    "titel": "Economie",
    "onderwerpen": [
      "economie"
    ]
  },
  {
    "id": "sport",
    "titel": "Sport",
    "onderwerpen": [
      "sport"
    ]
  },
  {
    "id": "cultuur",
    "titel": "Cultuur",
    "onderwerpen": [
      "cultuur"
    ]
  },
  {
    "id": "technologie",
    "titel": "Technologie",
    "onderwerpen": [
      "techniek"
    ]
  },
  {
    "id": "wetenschap",
    "titel": "Wetenschap",
    "onderwerpen": [
      "wetenschap"
    ]
  },
  {
    "id": "conflict",
    "titel": "Oorlog en conflict",
    "onderwerpen": [
      "oorlog-en-conflict"
    ]
  },
  {
    "id": "veiligheid",
    "titel": "Veiligheid en rechtspraak",
    "onderwerpen": [
      "veiligheid",
      "rechtspraak"
    ]
  },
  {
    "id": "gezondheid",
    "titel": "Gezondheid",
    "onderwerpen": [
      "zorg"
    ]
  },
  {
    "id": "klimaat",
    "titel": "Klimaat en weer",
    "onderwerpen": [
      "klimaat"
    ]
  },
  {
    "id": "maatschappij",
    "titel": "Maatschappij",
    "onderwerpen": [
      "wonen",
      "onderwijs"
    ]
  },
  {
    "id": "verkeer",
    "titel": "Verkeer",
    "onderwerpen": [
      "verkeer"
    ]
  },
  {
    "id": "showbizz",
    "titel": "Showbizz",
    "onderwerpen": [
      "showbizz"
    ]
  },
  {
    "id": "overig",
    "titel": "Overig nieuws",
    "onderwerpen": []
  }
];

function rubriekVan(item: Item): string {
  // Gebruik het sterkste herkende onderwerp; één hoofdgroep voorkomt dubbele kaarten.
  for (const onderwerp of item.onderwerpen) {
    const rubriek = RUBRIEKEN.find(r => r.onderwerpen.includes(onderwerp));
    if (rubriek) return rubriek.id;
  }
  return 'overig';
}

/**
 * Vandaag: breaking bovenaan (compact), daarna Volgen en de secties van de lezer, in eigen volgorde en aantallen.
 * Standaard nieuwste eerst onder de geschikte berichten; Meest relevant via de schakelaar. Meer laden blijft op
 * deze pagina. Elk bericht staat maar in één sectie.
 */
export default async function Vandaag({ searchParams }: { searchParams: Zoek }) {
  const [z, gebruiker] = await Promise.all([searchParams, vereisGebruiker()]);
  const nu = new Date();
  return <main className="pagina vandaag">
    <ScrollHerstel sleutel="vandaag" />
    <Suspense fallback={<Kop titel="Vandaag" sub={datumLang(nu)} />}>
      <VandaagKop nu={nu} />
    </Suspense>
    <Suspense fallback={<SectieLaden tekst="Status samenvattingen laden…" />}>
      <SamenvattingStatus gebruiker={gebruiker.id} z={z} />
    </Suspense>
    <nav className="segmenten" aria-label="Nieuwsindeling">
      <Link href="/" prefetch={false} aria-current={z.indeling !== 'categorie' ? 'page' : undefined}>Regio</Link>
      <Link href="/?indeling=categorie" prefetch={false} aria-current={z.indeling === 'categorie' ? 'page' : undefined}>Categorie</Link>
    </nav>
    <Suspense fallback={<SectieLaden tekst="Nieuws laden…" />}>
      <VandaagNieuws z={z} gebruiker={gebruiker.id} nu={nu} />
    </Suspense>
  </main>;
}

async function VandaagKop({ nu }: { nu: Date }) {
  return <Kop titel="Vandaag" sub={datumLang(nu)} versheid={await versheid()} />;
}

async function SamenvattingStatus({ gebruiker, z }: { gebruiker: string; z: Awaited<Zoek> }) {
  const samenvattingRonde = await pool().query(`SELECT r.soort, r.status, r.aangevraagd_at, r.gestart_at, r.klaar_at, r.nieuw, r.fout,
      (SELECT count(*)::int FROM nz_ai_taken t WHERE t.taak = 'samenvatting'
         AND t.invoer->>'geplande_ronde' = r.id::text AND t.status <> 'klaar') AS resterend
      FROM nz_samenvatting_rondes r WHERE r.soort = 'gepland' OR r.gebruiker = $1
      ORDER BY r.aangevraagd_at DESC LIMIT 1`, [gebruiker])
      .then((r) => r.rows[0] ?? null).catch(() => null);
  return <>
      <div className="vandaag-samenvatting">
        <span className="zacht">
          Rondes 06:00 · 12:00 · 18:00
          {samenvattingRonde?.klaar_at && <> · Laatste update <LokaleTijd iso={new Date(samenvattingRonde.klaar_at).toISOString()} fallback={`${datumLang(new Date(samenvattingRonde.klaar_at))} ${tijd(new Date(samenvattingRonde.klaar_at))}`} /></>}
          {samenvattingRonde?.status === 'wachtend' || samenvattingRonde?.status === 'bezig' ? ' · Wordt verwerkt' : ''}
          {samenvattingRonde?.status === 'klaar' && Number(samenvattingRonde.resterend) > 0 ? ` · ${samenvattingRonde.resterend} samenvattingen nog in verwerking` : ''}
          {samenvattingRonde?.status === 'klaar' && samenvattingRonde.fout ? ' · Bronnen gebundeld; AI-samenvattingen niet beschikbaar' : ''}
          {samenvattingRonde?.status === 'mislukt' ? ' · Laatste ronde mislukt' : ''}
        </span>
        <form action={samenvattingenVernieuwen}>
          <button type="submit" className="knop knop-klein knop-zacht">Samenvattingen vernieuwen</button>
        </form>
      </div>
      {z.samenvatting === 'ingepland' && <p className="zacht" role="status">Handmatige samenvattingsronde aangevraagd. De worker verwerkt nieuwe artikelgroepen op de achtergrond.</p>}
      {z.samenvatting === 'recent' && <p className="zacht" role="status">Er is onlangs al een handmatige ronde aangevraagd. Probeer over enkele minuten opnieuw.</p>}
  </>;
}

async function VandaagNieuws({ z, gebruiker, nu }: { z: Awaited<Zoek>; gebruiker: string; nu: Date }) {
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  const start=performance.now();
  const context=paginaContext();
  const instellingenLaden=instellingenVan(gebruiker);
  const verkeerLaden=instellingenLaden.then(async instellingen=>{
    const p=plaatsVan(instellingen.gebied?.id);
    const plek={naam:p.naam,lat:p.lat,lon:p.lon,straal_km:instellingen.straal_km};
    const [lokaal, landelijk]=await Promise.all([
      instellingen.gebied ? verkeerVoorVandaag(plek,nu) : Promise.resolve([]),
      verkeerVoorVandaag(plek,nu,'vandaag-nederland'),
    ]);
    return { lokaal, landelijk:landelijk.filter(v=>!lokaal.some(l=>l.id===v.id)) };
  }).catch(e=>{console.error('VandaagVerkeer',e);return null;});
  const [instellingen, vorigBezoek, secties, snel, {regels,inhoud,profiel,opties}, leesRijen] = await Promise.all([
    instellingenLaden, bezoek(gebruiker), sectiesVan(gebruiker), snelkoppelingenVoor(gebruiker,'vandaag'), context,
    pool().query('SELECT gebeurtenis,versie FROM nz_gebeurtenis_leesstatus WHERE gebruiker=$1',[gebruiker]).catch(()=>({rows:[]})),
  ]);
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  const contextKlaar=performance.now();
  const [meerId, meerN] = (z.meer ?? '').split(':');
  const gelezen = new Map<string,number>(leesRijen.rows.map(r=>[String(r.gebeurtenis),Number(r.versie)]));
  const sleutelVan=(i:Item)=>i.gebeurtenis ? `g-${i.gebeurtenis}` : i.id;
  const getoond = new Set<string>();
  const relevant = instellingen.sortering === 'relevant';
  const chronologisch = instellingen.sortering === 'nieuwste';
  const gebied = instellingen.gebied;
  const gevolgdeLijn = (i: Item) => (profiel.verhaallijnen.get(i.id)?.length ?? 0) > 0;

  const filterVoor = (s: Sectie): ((i: Item) => boolean) => {
    switch (s.soort) {
      case 'breaking': return (i) => !!i.breaking && (nu.getTime() - new Date(i.gepubliceerd).getTime()) < 12 * 3_600_000;
      case 'volgen': return (i) => gevolgdeLijn(i);
      case 'nederland': return (i) => i.reikwijdte === 'nederland' && !i.vak;
      case 'wereld': return (i) => i.reikwijdte === 'wereld' && !i.vak;
      case 'lokaal': return (i) => !!gebied && i.reikwijdte === 'lokaal' && i.gebied === (gebied.ouder ?? gebied.id) && noemtGebied(`${i.titel} ${i.samenvatting}`, gebied);
      case 'interesses': return (i) => gevolgd(i, regels) && !gevolgdeLijn(i);
      case 'eigen': {
        const termen = (s.filter.zoektermen ?? []).map(normaal).filter((t) => t.length >= 2);
        const ond = s.filter.onderwerpen ?? [];
        return (i) => ond.some((o) => i.onderwerpen.includes(o)) || termen.some((t) => normaal(`${i.titel} ${i.samenvatting}`).includes(t));
      }
    }
  };

  const perCategorie = z.indeling === 'categorie';
  const rubriekSecties: Sectie[] = RUBRIEKEN.map((r, volgorde) => ({
    id: `rubriek-${r.id}`, titel: r.titel, soort: 'eigen', filter: { onderwerpen: r.onderwerpen },
    volgorde, verborgen: false, ingeklapt: false, aantal: 5, ai_instructies: '',
  }));
  const zichtbaar = perCategorie ? rubriekSecties : secties.filter((s) => !s.verborgen && (s.soort !== 'lokaal' || gebied));
  const blokken = zichtbaar.map((s) => {
    const n = meerId === s.id ? Math.min(60, Number(meerN) || s.aantal) : s.aantal;
    const past = perCategorie ? (i: Item) => rubriekVan(i) === s.id.slice('rubriek-'.length) : filterVoor(s);
    const kandidaten = kaarten(recent(inhoud.items.filter((i) => past(i) && !getoond.has(sleutelVan(i))), nu, s.soort === 'volgen' ? 24 * 7 : UREN, n * 3), regels, nu, { ...opties, chronologisch });
    let lijst: Kaart[];
    let ontdekking: Kaart | null = null;
    if (relevant) {
      const r = metOntdekking(top(kandidaten, n + 1), kandidaten, (k) => k.p.positief, (k) => k.item.belang, n);
      lijst = r.lijst;
      ontdekking = r.ontdekking;
    } else {
      lijst = sorteerKaarten(kandidaten, instellingen.sortering === 'belang' ? 'belang' : 'nieuwste').slice(0, n);
    }
    // In Nieuwste mogen gevolgde berichten niet de algemene nieuwssecties leegtrekken.
    // Een artikel kan dus onder Volgen én onder zijn geografische nieuwsrubriek staan.
    if (!(chronologisch && s.soort === 'volgen')) {
      for (const k of lijst) for (const i of [k.item, ...k.ook]) getoond.add(i.gebeurtenis ? `g-${i.gebeurtenis}` : i.id);
    }
    return { s, lijst, meer: kandidaten.length > lijst.length, n, ontdekking };
  });
  // eslint-disable-next-line react-hooks/purity -- Server-side latency diagnostic only; not used in rendered output.
  const klaar=performance.now();
  if(klaar-start>500)console.info('[nz-perf] vandaag',JSON.stringify({context_ms:Math.round(contextKlaar-start),selectie_ms:Math.round(klaar-contextKlaar),totaal_ms:Math.round(klaar-start)}));
  const nieuw = vorigBezoek ? new Set(inhoud.items.filter(i=>new Date(i.gepubliceerd)>vorigBezoek&&(!i.gebeurtenis||(gelezen.get(i.gebeurtenis)??-1)<(i.gebeurtenisVersie??0))).map(sleutelVan)).size : 0;
  const gemist = vorigBezoek ? top(kaarten(inhoud.items.filter(i=>i.gebeurtenis&&(i.belang>=2.5||i.breaking)&&new Date(i.gepubliceerd)<=vorigBezoek&&new Date(i.gepubliceerd)>new Date(nu.getTime()-7*86400000)&&!getoond.has(sleutelVan(i))&&(gelezen.get(i.gebeurtenis)??-1)<(i.gebeurtenisVersie??0)),regels,nu,opties),5) : [];

  return (
    <>
      {inhoud.liveFout && <p className="fout melding" role="alert">{inhoud.liveFout}</p>}
      {!instellingen.startKlaar && regels.length === 0 && (
        <div className="melding start-melding">
          <strong>Stel je nieuws in.</strong> Kies onderwerpen en je gebied; duurt een minuut. <Link prefetch={false} href="/start">Instellen</Link>
        </div>
      )}
      <div className="vandaag-balk">
        {vorigBezoek && nieuw > 0 ? <span className="zacht"><span className="label label-nieuw">Nieuw</span> {nieuw} sinds {tijd(vorigBezoek)}</span> : <span />}
        <VandaagSortering waarde={instellingen.sortering} />
      </div>

      {blokken.map(({ s, lijst, meer, n, ontdekking }) => {
        if ((perCategorie || s.soort === 'breaking') && lijst.length === 0) return null;
        return (
          <KlapSectie key={s.id} id={s.id} ingeklapt={s.ingeklapt}
            kop={<><h2>{s.soort === 'lokaal' && gebied ? `Lokaal: ${gebied.naam}` : s.titel}</h2><span className="zacht sectie-aantal">{lijst.length}</span></>}
            acties={perCategorie ? undefined : <SectiePaneel s={s} bekend={lijst.map((k) => k.item.titel)} />}>
            {s.soort === 'lokaal' && gebied && (() => {
              // Lokaal per wijk: de wijken van je stad, elk met al het lokale nieuws van de week.
              const stad = gebied.ouder ?? gebied.id;
              const wijken = GEBIEDEN.filter((x) => x.id === stad || x.ouder === stad);
              return wijken.length > 1 ? (
                <p className="filters-rij wijk-rij">{wijken.map((w) => <Link prefetch={false} key={w.id} className="chip" href={`/zoeken?r=lokaal&gebied=${w.id}`}>{w.ouder ? w.naam.replace(/^Amsterdam[- ]/, '') : `Heel ${w.naam}`}</Link>)}</p>
              ) : null;
            })()}
            {(s.soort === 'lokaal' || s.soort === 'nederland') ? (
              <Suspense fallback={<SectieLaden tekst="Verkeersinformatie laden…" />}>
                <VandaagVerkeer laden={verkeerLaden} s={s} leeg={lijst.length===0} />
              </Suspense>
            ) : lijst.length===0 && <LeegSectie s={s} />}
            {lijst.map((k) => (
              <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} p={k.p} bevestiging={k.bevestiging} reden={k === ontdekking ? 'Ontdekking: buiten je interesses' : reden(k, inhoud)}
                inhoud={inhoud} regels={regels} nieuwSinds={vorigBezoek} compact toonCategorie snel={snel} scherm="vandaag" afbeeldingen={instellingen.afbeeldingen}
                gelezen={k.item.gebeurtenis && k.item.gebeurtenisVersie != null ? (gelezen.get(k.item.gebeurtenis) ?? -1) >= k.item.gebeurtenisVersie : undefined} lijnen={profiel.verhaallijnen.get(k.item.id)} />
            ))}
            {meer && <p className="meer-laden"><Link className="knop knop-klein knop-zacht" scroll={false} replace href={`/?${perCategorie ? 'indeling=categorie&' : ''}meer=${s.id}:${n + s.aantal}#sectie-${s.id}`}>Meer laden</Link></p>}
          </KlapSectie>
        );
      })}
      {perCategorie && blokken.every(b => b.lijst.length === 0) && <p className="leeg">Geen recente berichten beschikbaar.</p>}
      {gemist.length>0 && <details className="sectie blok"><summary><strong>Gemist belangrijk nieuws ({gemist.length})</strong></summary>{gemist.map(k=><BerichtKaart key={k.item.id} item={k.item} ook={k.ook} inhoud={inhoud} regels={regels} compact gelezen={false}/>)}</details>}
      <p className="vandaag-alles"><Link className="knop knop-zacht" href="/zoeken">Alles van deze week <Icoon naam="verder" grootte={16} /></Link></p>
      <p className="zacht vandaag-voet"><Link prefetch={false} href="/instellingen/secties">Secties aanpassen</Link> · <Link prefetch={false} href="/volgen">Volgen</Link></p>
    </>
  );
}

async function VandaagVerkeer({ laden, s, leeg }: { laden: Promise<{ lokaal: Awaited<ReturnType<typeof verkeerVoorVandaag>>; landelijk: Awaited<ReturnType<typeof verkeerVoorVandaag>> } | null>; s: Sectie; leeg: boolean }) {
  const data=await laden;
  if(!data)return <p className="zacht" role="status">Verkeersinformatie tijdelijk niet beschikbaar.</p>;
  const verkeer=s.soort==='lokaal'?data.lokaal:data.landelijk;
  return <>
    {verkeer.map(v=><VerkeerKaart key={`v${v.id}`} v={v} compact />)}
    {s.soort==='lokaal'&&verkeer.length>0&&<p className="zacht"><Link prefetch={false} href="/agenda">Alle verkeersinformatie</Link></p>}
    {leeg&&verkeer.length===0&&<LeegSectie s={s} />}
  </>;
}

function LeegSectie({ s }: { s: Sectie }) {
  if (s.soort === 'volgen') return <p className="leeg">Je volgt nog niets. <Link prefetch={false} href="/volgen">Volg een verhaal of interesse</Link>.</p>;
  if (s.soort === 'interesses') return <p className="leeg">Nog niets. Kies bij een bericht ⋯ → <strong>Meer</strong> of <strong>Interessant</strong>, of <Link prefetch={false} href="/start">kies onderwerpen</Link>.</p>;
  if (s.soort === 'eigen') return <p className="leeg">Geen recente berichten voor deze sectie.</p>;
  return <p className="leeg">Geen recente berichten.</p>;
}

/** Instellingen van één sectie, als paneel over de pagina: dezelfde centrale instellingen als in Instellingen. */
function SectiePaneel({ s, bekend }: { s: Sectie; bekend: string[] }) {
  return (
    <Paneel titel={s.titel} icoon="meer" label={`Opties voor ${s.titel}`}>
      {s.soort !== 'breaking' && s.soort !== 'volgen' && (
        <form action={scanStarten} className="paneel-sectie">
          <input type="hidden" name="sectie" value={s.id} />
          <input type="hidden" name="bekend" value={bekend.join('\n')} />
          <p className="zacht">Laat AI op het web zoeken naar ontwikkelingen die deze sectie mist. Kost budget; alleen op jouw verzoek.</p>
          <button className="knop knop-klein"><Icoon naam="ai" grootte={16} />Scan met AI</button>
        </form>
      )}
      <BewaarFormulier action={sectieInstellen} className="formulier paneel-sectie">
        <input type="hidden" name="id" value={s.id} />
        <label>Naam<input name="titel" defaultValue={s.titel} maxLength={60} /></label>
        <label>Aantal berichten<input type="number" name="aantal" min={1} max={30} defaultValue={s.aantal} /></label>
        {s.soort === 'eigen' && <label>Zoektermen (komma&apos;s)<input name="zoektermen" defaultValue={(s.filter.zoektermen ?? []).join(', ')} /></label>}
        <label className="keuze"><input type="checkbox" name="ingeklapt" defaultChecked={s.ingeklapt} /><span>Standaard ingeklapt</span></label>
        <label className="keuze"><input type="checkbox" name="verborgen" defaultChecked={s.verborgen} /><span>Verbergen op Vandaag</span></label>
        <details className="geavanceerd">
          <summary>AI-instructies voor deze sectie</summary>
          <textarea name="ai_instructies" rows={3} maxLength={1000} defaultValue={s.ai_instructies} placeholder="Bijvoorbeeld: meer nadruk op economische gevolgen" aria-label="AI-instructies" />
          <p className="zacht">Gebruikt door Persoonlijke relevantie en Scan met AI, binnen de vaste regels.</p>
        </details>
      </BewaarFormulier>
      <p className="paneel-links"><Link prefetch={false} href="/instellingen/secties">Alle secties</Link><Link prefetch={false} href={`/zoeken${s.soort === 'nederland' || s.soort === 'wereld' || s.soort === 'lokaal' ? `?r=${s.soort}` : ''}`}>Alle berichten</Link></p>
    </Paneel>
  );
}
