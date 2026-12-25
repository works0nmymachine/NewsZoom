// Eigen interesses: een naam plus zoektermen en uitsluitingen. Pure functies, getest.
export type Deel = { naam: string; termen: string[] };
export type Interesse = { id: number; naam: string; zoektermen: string[]; uitsluitingen: string[]; gedempt: boolean; verhaallijn?: number | null; delen?: Deel[]; in_finance?: boolean };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const woord = (term: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term.trim())}`, 'iu');

/** Splitst invoer op komma's of nieuwe regels; leeg en dubbel eruit. */
export function termen(invoer: string): string[] {
  const gezien = new Set<string>();
  return invoer.split(/[,\n]/).map((t) => t.trim()).filter((t) => t.length > 1 && t.length <= 60)
    .filter((t) => (gezien.has(t.toLowerCase()) ? false : (gezien.add(t.toLowerCase()), true))).slice(0, 20);
}

/** Deelmarkten en spelers, één per regel: "Datawarehouses: snowflake, bigquery" of alleen een naam. */
export function delenUit(invoer: string): Deel[] {
  const gezien = new Set<string>();
  return invoer.split('\n').map((r) => {
    const [naam, ...rest] = r.split(':');
    return { naam: naam.trim().slice(0, 60), termen: termen(rest.join(':')) };
  }).filter((d) => d.naam.length > 1 && !gezien.has(d.naam.toLowerCase()) && !!gezien.add(d.naam.toLowerCase()))
    .map((d) => ({ ...d, termen: d.termen.length ? d.termen : [d.naam] })).slice(0, 12);
}
export const delenTekst = (delen: Deel[] = []) => delen.map((d) => d.termen.length === 1 && d.termen[0] === d.naam ? d.naam : `${d.naam}: ${d.termen.join(', ')}`).join('\n');

/** Alle termen waarop de interesse zoekt: de eigen termen (of de naam) plus die van de delen. Zo telt een bericht over een speler ook mee. */
export function zoektermenMetDelen(naam: string, zoek: string[], delen: Deel[]): string[] {
  if (!delen.length) return zoek;
  const uit = new Map<string, string>();
  for (const t of [...(zoek.length ? zoek : [naam]), ...delen.flatMap((d) => d.termen)]) if (!uit.has(t.toLowerCase())) uit.set(t.toLowerCase(), t);
  return [...uit.values()].slice(0, 60);
}
/** De eigen termen zonder die van de delen, om in het formulier te tonen. */
export function eigenTermen(i: Pick<Interesse, 'naam' | 'zoektermen' | 'delen'>): string[] {
  const vanDelen = new Set((i.delen ?? []).flatMap((d) => d.termen.map((t) => t.toLowerCase())));
  const eigen = i.zoektermen.filter((t) => !vanDelen.has(t.toLowerCase()));
  return vanDelen.size && eigen.length === 1 && eigen[0] === i.naam ? [] : eigen;
}

/** Past de tekst bij de interesse? Een term matcht aan het begin van een woord (haven → havendag). */
export function past(tekst: string, i: Pick<Interesse, 'naam' | 'zoektermen' | 'uitsluitingen'>): boolean {
  const zoek = i.zoektermen.length ? i.zoektermen : [i.naam];
  if (!zoek.some((t) => woord(t).test(tekst))) return false;
  return !i.uitsluitingen.some((t) => woord(t).test(tekst));
}

/** De tekst waarop een interesse zoekt: kop, samenvatting en ook de bron (een bericht van de Databricks-blog hoort bij Databricks). */
export const interesseTekst = (i: { titel: string; samenvatting: string; nieuw?: string; uitgever?: string; bron: string }) =>
  `${i.titel} ${i.samenvatting} ${i.nieuw ?? ''} ${i.uitgever ?? ''} ${i.bron.replace(/-/g, ' ')}`;
