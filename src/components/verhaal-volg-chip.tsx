'use client';

import { useOptimistic, useTransition } from 'react';
import { Icoon } from './iconen';
import { useRegel } from './kaart-menu';

/** Compacte Volgen-knop voor een verhaal in een lijst (Mijn Nieuws), met Ongedaan maken in de melding. */
export function VerhaalVolgChip({ id, naam, volgt }: { id: string; naam: string; volgt: boolean }) {
  const [bezig, start] = useTransition();
  const [aan, zet] = useOptimistic(volgt);
  const wijzig = useRegel();
  return (
    <button type="button" className="chip" aria-pressed={aan} disabled={bezig}
      onClick={() => start(async () => { zet(!aan); await wijzig('verhaal', id, naam, aan ? 'wissen' : 'meer'); })}>
      {aan ? <><Icoon naam="check" grootte={14} />Volgt</> : <><Icoon naam="plus" grootte={14} />Volgen</>}
    </button>
  );
}
