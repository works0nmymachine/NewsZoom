import Link from 'next/link';
import { ongelezen } from '@/lib/beheer';
import type { Versheid } from '@/lib/feeds';
import { huidigeGebruiker } from '@/lib/sessie';
import { Bijgewerkt } from './bijgewerkt';
import { Icoon } from './iconen';
import { HoofdMenu } from './hoofd-menu';
import { KopScroll } from './kop-scroll';
import { TerugKnop } from './terug-knop';

/** Paginakop: titel, optioneel een terugknop, hoe vers het nieuws is, en het menu (filters, bronnen, instellingen). */
export async function Kop({ titel, sub, versheid, terug }: { titel: string; sub?: React.ReactNode; versheid?: Versheid; terug?: string }) {
  const g = await huidigeGebruiker();
  const n = g ? await ongelezen(g.id) : 0;
  return (
    <header className="kop">
      <KopScroll />
      {terug && <TerugKnop standaard={terug} />}
      <div className="kop-tekst">
        <h1>{titel}</h1>
        {(sub || versheid) && (
          <p className="kop-sub">
            {sub}
            {sub && versheid && <span aria-hidden="true"> · </span>}
            {versheid && <Bijgewerkt iso={versheid.laatsteSucces} ok={versheid.ok} totaal={versheid.bronnen} />}
          </p>
        )}
      </div>
      <div className="kop-acties">
        <Link className="icoonknop" href="/zoeken?zoek=1" aria-label="Zoeken"><Icoon naam="zoek" /></Link>
        <Link className="icoonknop bel" href="/meldingen" aria-label={n ? `Meldingen, ${n} ongelezen` : 'Meldingen'}>
          <Icoon naam="bel" />{n > 0 && <span className="teller" aria-hidden="true">{n > 9 ? '9+' : n}</span>}
        </Link>
        <HoofdMenu beheerder={g?.rol === 'beheerder'} />
      </div>
    </header>
  );
}
