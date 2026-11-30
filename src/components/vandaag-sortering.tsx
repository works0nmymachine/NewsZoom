'use client';

import { useRef } from 'react';
import { sorteringWisselen } from '@/app/acties-lezer';

type Sortering = 'nieuwste' | 'relevant' | 'belang';

/** Eén compacte sorteerkeuze, zelfde persistente serveractie als de eerdere drie knoppen. */
export function VandaagSortering({ waarde }: { waarde: Sortering }) {
  const formulier = useRef<HTMLFormElement>(null);
  return (
    <form ref={formulier} action={sorteringWisselen} className="vandaag-sorteerformulier">
      <label htmlFor="vandaag-sortering" className="sr-only">Sorteer nieuws op</label>
      <select id="vandaag-sortering" name="sortering" className="vandaag-sorteerkeuze"
        defaultValue={waarde} onChange={() => formulier.current?.requestSubmit()}>
        <option value="nieuwste">Nieuwste</option>
        <option value="relevant">Relevant</option>
        <option value="belang">Belang</option>
      </select>
      <noscript><button type="submit" className="chip">Toepassen</button></noscript>
    </form>
  );
}
