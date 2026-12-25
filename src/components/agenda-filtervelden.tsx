import Link from 'next/link';
import { Icoon, type IcoonNaam } from './iconen';
import { PLAATSEN, PRESETS, type Preset } from '@/lib/agenda-filter';

/** Periode en plek als velden binnen het Filters-paneel (geen eigen knoppen meer). */
export function PeriodePlekVelden({ preset, van, tot, plaats, straal }: { preset: Preset; van: string; tot: string; plaats: string; straal: number }) {
  return (
    <>
      <fieldset className="filtergroep"><legend>Periode</legend>
        <div className="keuzes">{PRESETS.map((p) => <label key={p.id} className="keuze"><input type="radio" name="periode" value={p.id} defaultChecked={p.id === preset} /><span>{p.naam}</span></label>)}</div>
        <div className="velden-rij"><label>Van<input type="date" name="van" defaultValue={van} /></label><label>Tot<input type="date" name="tot" defaultValue={tot} /></label></div>
      </fieldset>
      <fieldset className="filtergroep"><legend>Plek</legend>
        <div className="velden-rij">
          <label>Plaats<select name="plaats" defaultValue={plaats}>{PLAATSEN.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}</select></label>
          <label>Straal (km)<input type="number" name="straal" min={1} max={300} defaultValue={plaats === 'nederland' ? 25 : straal} /></label>
        </div>
        <p className="zacht">Bij Heel Nederland telt de straal niet.</p>
      </fieldset>
    </>
  );
}

/** Een knop in de agendabalk die naar een pagina gaat in plaats van een paneel te openen. */
export function DockLink({ href, icoon, label, actief }: { href: string; icoon: IcoonNaam; label: string; actief?: boolean }) {
  return <Link className="icoonknop filterknop" href={href} aria-label={label} data-actief={actief ? 'true' : undefined}><Icoon naam={icoon} /></Link>;
}
