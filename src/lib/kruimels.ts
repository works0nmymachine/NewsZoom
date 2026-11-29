/** Een stap in het kruimelpad bovenin: naam en waar hij naartoe gaat. */
export type Kruimel = { naam: string; href: string };

// Vaste pagina's: de naam die in het kruimelpad staat. De eerste die past wint.
const VAST: [RegExp, string][] = [
  [/^\/(\?|#|$)/, 'Vandaag'],
  [/^\/mijn-nieuws\/interesse\//, 'Interesse'],
  [/^\/mijn-nieuws/, 'Mijn Nieuws'],
  [/^\/finance\/zoeken/, 'Instrument zoeken'],
  [/^\/finance(\?|#|$)/, 'Finance'],
  [/^\/agenda\/films/, 'Films'],
  [/^\/agenda\/uit/, 'Uitgaan'],
  [/^\/agenda(\?|#|$)/, 'Bereikbaarheid'],
  [/^\/bronnen\/nieuw/, 'Bron toevoegen'],
  [/^\/bronnen\/voorstellen/, 'Bronnen zoeken'],
  [/^\/bronnen(\?|#|$)/, 'Bronnen'],
  [/^\/instellingen\/secties/, 'Secties'],
  [/^\/instellingen/, 'Instellingen'],
  [/^\/verhalen(\?|#|$)/, 'Verhalen'],
  [/^\/volgen(\?|#|$)/, 'Volgen'],
  [/^\/zoeken/, 'Zoeken'],
  [/^\/filters/, 'Filters'],
  [/^\/meldingen/, 'Meldingen'],
  [/^\/beheer\/ai/, 'AI Control Center'],
  [/^\/beheer\/bronnen/, 'Bronnen beoordelen'],
  [/^\/beheer(\?|#|$)/, 'Beheer'],
];

/** Naam van een vaste pagina, of null als het pad niet bekend is (dan noemt de pagina zelf de naam). */
export function naamVoorPad(href: string): string | null {
  return VAST.find(([re]) => re.test(href))?.[1] ?? null;
}

/** Alleen interne paden (geen //host, geen protocol): veilig om als terug- en kruimellink te gebruiken. */
export function veiligIntern(pad: string | undefined | null): string | null {
  const p = String(pad ?? '');
  return p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') && p.length <= 300 ? p : null;
}

/**
 * Een kruimelpad meegeven aan een pagina die vanaf meerdere plekken te openen is (bericht, verhaal):
 * ?k=Finance|/finance&k=AEX|/finance/index/aex. Alleen interne paden; namen ingekort.
 */
export function metPad(href: string, pad: Kruimel[]): string {
  const s = new URLSearchParams();
  for (const k of pad) s.append('k', `${k.naam.replace(/\|/g, ' ').slice(0, 60)}|${k.href}`);
  return `${href}${href.includes('?') ? '&' : '?'}${s}`;
}

/** Het meegegeven kruimelpad uit de zoekparameters; leeg als er niets (geldigs) is meegegeven. */
export function padUit(k: string | string[] | undefined): Kruimel[] {
  return ([] as string[]).concat(k ?? []).slice(0, 5).flatMap((x) => {
    const i = x.indexOf('|');
    const naam = x.slice(0, i).trim().slice(0, 60);
    const href = veiligIntern(x.slice(i + 1));
    return i > 0 && naam && href ? [{ naam, href }] : [];
  });
}
