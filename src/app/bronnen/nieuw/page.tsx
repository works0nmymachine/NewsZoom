import Link from 'next/link';
import { bronOntdekken, opmlImporteren } from '@/app/acties-bronnen';
import { Icoon } from '@/components/iconen';
import { Kop } from '@/components/kop';
import { vereisGebruiker } from '@/lib/sessie';

export const metadata = { title: 'Bron toevoegen · NewsZoom' };

const SOORTEN = [['verkeer', 'Bereikbaarheid'], ['evenementen', 'Uitgaan'], ['films', 'Films'], ['nieuws', 'Nieuws']] as const;
const VOORBEELD: Record<string, string> = { verkeer: 'Rijkswaterstaat, NS, GVB', evenementen: 'I amsterdam, Paradiso, Carré', films: 'Pathé, Eye, Kriterion', nieuws: 'NOS, Parool, Tweakers' };

/**
 * Een bron toevoegen voor één onderdeel. Twee manieren: zelf een naam of adres invoeren (NewsZoom zoekt de koppeling
 * en test die), of kiezen uit gevonden bronnen die je nog niet hebt (Bronnen zoeken).
 */
export default async function BronNieuw({ searchParams }: { searchParams: Promise<{ fout?: string; soort?: string; opml?: string }> }) {
  const z = await searchParams;
  const gebruiker=await vereisGebruiker();
  const soort = SOORTEN.find(([k]) => k === z.soort)?.[0] ?? 'evenementen';
  const naam = SOORTEN.find(([k]) => k === soort)![1];
  return (
    <main className="pagina">
      <Kop titel="Bron toevoegen" sub={`Voor ${naam}`} pad={[{ naam: 'Bronnen', href: `/bronnen#soort-${soort}` }]} />
      <nav className="segmenten" aria-label="Onderdeel">
        {SOORTEN.map(([k, n]) => <Link key={k} href={`/bronnen/nieuw?soort=${k}`} aria-current={k === soort ? 'page' : undefined}>{n}</Link>)}
      </nav>
      {z.fout === 'leeg' && <p className="fout">Vul een naam of een adres in.</p>}
      {z.fout === 'url' && <p className="fout">Een adres begint met http:// of https://.</p>}

      <section className="sectie blok">
        <h2>Bronnen zoeken</h2>
        <p className="zacht">Bronnen voor {naam} die je nog niet hebt, uit het register en (op verzoek) gevonden door AI. Elke bron is getest; toevoegen kan met één tik.</p>
        <p><Link className="knop knop-klein knop-hoofd" href={`/bronnen/voorstellen?type=${soort}`}><Icoon naam="zoek" grootte={16} />Zoek bronnen voor {naam}</Link></p>
      </section>

      {soort === 'nieuws' && gebruiker.rol === 'beheerder' && <section className="sectie blok"><h2>Feeds importeren</h2><p className="zacht">OPML (maximaal 200 feeds): eerst als voorstellen, daarna testen en goedkeuren. Gebruik ook een RSS-feedadres van je eigen RSSHub of RSS-Bridge onder Zelf invoeren.</p>{z.opml === 'fout' && <p className="fout">Ongeldig of te groot OPML-bestand.</p>}<form action={opmlImporteren} className="formulier"><label>OPML-bestand<input type="file" name="bestand" accept=".opml,.xml" required /></label><button className="knop knop-klein">Importeer voorstellen</button></form><p><a href="/bronnen/opml" download>Exporteer goedgekeurde RSS-feeds</a></p></section>}
      <section className="sectie">
        <h2>Zelf invoeren</h2>
        <form action={bronOntdekken} className="formulier blok">
          <label>Organisatie of bron<input name="naam" maxLength={200} placeholder={`Bijvoorbeeld: ${VOORBEELD[soort]}`} /></label>
          <label>Website, RSS-adres of API-endpoint (optioneel)<input name="url" type="url" maxLength={500} placeholder="https://" inputMode="url" /></label>
          <label className="keuze"><input type="checkbox" name="ai" /><span>Laat AI zoeken als er niets bekend is (kost budget)</span></label>
          <button className="knop knop-hoofd knop-klein">Onderzoeken</button>
        </form>
        <p className="zacht">NewsZoom zoekt de officiële koppelingen (RSS, Atom, JSON- en XML-API&apos;s, iCal, schema.org, DATEX II), test ze en haalt echte voorbeelden op. Daarna kies je per koppeling waar de inhoud mag verschijnen en sla je op. Nieuwe uitgevers blijven verborgen tot een beheerder ze goedkeurt.</p>
      </section>
    </main>
  );
}
