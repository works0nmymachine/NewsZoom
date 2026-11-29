import Link from 'next/link';
import { bronVoorstellen } from '@/app/acties';
import { bronnenInGebied } from '@/lib/feeds';
import { wanneer } from '@/lib/weergave';

/** Bronnen voor één gebied (stad of wijk): status per bron, en een lokale bron voorstellen. */
export async function BronnenGebied({ gebiedId, gebiedNaam, terug, status }: { gebiedId: string; gebiedNaam: string; terug: string; status?: string }) {
  const bronnen = await bronnenInGebied(gebiedId);
  return (
    <section className="sectie" id="bronnen-gebied">
      <h2>Lokale bronnen: {gebiedNaam}</h2>
      <p className="zacht">Welke bronnen NewsZoom voor {gebiedNaam} volgt en wanneer ze voor het laatst zijn gecontroleerd.</p>
      <ul className="bronlijst">
        {bronnen.map((b) => (
          <li key={b.id} className="bronrij">
            <span className="bronrij-naam"><a href={b.url} rel="noopener noreferrer" target="_blank">{b.naam}</a> <span className="label label-zacht">{b.soort === 'journalistiek' || b.soort === 'vakmedium' ? 'Journalistiek' : 'Mededelingen'}</span></span>
            {b.controle === 'ok' && <span className="status">Gecontroleerd {wanneer(b.laatsteControle!)}</span>}
            {b.controle === 'mislukt' && <span className="status status-mislukt">Mislukt {wanneer(b.laatsteControle!)}{b.fout ? ` (${b.fout})` : ''}{b.laatsteSucces ? `; laatst gelukt ${wanneer(b.laatsteSucces)}` : ''}</span>}
            {!b.controle && <span className="status status-geen">Geen werkende feed{b.laatsteBericht ? `; voorbeeldset tot ${wanneer(b.laatsteBericht)}` : ''}</span>}
          </li>
        ))}
      </ul>
      <details className="bron-toevoegen" open={!!status}>
        <summary className="knop knop-klein">Lokale bron voorstellen</summary>
        {status === 'toegevoegd' && <p className="gelukt">Bedankt. Je voorstel is opgeslagen en wordt beoordeeld.</p>}
        {status === 'url' && <p className="fout">Het webadres moet beginnen met http:// of https://.</p>}
        {status === 'leeg' && <p className="fout">Vul een naam in.</p>}
        <form action={bronVoorstellen} className="formulier">
          <input type="hidden" name="gebied" value={gebiedId} />
          <input type="hidden" name="terug" value={terug} />
          <label>Naam<input name="naam" required maxLength={200} placeholder="Bijvoorbeeld een wijkkrant of dorpsblad" /></label>
          <label>Webadres (optioneel)<input name="url" type="url" maxLength={500} placeholder="https://" /></label>
          <label>Toelichting (optioneel)<textarea name="toelichting" maxLength={1000} rows={2} /></label>
          <button className="knop knop-hoofd">Voorstellen</button>
        </form>
        <p className="zacht">Een feed of website die je zelf al weet, voeg je direct toe met <Link href="/bronnen/nieuw">Bron toevoegen</Link>.</p>
      </details>
    </section>
  );
}
