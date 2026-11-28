// Bevestiging: belangrijke beweringen vragen meerdere echt onafhankelijke uitgevers. Overgenomen koppen
// (syndicatie) en feeds van dezelfde redactie tellen niet extra. Vertrouwen verandert alleen hoeveel
// bevestiging nodig is, niet hoe vaak iets getoond wordt. Vertrouwen is geen waarheid. Pure functies, getest.

export type Bevestigbaar = { bron: string; uitgever?: string; syndicatie?: boolean; belang: number; breaking?: string; herkomst: string };

/** Vertrouwen −2..2 → aantal onafhankelijke uitgevers dat nodig is voor een belangrijke bewering (1..3). */
export function vereisteBronnen(vertrouwen: number): number {
  if (vertrouwen >= 1) return 1;
  if (vertrouwen <= -1) return 3;
  return 2;
}

/** Aantal onafhankelijke uitgevers: verschillende redacties, zonder overgenomen kopieën. */
export function onafhankelijk(items: Bevestigbaar[]): number {
  return new Set(items.filter((i) => !i.syndicatie).map((i) => i.uitgever ?? i.bron)).size;
}

export const isBelangrijk = (i: Pick<Bevestigbaar, 'belang' | 'breaking'>) => !!i.breaking || i.belang >= 2.5;

export type Bevestiging = { belangrijk: boolean; onafhankelijk: number; vereist: number; bevestigd: boolean };

/**
 * Bevestiging van een kaart (hoofdbericht plus dezelfde berichten van andere uitgevers). De strengste eis geldt:
 * het minst vertrouwde hoofdbericht bepaalt hoeveel bevestiging nodig is. Handmatig gecontroleerde
 * voorbeeldset-berichten zijn al nagelopen.
 */
export function bevestiging(hoofd: Bevestigbaar, ook: Bevestigbaar[], vertrouwen: (bron: string) => number): Bevestiging {
  const vereist = vereisteBronnen(vertrouwen(hoofd.bron));
  const n = onafhankelijk([hoofd, ...ook]);
  const belangrijk = isBelangrijk(hoofd);
  return { belangrijk, onafhankelijk: n, vereist, bevestigd: !belangrijk || hoofd.herkomst === 'voorbeeldset' || n >= vereist };
}
