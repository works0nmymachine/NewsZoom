// Voorstellen voor nieuwe verhalen, zonder AI: namen die de afgelopen week samen in koppen van meerdere redacties
// op meerdere dagen staan, en nog bij geen verhaal horen. Een voorstel is een trefwoordregel; jij beslist.
import { zonderAccenten } from './herkenning';

export type VoorstelItem = { titel: string; bron: string; gepubliceerd: string; verhaal?: string };
export type VerhaalVoorstel = { termen: string[]; aantal: number; bronnen: number; dagen: number; koppen: string[] };

// Te algemeen, of wel een hoofdletter maar geen naam.
const STOP = new Set(('de het een en in op van voor met na bij om als dit dat deze die er is zijn wordt niet geen meer nog ook wel wat wie waar waarom hoe door over uit tot aan te naar live update video foto podcast opinie analyse ' +
  'the a an and or of in on for with after at by to from as is are was were it its this that these how why what who when where will can could new more not no his her their they he she we you your ' +
  'maandag dinsdag woensdag donderdag vrijdag zaterdag zondag monday tuesday wednesday thursday friday saturday sunday januari februari maart april mei juni juli augustus september oktober november december january february march may june july august october december ' +
  'kerst christmas nieuwjaar nederland nederlandse nederlander nederlanders europa europese eu europe european amerika amerikaanse vs us uk america american president minister kabinet kamer senaat politie rechter ' +
  'ai ceo dag jaar week uur man vrouw kind').split(' '));

/** Namen in een kop: woorden met een hoofdletter die niet alleen door de zinsbouw of Title Case zo geschreven zijn. */
export function namenIn(titel: string): string[] {
  const woorden = titel.replace(/['’]s\b/g, '').match(/[\p{L}\p{N}][\p{L}\p{N}'’&-]*/gu) ?? [];
  const lang = woorden.filter((w) => w.length > 3);
  // Kop In Title Case (Engels): hoofdletters zeggen dan niets.
  if (lang.length >= 5 && lang.filter((w) => /^\p{Lu}/u.test(w)).length / lang.length > 0.75) return [];
  const uit = new Set<string>();
  woorden.forEach((w, n) => {
    if (w.length < 3 || !/^\p{Lu}/u.test(w) || STOP.has(zonderAccenten(w).toLowerCase())) return;
    if (n === 0 && !/\p{Lu}.*\p{Lu}/u.test(w) && !woorden.slice(1).includes(w)) { uit.add(`?${w}`); return; }
    uit.add(w);
  });
  return [...uit];
}

export function verhaalVoorstellen(items: VoorstelItem[], maximaal = 6): VerhaalVoorstel[] {
  const los = items.filter((i) => !i.verhaal).map((i) => ({ i, ruw: namenIn(i.titel) }));
  // Het eerste woord van een kop telt alleen als het elders midden in een kop ook met hoofdletter staat.
  const zeker = new Set(los.flatMap((x) => x.ruw.filter((w) => !w.startsWith('?'))));
  const paren = new Map<string, VoorstelItem[]>();
  for (const { i, ruw } of los) {
    const namen = [...new Set(ruw.map((w) => w.replace(/^\?/, '')))].filter((w) => zeker.has(w)).sort();
    for (let a = 0; a < namen.length; a++) for (let b = a + 1; b < namen.length; b++) {
      const k = `${namen[a]}\n${namen[b]}`;
      paren.set(k, [...(paren.get(k) ?? []), i]);
    }
  }
  const kandidaten = [...paren].map(([k, l]) => ({
    termen: k.split('\n'), items: l, aantal: l.length, bronnen: new Set(l.map((x) => x.bron)).size, dagen: new Set(l.map((x) => x.gepubliceerd.slice(0, 10))).size,
  })).filter((v) => v.aantal >= 3 && v.bronnen >= 2 && v.dagen >= 2).sort((a, b) => b.bronnen * b.dagen * b.aantal - a.bronnen * a.dagen * a.aantal);
  const uit: VerhaalVoorstel[] = [];
  const gebruikt = new Set<VoorstelItem>();
  for (const v of kandidaten) {
    // Overlapt dit grotendeels met een eerder voorstel, dan is het hetzelfde verhaal.
    if (v.items.filter((x) => gebruikt.has(x)).length > v.aantal / 2) continue;
    v.items.forEach((x) => gebruikt.add(x));
    uit.push({ termen: v.termen, aantal: v.aantal, bronnen: v.bronnen, dagen: v.dagen, koppen: v.items.slice(0, 3).map((x) => x.titel) });
    if (uit.length >= maximaal) break;
  }
  return uit;
}

/** Leesbare id uit een naam: "Trump en ASML" → "eigen-trump-en-asml". */
export const verhaalId = (titel: string) => `eigen-${zonderAccenten(titel).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'verhaal'}`;
