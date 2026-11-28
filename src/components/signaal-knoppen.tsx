'use client';

import { useTransition } from 'react';
import { actieGebruikt, koppelingGewicht, koppelingWijzigen, signaalGeven, signaalOngedaan } from '@/app/acties-lezer';
import { Icoon } from './iconen';
import { useMelding } from './meldingen';

type Soort = 'leuk' | 'niet_interessant' | 'verbergen';
type Scope = 'artikel' | 'verhaal' | 'onderwerp' | 'uitgever';

const BEVESTIGING: Record<Soort, (naam: string) => string> = {
  leuk: (n) => `Meer zoals ${n}`,
  niet_interessant: (n) => `Minder ${n}; na herhaling verdwijnt het vrijwel`,
  verbergen: (n) => `${n} verborgen`,
};

/** Eén signaal met melding en Ongedaan maken. Telt mee voor adaptieve snelkoppelingen als `actie` is gezet. */
export function SignaalKnop({ soort, scope, doel, naam, label, scherm, actie, klein = false }: {
  soort: Soort; scope: Scope; doel: string; naam: string; label: string; scherm?: string; actie?: string; klein?: boolean;
}) {
  const [bezig, start] = useTransition();
  const toon = useMelding();
  return (
    <button type="button" className={klein ? 'snelknop' : 'chip'} disabled={bezig} onClick={() => start(async () => {
      try {
        const { id } = await signaalGeven(soort, scope, doel);
        if (scherm && actie) actieGebruikt(scherm, actie).catch(() => {});
        toon(BEVESTIGING[soort](naam), { knop: { tekst: 'Ongedaan maken', actie: async () => { await signaalOngedaan(id); toon('Teruggezet'); } } });
      } catch {
        toon('Opslaan lukte niet. Probeer het opnieuw.', { fout: true });
      }
    })}>
      {soort === 'leuk' && <Icoon naam="duim" grootte={15} />}
      {soort === 'niet_interessant' && <Icoon naam="nietduim" grootte={15} />}
      {label}
    </button>
  );
}

/** "Hoort niet bij dit verhaal": alleen de koppeling, met Ongedaan maken. Raakt de algemene relevantie niet. */
/** Feedback op een artikel binnen één verhaal: hoort erbij / hoort er niet bij / relevanter / minder relevant. */
export function KoppelFeedback({ lijn, artikel }: { lijn: number; artikel: number }) {
  const [bezig, start] = useTransition();
  const toon = useMelding();
  const doe = (f: () => Promise<unknown>, tekst: string) => start(async () => {
    try { await f(); toon(tekst); } catch { toon('Opslaan lukte niet.', { fout: true }); }
  });
  return (
    <details className="feedback">
      <summary aria-label="Feedback voor dit verhaal">⋯</summary>
      <div className="feedback-knoppen">
        <button type="button" className="chip" disabled={bezig} onClick={() => doe(() => koppelingWijzigen(lijn, artikel, 'actief'), 'Hoort bij dit verhaal')}>Hoort erbij</button>
        <button type="button" className="chip chip-zacht" disabled={bezig} onClick={() => doe(() => koppelingWijzigen(lijn, artikel, 'afgewezen'), 'Niet meer bij dit verhaal')}>Hoort er niet bij</button>
        <button type="button" className="chip" disabled={bezig} onClick={() => doe(() => koppelingGewicht(lijn, artikel, 1), 'Relevanter gemaakt')}>Relevanter</button>
        <button type="button" className="chip chip-zacht" disabled={bezig} onClick={() => doe(() => koppelingGewicht(lijn, artikel, -1), 'Minder relevant gemaakt')}>Minder relevant</button>
      </div>
    </details>
  );
}

export function NietDeelKnop({ lijn, artikel, titel }: { lijn: number; artikel: number; titel: string }) {
  const [bezig, start] = useTransition();
  const toon = useMelding();
  return (
    <button type="button" className="chip chip-zacht" disabled={bezig} onClick={() => start(async () => {
      try {
        const r = await koppelingWijzigen(lijn, artikel, 'afgewezen');
        toon(`Niet meer bij “${titel}”`, { knop: { tekst: 'Ongedaan maken', actie: async () => { await koppelingWijzigen(lijn, artikel, r.vorige ?? 'actief'); toon('Teruggezet'); } } });
      } catch {
        toon('Opslaan lukte niet.', { fout: true });
      }
    })}>Hoort niet bij “{titel}”</button>
  );
}

/** Registreert gebruik van een actie in het ⋯-paneel (voor adaptieve snelkoppelingen) en voert hem dan uit. */
export function GebruikLink({ scherm, actie, href, children, className }: { scherm: string; actie: string; href: string; children: React.ReactNode; className?: string }) {
  return <a className={className} href={href} onClick={() => { actieGebruikt(scherm, actie).catch(() => {}); }}>{children}</a>;
}
