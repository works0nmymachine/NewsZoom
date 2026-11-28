import { AgendaTabs } from './agenda-tabs';

/** Bediening van de agenda vlak boven de vaste navigatie: knoppen die een paneel openen, daaronder de onderdelen. */
export function AgendaDock({ actief, children }: { actief: 'agenda' | 'uit' | 'films'; children: React.ReactNode }) {
  return (
    <div className="agenda-dock">
      <div className="agenda-dock-knoppen">{children}</div>
      <AgendaTabs actief={actief} />
    </div>
  );
}

export function DockKnop({ label, children }: { label: string; children: React.ReactNode }) {
  return <div>{children}<span>{label}</span></div>;
}
