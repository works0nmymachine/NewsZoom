import type { Koers } from '@/lib/koersmeting';
import { procent } from '@/lib/koersmeting';
import { datumKort } from '@/lib/weergave';

/** Laatste slotkoers bovenaan, met de verandering ten opzichte van de slotkoers daarvoor. Geen live koers. */
export function KoersKop({ koersen, valuta, crypto = false }: { koersen: Koers[]; valuta?: string | null; crypto?: boolean }) {
  const laatste = koersen.at(-1)!;
  const vorige = koersen.at(-2);
  const fmt = (v: number, teken = false) => {
    const o: Intl.NumberFormatOptions = { maximumFractionDigits: v > 1000 ? 0 : 2, minimumFractionDigits: v > 1000 ? 0 : 2, signDisplay: teken ? 'exceptZero' : 'auto' };
    try { return v.toLocaleString('nl-NL', valuta ? { ...o, style: 'currency', currency: valuta } : o); } catch { return v.toLocaleString('nl-NL', o); }
  };
  const d = vorige ? laatste.slot - vorige.slot : null;
  return (
    <div className="koers-kop">
      <p className="koers-prijs">{fmt(laatste.slot)}</p>
      {d !== null && vorige && (
        <p className={d < 0 ? 'daal' : 'stijg'}><strong>{fmt(d, true)} ({procent((d / vorige.slot) * 100)})</strong></p>
      )}
      <p className="zacht">{crypto ? 'Slot (00:00 UTC)' : 'Slotkoers'} {datumKort(laatste.datum)}{vorige ? `, t.o.v. ${datumKort(vorige.datum)}` : ''}. Geen live koers.</p>
    </div>
  );
}
