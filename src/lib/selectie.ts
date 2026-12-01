// Van losse berichten naar kaarten: filterregels toepassen, scoren, hetzelfde nieuws bundelen en spreiden.
import { bevestiging, type Bevestiging } from './bevestiging';
import { beoordeel, type Beoordeling, type Regel } from './filters';
import type { Item, Samengevoegd } from './inhoud';
import { geschikt, persoonlijk, selectiviteit,indexSignalen, type Persoonlijk, type Profiel, type Scope } from './persoonlijk';
import { bundel, score, spreidIter, uurOud } from './rangorde.ts';

export type Kaart = { item: Item; ook: Item[]; b: Beoordeling; score: number; nieuwst: string; p: Persoonlijk; bevestiging: Bevestiging };

export type KaartOpties = {
  breed?: boolean;
  profiel?: Profiel;
  naam?: (scope: Scope, doel: string) => string;
  vertrouwen?: Map<string, number>;
  perVerhaal?: boolean; // standaard: berichten van hetzelfde verhaal (binnen 24 uur) worden één kaart met meerdere bronnen
  chronologisch?: boolean; // Nieuwste: geen persoonlijke geschiktheid; voorkeuren alleen als beperkte tie-breaker in tijd
};

const redactie = (i: Item) => i.uitgever ?? i.bron;

/**
 * Kaarten in volgorde van score. Breed = ook verborgen berichten (gedimd).
 * Een zoekterm negeert verberg-regels niet hier; dat doet de zoekpagina zelf.
 */
export function kaarten(items: Item[], regels: Regel[], nu: Date, { breed = false, profiel, naam, vertrouwen, perVerhaal = true, chronologisch = false }: KaartOpties = {}): Kaart[] {
  const s = profiel ? selectiviteit(profiel.signalen) : 0;
  const signaalIndex=profiel?indexSignalen(profiel.signalen):undefined;
  const beoordeeld = items
    .map((item) => ({ item, b: beoordeel(item, regels), p: persoonlijk(item, profiel, nu, naam,signaalIndex) }))
    .filter((x) => breed || (x.b.zichtbaar && !x.p.verborgen && (chronologisch || geschikt(x.item, x.p, s))));
  const perId = new Map(beoordeeld.map((x) => [x.item.id, x]));
  const sc = (x: (typeof beoordeeld)[number], extraBronnen = 0) => score(x.item, x.b.gewicht + x.p.extra, nu, extraBronnen) * x.p.factor;
  const opScore = [...beoordeeld].sort((a, z) => chronologisch
    ? z.item.gepubliceerd.localeCompare(a.item.gepubliceerd) || a.item.id.localeCompare(z.item.id)
    : sc(z) - sc(a));
  const vertrouwd = (bron: string) => vertrouwen?.get(bron) ?? 0;
  const bundels = bundel(opScore.map((x) => x.item));
  return (perVerhaal ? perVerhaalSamen(bundels) : bundels).map(({ hoofd, ook }) => {
    const x = perId.get(hoofd.id)!;
    const onafhankelijk = new Set(ook.filter((o) => !o.syndicatie).map(redactie).filter((r) => r !== redactie(hoofd)));
    const nieuwst = [hoofd, ...ook].map((i) => i.gepubliceerd).sort().at(-1)!;
    return { item: hoofd, ook, b: x.b, p: x.p, score: sc(x, onafhankelijk.size), nieuwst, bevestiging: bevestiging(hoofd, ook, vertrouwd) };
  }).sort((a, z) => chronologisch
    ? z.nieuwst.localeCompare(a.nieuwst) || a.item.id.localeCompare(z.item.id)
    : z.score - a.score);
}

const DAG_MS = 24 * 3_600_000;

/**
 * Eén kaart per verhaal: bundels van hetzelfde verhaal die binnen 24 uur van elkaar verschenen, worden samengevoegd.
 * Het hoofdbericht is dat van de bundel met de hoogste score (de invoer is al op score gesorteerd); de rest wordt
 * "ook bij". Zo staat Spanje niet drie keer onder elkaar, maar één keer met drie bronnen.
 */
export function perVerhaalSamen<T extends { verhaal?: string; gebeurtenis?: string; gepubliceerd: string; id: string }>(bundels: { hoofd: T; ook: T[] }[]): { hoofd: T; ook: T[] }[] {
  const uit: { hoofd: T; ook: T[]; tijden: number[] }[] = [];
  for (const b of bundels) {
    const t = Math.max(...[b.hoofd, ...b.ook].map((i) => new Date(i.gepubliceerd).getTime()));
    const doel = b.hoofd.verhaal && !b.hoofd.gebeurtenis ? uit.find((u) => !u.hoofd.gebeurtenis && u.hoofd.verhaal === b.hoofd.verhaal && u.tijden.some((x) => Math.abs(x - t) <= DAG_MS)) : undefined;
    if (doel) {
      for (const i of [b.hoofd, ...b.ook]) if (i.id !== doel.hoofd.id && !doel.ook.some((o) => o.id === i.id)) doel.ook.push(i);
      doel.tijden.push(t);
    } else uit.push({ hoofd: b.hoofd, ook: [...b.ook], tijden: [t] });
  }
  return uit.map(({ hoofd, ook }) => ({ hoofd, ook }));
}

/** Algemeen belang zonder persoonlijke weging: belang van het bericht plus onafhankelijke bronnen. */
export const nieuwswaarde = (k: Kaart) => k.item.belang + (k.item.breaking ? 2 : 0) + Math.min(2, 0.5 * Math.max(0, k.bevestiging.onafhankelijk - 1));

/**
 * Nieuwste: publicatietijd domineert. Meer/Minder, geleerde interesses en algemeen belang
 * mogen de volgorde maximaal tien minuten verschuiven. Een ruim nieuwer bericht blijft
 * dus boven een ouder favoriet bericht, terwijl bijna gelijktijdige berichten wel
 * rekening houden met de gekozen zwaartepunten.
 */
export function nieuwstePrioriteit(k: Kaart): number {
  const tijd = Date.parse(k.nieuwst);
  const factor = Math.log2(Math.max(0.01, k.p.factor));
  const gewicht = k.b.gewicht + k.p.extra + factor + (k.item.belang - 1) * 0.25;
  const correctieMinuten = Math.max(-10, Math.min(10, gewicht * 3));
  return tijd + correctieMinuten * 60_000;
}

/** Nieuwste met kleine voorkeurcorrectie, Relevant met persoonlijke score, Belang zonder persoonlijk gewicht. */
export function sorteerKaarten(lijst: Kaart[], sortering: 'nieuwste' | 'relevant' | 'belang'): Kaart[] {
  if (sortering === 'relevant') return [...lijst].sort((a, z) => z.score - a.score);
  if (sortering === 'belang') return [...lijst].sort((a, z) => nieuwswaarde(z) - nieuwswaarde(a) || z.nieuwst.localeCompare(a.nieuwst));
  return [...lijst].sort((a, z) => nieuwstePrioriteit(z) - nieuwstePrioriteit(a) || z.nieuwst.localeCompare(a.nieuwst));
}

/** De beste n kaarten, met spreiding over bronnen en hoogstens één kaart per verhaal. */
export function top(lijst: Kaart[], n: number): Kaart[] {
  if(n<=0)return [];
  const gespreid = spreidIter(lijst, (k) => k.score, (k) => [redactie(k.item)]);
  const verhalen = new Set<string>();
  const uit: Kaart[] = [];
  for (const k of gespreid) {
    if (k.item.verhaal && verhalen.has(k.item.verhaal)) continue;
    if (k.item.verhaal) verhalen.add(k.item.verhaal);
    uit.push(k);
    if (uit.length === n) break;
  }
  return uit;
}

/** Berichten jonger dan het aantal uren; is dat te weinig, dan de nieuwste die er zijn. */
export function recent(items: Item[], nu: Date, uren: number, minimaal: number): Item[] {
  const jong = items.filter((i) => uurOud(i.gepubliceerd, nu) <= uren);
  if (jong.length >= minimaal) return jong;
  return [...items].sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, Math.max(minimaal, jong.length));
}

/** Korte, concrete reden waarom een kaart er staat. */
export function reden(k: Kaart, inhoud: Samengevoegd): string | null {
  const d = k.b.doorslaggevend;
  if (d && d.actie === 'meer') {
    const naam = d.doelSoort === 'verhaal' ? inhoud.verhalen.get(d.doelId)?.titel : d.doelSoort === 'onderwerp' ? inhoud.onderwerpen.get(d.doelId)?.naam : inhoud.bronnen.get(d.doelId)?.naam;
    return `Je volgt ${naam ?? d.doelId}`;
  }
  const bronnen = new Set([redactie(k.item), ...k.ook.map(redactie)]).size;
  if (bronnen >= 3) return `Bij ${bronnen} bronnen`;
  if (k.item.belang >= 3) return 'Belangrijke ontwikkeling';
  return null;
}

/** Groepeert kaarten per kalenderdag (Europe/Amsterdam), nieuwste dag eerst. */
export function perDag(lijst: Kaart[], nu: Date): { dag: string; naam: string; kaarten: Kaart[] }[] {
  const fmt = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });
  const naamFmt = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'long', day: 'numeric', month: 'long' });
  const vandaag = fmt.format(nu);
  const gisteren = fmt.format(new Date(nu.getTime() - 86_400_000));
  const groepen = new Map<string, Kaart[]>();
  for (const k of [...lijst].sort((a, z) => z.nieuwst.localeCompare(a.nieuwst))) {
    const dag = fmt.format(new Date(k.nieuwst));
    groepen.set(dag, [...(groepen.get(dag) ?? []), k]);
  }
  return [...groepen.entries()].map(([dag, kaarten]) => ({
    dag,
    naam: dag === vandaag ? 'Vandaag' : dag === gisteren ? 'Gisteren' : naamFmt.format(new Date(kaarten[0].nieuwst)),
    kaarten,
  }));
}
