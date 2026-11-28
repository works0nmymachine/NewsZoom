import { AgendaTabs } from './agenda-tabs';

/** Bediening van de agenda vlak boven de vaste navigatie: onderdelen en knoppen die een paneel openen. */
export function AgendaDock({ actief, children }: { actief: 'agenda' | 'uit' | 'films'; children: React.ReactNode }) {
  return (
    <div className="agenda-dock">
      <AgendaTabs actief={actief} />
      <div className="agenda-dock-knoppen">{children}</div>
    </div>
  );
}

export function DockKnop({ label, children }: { label: string; children: React.ReactNode }) {
  return <div>{children}<span>{label}</span></div>;
}
