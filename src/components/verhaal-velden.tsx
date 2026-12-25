import { schrijfTrefwoorden } from '@/lib/verhalen-beheer';

type Waarden = { titel: string; omschrijving: string; reikwijdte: string; onderwerpen: string[]; koppel: string[][] };

/** Velden van een verhaal, gelijk bij maken en bewerken. */
export function VerhaalVelden({ v, onderwerpen }: { v: Waarden; onderwerpen: { id: string; naam: string }[] }) {
  return <>
    <label>Naam<input name="titel" required maxLength={200} defaultValue={v.titel} placeholder="Spanning rond Cuba" /></label>
    <label>Trefwoorden
      <textarea name="trefwoorden" rows={5} defaultValue={schrijfTrefwoorden(v.koppel)} placeholder={'Cuba, Trump\nHavana'} />
    </label>
    <p className="zacht">Eén regel per combinatie. Een bericht krijgt het label als alle woorden van één regel erin staan: een los woord moet in de kop staan, een combinatie van twee of meer woorden mag ook in de inleiding staan. Voorbeeld: <code>Oekraïne</code> of <code>Poetin, vredesplan</code>. Leeg = geen berichten koppelen.</p>
    <label>Omschrijving (laatste ontwikkeling)<textarea name="omschrijving" rows={3} maxLength={1000} defaultValue={v.omschrijving} /></label>
    <fieldset className="filtergroep"><legend>Waar</legend><div className="keuzes">
      {[['nederland', 'Nederland'], ['wereld', 'Wereld'], ['lokaal', 'Lokaal']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="reikwijdte" value={k} defaultChecked={v.reikwijdte === k} /><span>{n}</span></label>)}
    </div></fieldset>
    <fieldset className="filtergroep"><legend>Onderwerpen</legend><div className="keuzes">
      {onderwerpen.map((o) => <label key={o.id} className="keuze"><input type="checkbox" name="onderwerp" value={o.id} defaultChecked={v.onderwerpen.includes(o.id)} /><span>{o.naam}</span></label>)}
    </div></fieldset>
  </>;
}
