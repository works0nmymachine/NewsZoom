import type { VerkeerItem } from './agenda-db';
import { binnenStraal } from './agenda-filter';

type Gebied = { lat: number; lon: number; naam: string; straal: number };

const ernst = (v: VerkeerItem) => v.ernst === 'hoog' ? 2 : v.ernst === 'middel' ? 1 : 0;

/** Zet het ingestelde gebied vóór gevolgde wegen die daarbuiten liggen. */
export function rangschikVerkeer(items: VerkeerItem[], gebied: Gebied, gevolgdeWegen: string[]): VerkeerItem[] {
  return [...items].sort((a, b) =>
    Number(binnenStraal(b, gebied, gebied.straal)) - Number(binnenStraal(a, gebied, gebied.straal))
    || Number(b.wegen.some((w) => gevolgdeWegen.includes(w))) - Number(a.wegen.some((w) => gevolgdeWegen.includes(w)))
    || Number(b.wegen.some((w) => /^A/.test(w))) - Number(a.wegen.some((w) => /^A/.test(w)))
    || ernst(b) - ernst(a)
    || (a.status === 'actief' ? String(b.start).localeCompare(String(a.start)) : String(a.start).localeCompare(String(b.start)))
  );
}

export function groepeerVerkeerOpType(items: VerkeerItem[]): Array<{ type: string; items: VerkeerItem[] }> {
  const groepen = new Map<string, VerkeerItem[]>();
  for (const item of items) groepen.set(item.type, [...(groepen.get(item.type) ?? []), item]);
  return [...groepen].map(([type, groepItems]) => ({ type, items: groepItems }));
}
