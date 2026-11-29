import { AgendaTabs } from './agenda-tabs';

/** Bediening van de agenda vlak boven de vaste navigatie: de onderdelen en, op dezelfde regel, kleine knoppen die een paneel openen. */
export function AgendaDock({ actief, children }: { actief: 'agenda' | 'uit' | 'films'; children: React.ReactNode }) {
  return (
    <div className="agenda-dock">
      <div className="agenda-dock-rij">
        <AgendaTabs actief={actief} />
        <div className="agenda-dock-knoppen">{children}</div>
      </div>
    </div>
  );
}

export function DockKnop({ label, children }: { label: string; children: React.ReactNode }) {
  // Alleen het icoon: de knop zelf draagt de naam (aria-label); de titel toont hem bij aanwijzen.
  return <div title={label}>{children}</div>;
}
