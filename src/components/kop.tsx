import Link from 'next/link';
import { ongelezen } from '@/lib/beheer';
import type { Versheid } from '@/lib/feeds';
import { naamVoorPad, type Kruimel } from '@/lib/kruimels';
import { huidigeGebruiker } from '@/lib/sessie';
import { Bijgewerkt } from './bijgewerkt';
import { Icoon } from './iconen';
import { HoofdMenu } from './hoofd-menu';
import { KopScroll } from './kop-scroll';
import { TerugKnop } from './terug-knop';

/**
 * Paginakop: kruimelpad, titel, terugknop, hoe vers het nieuws is, en het menu (filters, bronnen, instellingen).
 * pad: de bovenliggende pagina's (bijvoorbeeld Finance › AEX). Zonder pad maar met terug: één kruimel naar terug.
 * De terugknop gaat naar de laatste kruimel, dus één niveau omhoog.
 */
export async function Kop({ titel, sub, versheid, terug, pad }: { titel: string; sub?: React.ReactNode; versheid?: Versheid; terug?: string; pad?: Kruimel[] }) {
  const kruimels = pad ?? (terug ? [{ naam: naamVoorPad(terug) ?? 'Terug', href: terug }] : []);
  terug = terug ?? kruimels.at(-1)?.href;
  const g = await huidigeGebruiker();
  const n = g ? await ongelezen(g.id) : 0;
  return (
    <header className="kop">
      <KopScroll />
      {terug && <TerugKnop standaard={terug} />}
      <div className="kop-tekst">
        {kruimels.length > 0 && (
          <nav className="kruimels" aria-label="Kruimelpad">
            {kruimels.map((k, i) => <span key={`${k.href}${i}`}><Link href={k.href}>{k.naam}</Link><span aria-hidden="true"> › </span></span>)}
            <span aria-current="page">{titel}</span>
          </nav>
        )}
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
