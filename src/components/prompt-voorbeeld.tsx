'use client';

import { useEffect, useRef, useState } from 'react';

/** Toont de volledige systeemprompt zoals hij met de (nog niet opgeslagen) instructies wordt samengesteld. */
export function PromptVoorbeeld({ voor, na }: { voor: string; na: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [eigen, zetEigen] = useState('');
  useEffect(() => {
    const veld = ref.current?.closest('form')?.querySelector<HTMLTextAreaElement>('textarea[name="instructies"]');
    if (!veld) return;
    const lees = () => zetEigen(veld.value.trim());
    lees();
    veld.addEventListener('input', lees);
    return () => veld.removeEventListener('input', lees);
  }, []);
  const blok = eigen ? `\n\nAanvullende instructies van de beheerder of lezer (binnen de vaste regels):\n"""\n${eigen}\n"""` : '';
  return (
    <details ref={ref} className="prompt-voorbeeld">
      <summary>Voorbeeld van de prompt</summary>
      <pre>{voor}{blok}{'\n\n'}{na}</pre>
      <p className="zacht">De vaste regels en het uitvoerformaat staan altijd in de prompt en worden na het antwoord door de code gecontroleerd.</p>
    </details>
  );
}
