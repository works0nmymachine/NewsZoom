import { bronOntdekken } from '@/app/acties-bronnen';
import { Kop } from '@/components/kop';
import { vereisGebruiker } from '@/lib/sessie';

export const metadata = { title: 'Bron toevoegen · NewsZoom' };

/** Elke bron toevoegen: een naam (bijvoorbeeld Rijkswaterstaat), een website, een RSS-adres of een API-endpoint. */
export default async function BronNieuw({ searchParams }: { searchParams: Promise<{ fout?: string }> }) {
  const z = await searchParams;
  await vereisGebruiker();
  return (
    <main className="pagina">
      <Kop titel="Bron toevoegen" terug="/bronnen" />
      {z.fout === 'leeg' && <p className="fout">Vul een naam of een adres in.</p>}
      {z.fout === 'url' && <p className="fout">Een adres begint met http:// of https://.</p>}
      <form action={bronOntdekken} className="formulier blok">
        <label>Organisatie of bron<input name="naam" maxLength={200} placeholder="Bijvoorbeeld: Rijkswaterstaat, Melkweg, NS" /></label>
        <label>Website, RSS-adres of API-endpoint (optioneel)<input name="url" type="url" maxLength={500} placeholder="https://" inputMode="url" /></label>
        <label className="keuze"><input type="checkbox" name="ai" /><span>Laat AI zoeken als er niets bekend is (kost budget)</span></label>
        <button className="knop knop-hoofd knop-klein">Onderzoeken</button>
      </form>
      <p className="zacht">NewsZoom zoekt de officiële koppelingen (RSS, Atom, JSON- en XML-API&apos;s, iCal, schema.org, DATEX II), test ze en haalt echte voorbeelden op. Daarna kies je per koppeling waar de inhoud mag verschijnen en sla je op. Nieuwe uitgevers blijven verborgen tot een beheerder ze goedkeurt.</p>
    </main>
  );
}
