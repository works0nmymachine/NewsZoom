'use client';

import { sectieKlappen } from '@/app/acties-lezer';

/** Sectie die in- en uitklapt; de stand wordt bewaard (bewuste handeling). Kop en acties blijven zichtbaar. */
export function KlapSectie({ id, ingeklapt, kop, acties, children }: { id: string; ingeklapt: boolean; kop: React.ReactNode; acties?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="sectie vandaag-sectie" id={`sectie-${id}`} data-soort={id}>
      <details open={!ingeklapt} onToggle={(e) => { const open = (e.currentTarget as HTMLDetailsElement).open; if (open === ingeklapt) sectieKlappen(id, !open).catch(() => {}); }}>
        <summary className="sectie-kop">{kop}</summary>
        {children}
      </details>
      {acties && <div className="sectie-acties">{acties}</div>}
    </section>
  );
}
