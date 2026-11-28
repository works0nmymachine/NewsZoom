import { sectiesOpslaan, sectiesStandaard } from '@/app/acties-lezer';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { ONDERWERPEN } from '@/lib/herkenning';
import { sectiesVan } from '@/lib/secties';
import { vereisGebruiker } from '@/lib/sessie';

export const metadata = { title: 'Secties · NewsZoom' };

/** Bewerkmodus voor Vandaag: secties tonen/verbergen, volgorde, aantal, en een eigen sectie toevoegen. Expliciet opslaan. */
export default async function Secties({ searchParams }: { searchParams: Promise<{ opgeslagen?: string; standaard?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const secties = await sectiesVan(g.id);
  return (
    <main className="pagina">
      <Kop titel="Secties" sub="Wat Vandaag toont, en in welke volgorde" terug="/" />
      {z.opgeslagen && <p className="gelukt" role="status">Opgeslagen.</p>}
      {z.standaard && <p className="gelukt" role="status">Vaste secties teruggezet.</p>}
      <BewaarFormulier action={sectiesOpslaan} className="formulier">
        <table className="tabel-klein secties-tabel">
          <thead><tr><th>Toon</th><th>Sectie</th><th>Positie</th><th>Aantal</th></tr></thead>
          <tbody>
            {secties.map((s, n) => (
              <tr key={s.id}>
                <td><input type="checkbox" name={`toon_${s.id}`} defaultChecked={!s.verborgen} aria-label={`${s.titel} tonen`} /></td>
                <td>{s.titel}{s.soort === 'eigen' && <label className="keuze klein"><input type="checkbox" name={`verwijder_${s.id}`} /><span>verwijderen</span></label>}</td>
                <td><input type="number" name={`positie_${s.id}`} min={1} max={50} defaultValue={n + 1} aria-label={`Positie ${s.titel}`} className="smal" /></td>
                <td><input type="number" name={`aantal_${s.id}`} min={1} max={30} defaultValue={s.aantal} aria-label={`Aantal ${s.titel}`} className="smal" /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <details className="geavanceerd">
          <summary>Eigen sectie toevoegen</summary>
          <label>Naam<input name="nieuw_titel" maxLength={60} placeholder="Bijvoorbeeld: Klimaat" /></label>
          <label>Zoektermen (komma&apos;s)<input name="nieuw_zoektermen" placeholder="klimaat, CO2, hittegolf" /></label>
          <fieldset className="filtergroep"><legend>Onderwerpen</legend><div className="keuzes">
            {ONDERWERPEN.map((o) => <label key={o.id} className="keuze"><input type="checkbox" name="nieuw_onderwerp" value={o.id} /><span>{o.naam}</span></label>)}
          </div></fieldset>
        </details>
      </BewaarFormulier>
      <form action={sectiesStandaard}><button className="knop knop-klein knop-zacht">Vaste secties terugzetten</button></form>
    </main>
  );
}
