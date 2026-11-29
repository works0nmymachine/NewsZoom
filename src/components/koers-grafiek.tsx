'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';

export type Punt = { datum: string; slot: number };
export type Markering = { id: string; datum: string; slot: number; titel: string; procent?: string; href: string };

const datumTekst = (iso: string) => new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
const kortDatum = (iso: string) => new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/**
 * Koersgrafiek met aanraken: schuif met je vinger (of muis) over de grafiek en de regel erboven toont datum, slotkoers
 * en de verandering sinds het begin van de periode. Staat er op die dag een nieuwsbericht, dan staat de link erbij;
 * de gele punten zijn ook zelf aan te tikken (met een ruim tikvlak). Verticaal scrollen blijft werken.
 */
export function KoersGrafiek({ koersen, markeringen, gekozen, venster, valuta }: {
  koersen: Punt[]; markeringen: Markering[]; gekozen?: string; venster?: { van: string; tot: string }; valuta?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [actief, zet] = useState<number | null>(null);
  const B = 640, H = 260, L = 8, R = 60, T = 14, O = 26;
  const min = Math.min(...koersen.map((k) => k.slot)), max = Math.max(...koersen.map((k) => k.slot));
  const span = max - min || 1;
  const n = koersen.length;
  const x = (i: number) => L + (n > 1 ? i / (n - 1) : 0.5) * (B - L - R);
  const y = (v: number) => T + (1 - (v - min) / span) * (H - T - O);
  const index = new Map(koersen.map((k, i) => [k.datum, i]));
  const pad = koersen.map((k, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(k.slot).toFixed(1)}`).join(' ');
  const bedrag = (v: number) => {
    try { return valuta ? v.toLocaleString('nl-NL', { style: 'currency', currency: valuta, maximumFractionDigits: v > 1000 ? 0 : 2 }) : v.toLocaleString('nl-NL', { maximumFractionDigits: 2 }); } catch { return v.toLocaleString('nl-NL', { maximumFractionDigits: 2 }); }
  };

  const kies = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const vx = ((clientX - r.left) / r.width) * B;
    zet(Math.max(0, Math.min(n - 1, Math.round(((vx - L) / (B - L - R)) * (n - 1)))));
  };

  const i = actief ?? n - 1;
  const k = koersen[i];
  const verschil = ((k.slot - koersen[0].slot) / koersen[0].slot) * 100;
  const opDag = markeringen.filter((m) => m.datum === k.datum);
  const labels = [0, 0.5, 1].map((f) => min + f * span);
  const assen = n > 2 ? [0, Math.round((n - 1) / 2), n - 1] : [0, n - 1];

  return (
    <div className="koersgrafiek">
      <p className="koers-uitlees" aria-live="polite">
        <span><strong>{bedrag(k.slot)}</strong> <span className="zacht">{actief === null ? 'laatste slot · ' : ''}{datumTekst(k.datum)}</span></span>
        <span className={verschil < 0 ? 'daal' : 'stijg'}>{verschil >= 0 ? '+' : ''}{verschil.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}% sinds {kortDatum(koersen[0].datum)}</span>
      </p>
      <svg ref={ref} className="grafiek" viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Koersgrafiek; schuif eroverheen voor de koers per dag"
        onPointerDown={(e) => kies(e.clientX)} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) kies(e.clientX); }}>
        {venster && index.has(venster.van) && index.has(venster.tot) && (
          <rect className="venster" x={x(index.get(venster.van)!)} y={T} width={Math.max(3, x(index.get(venster.tot)!) - x(index.get(venster.van)!))} height={H - T - O} />
        )}
        {labels.map((v) => <g key={v}><line className="as" x1={L} x2={B - R} y1={y(v)} y2={y(v)} /><text className="astekst" x={B - R + 4} y={y(v) + 4}>{v.toLocaleString('nl-NL', { maximumFractionDigits: v > 1000 ? 0 : 2 })}</text></g>)}
        {assen.map((a, j) => <text key={a} className="astekst" x={x(a)} y={H - 8} textAnchor={j === 0 ? 'start' : j === assen.length - 1 ? 'end' : 'middle'}>{kortDatum(koersen[a].datum)}</text>)}
        <path className="lijn-koers" d={pad} />
        {actief !== null && <>
          <line className="kruis" x1={x(i)} x2={x(i)} y1={T} y2={H - O} />
          <circle className="kruis-punt" cx={x(i)} cy={y(k.slot)} r={6} />
        </>}
        {markeringen.map((m) => {
          const mi = index.get(m.datum);
          if (mi === undefined) return null;
          return (
            <Link key={m.id} href={m.href} onPointerDown={(e) => e.stopPropagation()} aria-label={m.titel}>
              <title>{m.titel}</title>
              <circle className="markering-vlak" cx={x(mi)} cy={y(m.slot)} r={22} />
              <circle className={m.id === gekozen ? 'markering-actief' : 'markering'} cx={x(mi)} cy={y(m.slot)} r={m.id === gekozen ? 9 : 7} />
            </Link>
          );
        })}
      </svg>
      {opDag.length > 0 && (
        <ul className="koers-nieuws">{opDag.map((m) => <li key={m.id}><Link href={m.href}>{m.titel}</Link>{m.procent && <span className="zacht"> · {m.procent}</span>}</li>)}</ul>
      )}
    </div>
  );
}
