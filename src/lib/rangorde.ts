// Volgorde van berichten: belang en persoonlijke regels, met tijdsverval, bundeling van hetzelfde
// nieuws uit meerdere bronnen en spreiding over bronnen en verhalen. Pure functies, getest.
import { zonderAccenten } from './herkenning.ts';

/** Na zoveel uur telt een bericht nog half zo zwaar. */
export const HALFWAARDE_UUR = 18;

export type Rangbaar = {
  id: string; gebeurtenis?: string; bron: string; uitgever?: string; verhaal?: string; titel: string; url: string; gepubliceerd: string; belang: number;
};

const redactie = (x: Rangbaar) => x.uitgever ?? x.bron;

export function uurOud(iso: string, nu: Date): number {
  return Math.max(0, (nu.getTime() - new Date(iso).getTime()) / 3_600_000);
}

export function versheid(iso: string, nu: Date): number {
  return 0.5 ** (uurOud(iso, nu) / HALFWAARDE_UUR);
}

/**
 * Score: (belang + persoonlijk gewicht + 1 + bonus voor extra bronnen) × versheid.
 * Minder hiervan (−2) zet een gewoon bericht vrijwel onderaan; Meer hiervan (+2) tilt het op.
 */
export function score(item: Pick<Rangbaar, 'belang' | 'gepubliceerd'>, gewicht: number, nu: Date, extraBronnen = 0): number {
  const basis = Math.max(0.1, item.belang + gewicht + 1 + Math.min(2, 0.5 * extraBronnen));
  return basis * versheid(item.gepubliceerd, nu);
}

const STOP = new Set([
  'de', 'het', 'een', 'van', 'en', 'in', 'op', 'met', 'voor', 'naar', 'bij', 'door', 'over', 'uit', 'om', 'aan', 'als', 'niet', 'nog',
  'wordt', 'worden', 'zijn', 'is', 'was', 'heeft', 'hebben', 'dat', 'die', 'dit', 'deze', 'ook', 'maar', 'meer', 'na', 'tot', 'te', 'er',
  'the', 'of', 'and', 'to', 'for', 'on', 'with', 'at', 'by', 'from', 'as', 'is', 'are', 'was', 'after', 'over', 'into', 'its', 'a', 'an',
  'nieuw', 'nieuwe', 'live', 'video', 'kijk', 'zo', 'wat', 'hoe', 'waarom', 'wie', 'says', 'said', 'zegt',
]);

/** Betekenisvolle woorden uit een kop: zonder accenten en stopwoorden, minstens 4 tekens of een getal. */
export function kernwoorden(kop: string): Set<string> {
  return new Set(zonderAccenten(kop).toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !STOP.has(w) && (w.length >= 4 || /\d{2,}/.test(w))));
}

const kaleUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');

type Kenmerk = { tijd: number; woorden: Set<string>; url: string };
const kenmerk = (x: Rangbaar): Kenmerk => ({ tijd: new Date(x.gepubliceerd).getTime(), woorden: kernwoorden(x.titel), url: kaleUrl(x.url) });

function gelijk(a: Kenmerk, b: Kenmerk): boolean {
  if (a.url === b.url) return true;
  if (Math.abs(a.tijd - b.tijd) > 36 * 3_600_000) return false;
  let gedeeld = 0;
  for (const w of a.woorden) if (b.woorden.has(w)) gedeeld++;
  return gedeeld >= 3 && gedeeld / Math.min(a.woorden.size, b.woorden.size) >= 0.6;
}

/**
 * Gaat het om hetzelfde nieuws? Alleen bij sterk bewijs: zelfde adres, of binnen 36 uur minstens 3
 * gedeelde kernwoorden die samen 60% van de kortste kop vormen. Bij twijfel twee kaarten.
 */
export function zelfdeNieuws(a: Rangbaar, b: Rangbaar): boolean {
  return gelijk(kenmerk(a), kenmerk(b));
}

export type Bundel<T> = { hoofd: T; ook: T[] };

/**
 * Bundelt in de gegeven volgorde: het eerste bericht wordt de kaart, latere gelijke berichten van een andere
 * redactie gaan eronder. Feeds van dezelfde redactie (NOS, NOS Sport) tellen als één bron.
 * Kenmerken worden één keer per bericht berekend; 700 berichten kosten zo enkele milliseconden.
 */
export function bundel<T extends Rangbaar>(items: T[]): Bundel<T>[] {
  const uit: (Bundel<T> & { k: Kenmerk; redacties: Set<string> })[] = [];
  const urls=new Map<string,number[]>(),woorden=new Map<string,number[]>(),gebeurtenissen=new Map<string,number>();
  const voeg=(index:Map<string,number[]>,sleutel:string,n:number)=>{const lijst=index.get(sleutel);if(lijst)lijst.push(n);else index.set(sleutel,[n]);};
  for (const i of items) {
    const k = kenmerk(i);
    const r = redactie(i);
    const kandidaten=new Set(urls.get(k.url)??[]);
    for(const w of k.woorden)for(const n of woorden.get(w)??[])kandidaten.add(n);
    const nr=i.gebeurtenis ? gebeurtenissen.get(i.gebeurtenis) : [...kandidaten].sort((a,b)=>a-b).find(n=>!uit[n].hoofd.gebeurtenis&&!uit[n].redacties.has(r)&&gelijk(uit[n].k,k));
    if (nr!==undefined) { const b=uit[nr]; b.ook.push(i); b.redacties.add(r); }
    else {const n=uit.length;uit.push({ hoofd:i,ook:[],k,redacties:new Set([r]) });if(i.gebeurtenis)gebeurtenissen.set(i.gebeurtenis,n);else {voeg(urls,k.url,n);for(const w of k.woorden)voeg(woorden,w,n);}}
  }
  return uit.map(({ hoofd, ook }) => ({ hoofd, ook }));
}

/**
 * Spreiding: kiest steeds het bericht met de hoogste score, waarbij elke eerdere keuze uit dezelfde
 * bron of hetzelfde verhaal de score met de factor verlaagt. Zo domineert geen enkele bron.
 */
export function* spreidIter<T>(lijst: T[], scoreVan: (t: T) => number, sleutels: (t: T) => string[], factor = 0.6): Generator<T> {
  const rest = lijst.map((t) => ({ t, s: scoreVan(t), k: sleutels(t) }));
  const gekozen = new Map<string, number>();
  while (rest.length) {
    let beste = 0;
    let besteScore = -Infinity;
    rest.forEach((x, n) => {
      const straf = x.k.reduce((p, k) => p * factor ** (gekozen.get(k) ?? 0), 1);
      if (x.s * straf > besteScore) { besteScore = x.s * straf; beste = n; }
    });
    const [x] = rest.splice(beste, 1);
    for (const k of x.k) gekozen.set(k, (gekozen.get(k) ?? 0) + 1);
    yield x.t;
  }
}

export function spreid<T>(lijst:T[],scoreVan:(t:T)=>number,sleutels:(t:T)=>string[],factor=0.6):T[]{return [...spreidIter(lijst,scoreVan,sleutels,factor)];}
