import Link from 'next/link';
import { gebeurtenisGelezen, gebeurtenisBewaren, samenvattingAanvragen } from '@/app/acties-lezer';
import { notFound } from 'next/navigation';
import { Icoon } from '@/components/iconen';
import { Kop } from '@/components/kop';
import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { extractieveSamenvatting } from '@/lib/extractief.mjs';
import { itemOpId } from '@/lib/feeds';
import type { Item } from '@/lib/inhoud';
import { vereisGebruiker } from '@/lib/sessie';
import { regelsVan } from '@/lib/regels';
import { kaarten } from '@/lib/selectie';
import { padUit } from '@/lib/kruimels';
import { wanneer, wanneerKort } from '@/lib/weergave';


export const metadata = { title: 'Bericht · NewsZoom' };

const feedId = (id: string) => /^feed-(\d+)$/.exec(id)?.[1];

/**
 * Eén onderwerp in de app. Melden meerdere bronnen hetzelfde nieuws, dan is dit één onderwerp: een korte
 * samenvatting van wat de artikelen samen melden, met de artikelen onderaan als bronnen. Bij één bron: de
 * samenvatting van dat artikel en de link ernaar. Tikken op een titel opent dus nooit meteen de site.
 */
export default async function Bericht({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string | string[] }> }) {
  const [{ id: ruw }, z] = await Promise.all([params, searchParams]);
  const meegegeven = padUit(z.k);
  const id = decodeURIComponent(ruw).slice(0, 200);
  const gebruiker=await vereisGebruiker();
  const [regels,r]=await Promise.all([regelsVan(gebruiker.id),itemOpId(id)]);
  if (!r) notFound();
  const { item,inhoud } = r;
  const naamVan = (i: Item) => i.uitgever ?? inhoud.bronnen.get(i.bron)?.naam ?? i.bron;
  const verhaal = item.verhaal ? inhoud.verhalen.get(item.verhaal) : undefined;
  const categorie = item.onderwerpen[0] ? inhoud.onderwerpen.get(item.onderwerpen[0])?.naam : undefined;

  // Hetzelfde onderwerp: dezelfde kaart als op Vandaag (gebundeld en per verhaal samengevoegd), rond dit moment.
  const t = new Date(item.gepubliceerd).getTime();
  const rond = inhoud.items.filter((i) => item.gebeurtenis ? i.gebeurtenis === item.gebeurtenis : Math.abs(new Date(i.gepubliceerd).getTime() - t) <= 2 * 86_400_000);
  const kaart = kaarten(rond, regels, new Date(), { breed: true }).find((k) => k.item.id === id || k.ook.some((o) => o.id === id));
  // Hooguit 6 artikelen: het hoofdbericht en de artikelen die er in tijd het dichtst bij liggen. Een breed verhaal
  // (zoals Oorlog in Oekraïne) heeft op een dag veel losse gebeurtenissen; die staan op de verhaalpagina.
  let hoofd = kaart?.item ?? item;
  const th = new Date(hoofd.gepubliceerd).getTime();
  const alleOok = kaart?.ook ?? [];
  const dichtbij = [...alleOok].sort((a, b) => Math.abs(new Date(a.gepubliceerd).getTime() - th) - Math.abs(new Date(b.gepubliceerd).getTime() - th)).slice(0, 5);
  let groep = [hoofd, ...dichtbij].sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd));
  let weggelaten = alleOok.length - dichtbij.length;
  let meer = groep.length > 1;
  // De worker heeft bij de vaste rondes soms een preciezere nieuwsfeit-bundel gemaakt dan
  // de brede verhaalgroep op de pagina. Geef een bestaande cache voorrang: de samenvatting
  // en bronlijst moeten over precies dezelfde artikelen gaan.
  const gekozenNr = feedId(id);
  if (gekozenNr && !item.gebeurtenis) {
    const opgeslagen = (await pool().query(`SELECT artikelen FROM nz_bundel_samenvattingen
      WHERE artikelen @> ARRAY[$1::bigint] AND cardinality(artikelen) BETWEEN 2 AND 6
      ORDER BY aangemaakt_at DESC LIMIT 1`, [gekozenNr]).catch(() => ({ rows: [] }))).rows[0];
    const nrs = new Set<string>((opgeslagen?.artikelen ?? []).map(String));
    if (nrs.size >= 2) {
      const gevonden = [item, ...inhoud.items].filter((i, index, alle) =>
        feedId(i.id) && nrs.has(feedId(i.id)!) && alle.findIndex((a) => a.id === i.id) === index);
      if (gevonden.length === nrs.size) {
        groep = gevonden.sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd));
        hoofd = groep[0];
        weggelaten = Math.max(0, alleOok.length - groep.length + 1);
        meer = true;
      }
    }
  }
  const gebeurtenis = gekozenNr ? (await pool().query(`SELECT g.id,g.versie,g.inhoud_hash,v.nieuw,l.versie AS gelezen_versie,EXISTS(SELECT 1 FROM nz_gebeurtenis_bewaard b WHERE b.gebeurtenis=g.id AND b.gebruiker=$2) AS bewaard FROM nz_gebeurtenis_artikelen m JOIN nz_gebeurtenissen g ON g.id=m.gebeurtenis LEFT JOIN nz_gebeurtenis_versies v ON v.gebeurtenis=g.id AND v.versie=g.versie LEFT JOIN nz_gebeurtenis_leesstatus l ON l.gebeurtenis=g.id AND l.gebruiker=$2 WHERE m.artikel=$1`, [gekozenNr,gebruiker.id]).catch(() => ({rows:[]}))).rows[0] : null;
  const wijzigingen = Array.isArray(gebeurtenis?.nieuw) ? gebeurtenis.nieuw as {tekst: string; artikel: string}[] : [];
  const zichtbareWijzigingen = wijzigingen.filter((w) => rond.some((i) => feedId(i.id) === w.artikel));
  const ids = groep.map((i) => feedId(i.id)).filter((x): x is string => !!x);
  const feitenPerBron: { bron: string; tekst: string }[] = meer ? extractieveSamenvatting(groep, naamVan) : [];
  const historie = gebeurtenis ? (await pool().query(`SELECT versie,aangemaakt_at,nieuw FROM nz_gebeurtenis_versies WHERE gebeurtenis=$1 AND versie<$2 ORDER BY versie DESC LIMIT 10`,[gebeurtenis.id,gebeurtenis.versie])).rows as {versie:number;aangemaakt_at:Date;nieuw:{artikel:string;tekst:string;soort?:string}[]}[] : [];
  const sindsGelezen=gebeurtenis?.gelezen_versie!=null ? historie.filter(v=>v.versie>gebeurtenis.gelezen_versie).flatMap(v=>v.nieuw??[]).filter(w=>rond.some(i=>feedId(i.id)===w.artikel)) : [];
  const wijzigingenSinds=gebeurtenis?.gelezen_versie===gebeurtenis?.versie ? [] : [...new Map([...zichtbareWijzigingen,...sindsGelezen].map(w=>[w.tekst,w])).values()].slice(0,12);

  const ai = aiBeschikbaar();
  let samenvatting: { tekst: string; basis: string | null } | null = null;
  let taak: { status: string; fout: string | null } | null = null;
  if (meer && ids.length >= 2) {
    const sleutel = gebeurtenis?.inhoud_hash ? `g:${gebeurtenis.id}:${gebeurtenis.inhoud_hash}` : ids.map(Number).sort((a, b) => a - b).join(',');
    const [sam,job]=await Promise.all([pool().query(`SELECT samenvatting, basis, artikelen FROM nz_bundel_samenvattingen WHERE sleutel = $1`, [sleutel]).catch(() => ({ rows: [] })),pool().query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'samenvatting' AND sleutel = $1`, [`bundel:${sleutel}`]).catch(() => ({ rows: [] }))]);
    const rij=sam.rows[0];
    if (rij && (!gebeurtenis || (rij.artikelen ?? []).every((n:string)=>rond.some(i=>feedId(i.id)===String(n))))) samenvatting = { tekst: rij.samenvatting, basis: rij.basis };
    taak=job.rows[0]??null;
  } else if (feedId(id)) {
    const [sam,job]=await Promise.all([pool().query(`SELECT samenvatting, bron->'samenvatting'->>'basis' AS basis FROM nz_artikel_analyse WHERE artikel = $1`, [feedId(id)]).catch(() => ({ rows: [] })),pool().query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'samenvatting' AND sleutel = $1`, [id]).catch(() => ({ rows: [] }))]);
    const rij=sam.rows[0];
    if (rij?.samenvatting) samenvatting = { tekst: rij.samenvatting, basis: rij.basis };
    taak=job.rows[0]??null;
  }
  const bezig = !samenvatting && (taak?.status === 'wachtend' || taak?.status === 'bezig');
  const origineel = (i: Item) => (i.herkomst === 'feed' ? `/a/${encodeURIComponent(i.id)}` : i.url);
  const basisTekst = (b: string | null) => (b === 'artikel' ? 'op basis van de artikelen zelf' : b === 'gemengd' ? 'op basis van de artikelen en, waar die niet te lezen waren, de aankondigingen' : 'op basis van de koppen en aankondigingen (de artikelen zelf waren niet te lezen)');

  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="6" />}
      <Kop titel={meer ? 'Onderwerp' : 'Bericht'} pad={meegegeven.length ? meegegeven : [{ naam: 'Vandaag', href: '/' }]} />
      <article className="bericht">
        {(categorie || verhaal) && (
          <p className="kaart-verhaal kaart-categorie">
            {categorie && <span>{categorie}</span>}
            {verhaal && <>{categorie ? ' · ' : ''}<Link href={`/verhaal/${verhaal.id}?bericht=${encodeURIComponent(item.id)}`}>{verhaal.titel}</Link></>}
          </p>
        )}
        <h2 className="bericht-titel">{hoofd.titel}</h2>
        <p className="kaart-meta">
          {meer ? <span>{new Set(groep.map(naamVan)).size} bronnen</span> : <span>{naamVan(item)}</span>}
          <span>{wanneer(groep[0].gepubliceerd)}</span>
        </p>

        {gebeurtenis && <form action={gebeurtenisBewaren}><input type="hidden" name="gebeurtenis" value={gebeurtenis.id}/><button className="chip" name="wat" value={gebeurtenis.bewaard?"verwijder":"bewaar"}>{gebeurtenis.bewaard?"Bewaard ✓":"Bewaar gebeurtenis"}</button></form>}
        <section className="bericht-samenvatting" aria-live="polite">
          {samenvatting ? <>
            <p>{samenvatting.tekst}</p>
            <p className="zacht">Korte samenvatting door AI{meer ? ' uit meerdere artikelen' : ''}, {basisTekst(samenvatting.basis)}. Niet gecontroleerd door een redactie.</p>
          </> : meer ? <>
            {bezig && <p className="zacht">AI-verdieping wordt gemaakt; hieronder alvast het lokale overzicht.</p>}
            <p className="zacht">Deze {groep.length} berichten zijn automatisch op basis van overeenkomsten in koppen en publicatietijden gegroepeerd, zonder AI.</p>
            {feitenPerBron.length > 0 && <><p><strong>Kernzinnen uit de bronnen (zonder generatieve AI)</strong></p><ul>{feitenPerBron.map((regel, index) => <li key={index}><strong>{regel.bron}:</strong> {regel.tekst}</li>)}</ul></>}
            <p className="zacht">De kernzinnen zijn letterlijk uit beschikbare brontekst gekozen. Dit is geen onafhankelijke verificatie. De oorspronkelijke berichten staan hieronder.</p>
            {!ai && <p className="zacht">AI is niet ingesteld. Het lokale overzicht blijft beschikbaar.</p>}
            {taak?.status === 'mislukt' && <p className="zacht">AI-samenvatting niet gelukt: {taak.fout}</p>}
          </> : <>
            {(item.aiSamenvatting || item.samenvatting) ? <p>{item.aiSamenvatting ?? item.samenvatting}</p> : <p className="zacht">Geen beschrijving beschikbaar.</p>}
            <p className="zacht">Tekst van één bron; geen gezamenlijke samenvatting.</p>
          </>}
        </section>

        {ai&&!samenvatting&&!bezig&&gekozenNr&&<form action={samenvattingAanvragen} className="snel-links"><input type="hidden" name="artikel" value={id}/><input type="hidden" name="terug" value={'/bericht/'+encodeURIComponent(id)}/><button className="chip">Verdiepen met AI</button></form>}
        {!meer && (
          <p className="bericht-acties">
            <a className="knop knop-hoofd" href={origineel(item)} target="_blank" rel="noopener noreferrer">Lees het artikel bij {naamVan(item)} <Icoon naam="extern" grootte={16} /></a>
          </p>
        )}
        <p className="snel-links">
          {verhaal && <Link className="chip" href={`/verhaal/${verhaal.id}?bericht=${encodeURIComponent(item.id)}`}>Verhaal: {verhaal.titel}</Link>}
          {!verhaal && <Link className="chip" href={`/achtergrond/${encodeURIComponent(item.id)}`}>Achtergrond</Link>}
        </p>

        {gebeurtenis && <form action={gebeurtenisGelezen} className="snel-links"><input type="hidden" name="gebeurtenis" value={gebeurtenis.id}/><input type="hidden" name="versie" value={gebeurtenis.versie}/><button className="chip" name="wat" value={gebeurtenis.gelezen_versie === gebeurtenis.versie ? 'ongelezen' : 'gelezen'}>{gebeurtenis.gelezen_versie === gebeurtenis.versie ? '✓ Gelezen · ongelezen maken' : gebeurtenis.gelezen_versie != null ? 'Nieuwe versie · markeer gelezen' : 'Markeer gelezen'}</button></form>}
        {gebeurtenis?.versie > 1 && wijzigingenSinds.length > 0 && <details className="sectie"><summary>Nieuwe of gewijzigde broninformatie</summary><p className="zacht">{gebeurtenis.gelezen_versie!=null?'Sinds de laatst gemarkeerde leesversie':'Vergeleken met de vorige versie'}; geen bevestiging van nieuwe feiten.</p><ul>{wijzigingenSinds.map((w, index) => <li key={index}>{w.tekst}</li>)}</ul></details>}
        {historie.length>0&&<details className="sectie"><summary>Versiegeschiedenis ({historie.length})</summary><ul className="compact-lijst">{historie.map(v=><li key={v.versie}><strong>Versie {v.versie}</strong> · {wanneer(new Date(v.aangemaakt_at).toISOString())}<ul>{(v.nieuw??[]).filter(w=>rond.some(i=>feedId(i.id)===w.artikel)).slice(0,3).map((w,n)=><li key={n}>{w.tekst}</li>)}</ul></li>)}</ul></details>}
        {meer && (
          <section className="sectie bronnen-lijst" aria-label="Bronnen">
            <h3>Bronnen ({groep.length})</h3>
            <ul className="compact-lijst">
              {groep.map((i) => (
                <li key={i.id}>
                  <a href={origineel(i)} target="_blank" rel="noopener noreferrer">{i.titel} <Icoon naam="extern" grootte={13} /></a>
                  <div className="zacht">{naamVan(i)} · {wanneerKort(i.gepubliceerd)}{i.syndicatie ? ' · overgenomen bericht' : ''}</div>
                </li>
              ))}
            </ul>
            {item.gebeurtenis && weggelaten > 0 && <details><summary>Overige bronartikelen ({weggelaten})</summary><ul className="compact-lijst">{rond.filter(i=>!groep.some(g=>g.id===i.id)).map(i=><li key={i.id}><a href={origineel(i)} target="_blank" rel="noopener noreferrer">{naamVan(i)}: {i.titel}</a></li>)}</ul></details>}
            {weggelaten > 0 && verhaal && <p className="zacht"><Link href={`/verhaal/${verhaal.id}`}>Nog {weggelaten} {weggelaten === 1 ? 'bericht' : 'berichten'} over {verhaal.titel}</Link></p>}
          </section>
        )}
      </article>
    </main>
  );
}
