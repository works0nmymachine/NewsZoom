// Adaptieve snelkoppelingen: acties die je vaak via ⋯ gebruikt, verschijnen langzaam als knop op de kaart.
// Vaste, essentiële knoppen veranderen nooit. Hooguit SLOTS extra knoppen; een actie komt pas na een drempel,
// verdringt een bestaande knop alleen met duidelijke voorsprong (hysterese) en houdt dan dezelfde positie.
// Vastgepinde acties gaan voor. Pure functie, getest.

export const SLOTS = 2;
export const DREMPEL = 5; // vervallende score (gebruik met halfwaarde 14 dagen)
export const BLIJF = 2; // onder deze score verdwijnt een knop weer
export const HYSTERESE = 1.5; // nieuwe actie moet zoveel keer vaker gebruikt zijn dan de huidige knop

export const SNELACTIES = {
  leuk: 'Interessant',
  niet_interessant: 'Niet interessant',
  samenvatten: 'Samenvatten',
  achtergrond: 'Achtergrond',
  volgen: 'Volg verhaal',
} as const;
export type SnelActie = keyof typeof SNELACTIES;

export type Gebruik = { actie: string; score: number; vastgepind: boolean };

export function kiesSnelkoppelingen(gebruik: Gebruik[], huidig: string[], slots = SLOTS): string[] {
  const geldig = gebruik.filter((g) => g.actie in SNELACTIES);
  const score = new Map(geldig.map((g) => [g.actie, g.score]));
  const gepind = geldig.filter((g) => g.vastgepind).map((g) => g.actie).slice(0, slots);
  // Bestaande posities behouden zolang de actie nog genoeg gebruikt wordt (of vastgepind is).
  const uit: (string | null)[] = Array.from({ length: slots }, (_, n) => {
    const a = huidig[n];
    return a && (gepind.includes(a) || (score.get(a) ?? 0) >= BLIJF) ? a : null;
  });
  // Vastgepinde acties die nog geen plek hebben: eerst een lege plek, anders de zwakste niet-gepinde.
  for (const a of gepind) {
    if (uit.includes(a)) continue;
    let plek = uit.indexOf(null);
    if (plek < 0) plek = zwakste(uit, score, gepind);
    if (plek >= 0) uit[plek] = a;
  }
  const kandidaten = geldig.filter((g) => !uit.includes(g.actie) && g.score >= DREMPEL).sort((a, b) => b.score - a.score);
  for (const k of kandidaten) {
    const leeg = uit.indexOf(null);
    if (leeg >= 0) { uit[leeg] = k.actie; continue; }
    const plek = zwakste(uit, score, gepind);
    if (plek >= 0 && k.score > (score.get(uit[plek]!) ?? 0) * HYSTERESE) uit[plek] = k.actie;
  }
  return uit.filter((a): a is string => !!a);
}

function zwakste(uit: (string | null)[], score: Map<string, number>, gepind: string[]): number {
  let plek = -1;
  let laagste = Infinity;
  uit.forEach((a, n) => {
    if (!a || gepind.includes(a)) return;
    const s = score.get(a) ?? 0;
    if (s < laagste) { laagste = s; plek = n; }
  });
  return plek;
}
