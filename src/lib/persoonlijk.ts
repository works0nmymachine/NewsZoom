// Personalisatie zonder filterbubbel. Pure functies, getest.
// - Expliciete signalen (leuk, niet interessant) wegen veel zwaarder dan impliciete (openen, zoeken).
// - "Niet interessant" stapelt per scope en vervalt langzaam: na herhaling vrijwel verwaarloosbaar, maar herstelbaar.
// - Een afwijzing van één verhaal zegt niets over het onderwerp in het algemeen (scope blijft gescheiden).
// - Algemeen belang blijft altijd meetellen; groot nieuws en breaking blijven zichtbaar, behalve bij expliciet verbergen.

export type Scope = 'artikel' | 'verhaal' | 'onderwerp' | 'uitgever' | 'term';
export type Signaal = { soort: 'volgen' | 'leuk' | 'niet_interessant' | 'verbergen' | 'open' | 'zoek'; scope: Scope; doel: string; at: string };
export type Voorkeur = { scope: 'onderwerp' | 'uitgever' | 'term'; doel: string; gewicht: number; uitleg?: string; bron?: string };
export type Relevantie = { score: number; redenen: string[] };

export type Profiel = {
  signalen: Signaal[];
  voorkeuren: Voorkeur[];
  relevantie: Map<string, Relevantie>; // item-id → AI-relevantie
  verhaallijnen: Map<string, { id: string; titel: string }[]>; // item-id → gevolgde verhaallijnen
};

export type PersoonlijkItem = { id: string; verhaal?: string; onderwerpen: string[]; bron: string; titel: string; samenvatting?: string; belang: number; breaking?: string };

export const HALFWAARDE_DAGEN = 30;
export const IMPLICIET_MAX = 0.4;
const dagen = (iso: string, nu: Date) => Math.max(0, (nu.getTime() - new Date(iso).getTime()) / 86_400_000);
const verval = (iso: string, nu: Date) => 0.5 ** (dagen(iso, nu) / HALFWAARDE_DAGEN);
const normaal = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Scopes waar een item onder valt. Een verhaallijn telt als verhaal. */
export function scopesVan(i: PersoonlijkItem, profiel?: Pick<Profiel, 'verhaallijnen'>): { scope: Scope; doel: string }[] {
  return [
    { scope: 'artikel', doel: i.id },
    ...(i.verhaal ? [{ scope: 'verhaal' as const, doel: i.verhaal }] : []),
    ...(profiel?.verhaallijnen.get(i.id) ?? []).map((l) => ({ scope: 'verhaal' as const, doel: `lijn-${l.id}` })),
    ...i.onderwerpen.map((o) => ({ scope: 'onderwerp' as const, doel: o })),
    { scope: 'uitgever', doel: i.bron },
  ];
}

/**
 * Factor voor "Niet interessant" in één scope: 0,5 per (vervallend) signaal. 1× → 0,5; 2× → 0,25; 4× → 0,06.
 * Na 30 dagen telt een signaal half; zo herstelt de relevantie langzaam.
 */
export function nietInteressantFactor(signalen: Signaal[], scope: Scope, doel: string, nu: Date): { factor: number; aantal: number } {
  const relevant = signalen.filter((s) => s.soort === 'niet_interessant' && s.scope === scope && s.doel === doel);
  const gewogen = relevant.reduce((som, s) => som + verval(s.at, nu), 0);
  return { factor: 0.5 ** gewogen, aantal: relevant.length };
}

export type Factor = { label: string; effect: number; soort: 'belang' | 'expliciet' | 'impliciet' | 'geleerd' | 'ai' | 'ontdekking' | 'niet_interessant' };
export type Persoonlijk = { extra: number; factor: number; verborgen: boolean; factoren: Factor[]; positief: boolean };

const NAAM: Record<Scope, string> = { artikel: 'dit bericht', verhaal: 'dit verhaal', onderwerp: 'onderwerp', uitgever: 'bron', term: 'zoekterm' };

/**
 * Persoonlijke bijdrage aan de score van één item: extra gewicht (optellen bij het belang) en een factor
 * (vermenigvuldigen). Elke bijdrage is een echte, zichtbare factor voor "Waarom zie ik dit?".
 */
export function indexSignalen(signalen:Signaal[]){
  const perDoel=new Map<string,Signaal[]>(),zoek:Signaal[]=[];
  for(const s of signalen){const sleutel=s.scope+'\u0000'+s.doel;const groep=perDoel.get(sleutel);if(groep)groep.push(s);else perDoel.set(sleutel,[s]);if(s.soort==='zoek'&&s.scope==='term')zoek.push(s);}
  return {perDoel,zoek};
}
export function persoonlijk(i: PersoonlijkItem, profiel: Profiel | undefined, nu: Date, naam: (scope: Scope, doel: string) => string = (_s, d) => d,index?:ReturnType<typeof indexSignalen>): Persoonlijk {
  const factoren: Factor[] = [];
  if (!profiel) return { extra: 0, factor: 1, verborgen: false, factoren, positief: false };
  const scopes = scopesVan(i, profiel);
  const signalenVoor=(scope:Scope,doel:string)=>index ? (index.perDoel.get(scope+'\u0000'+doel)??[]) : profiel.signalen;
  let extra = 0;
  let factor = 1;
  let verborgen = false;
  const tekst = normaal(`${i.titel} ${i.samenvatting ?? ''}`);

  for (const { scope, doel } of scopes) {
    if (signalenVoor(scope,doel).some((s) => s.soort === 'verbergen' && s.scope === scope && s.doel === doel)) verborgen = true;
    const ni = nietInteressantFactor(signalenVoor(scope,doel), scope, doel, nu);
    if (ni.aantal) {
      factor *= ni.factor;
      factoren.push({ label: `${ni.aantal}× Niet interessant voor ${NAAM[scope]} ${scope === 'artikel' || scope === 'verhaal' ? '' : naam(scope, doel)}`.trim(), effect: ni.factor, soort: 'niet_interessant' });
    }
    const leuk = signalenVoor(scope,doel).filter((s) => s.soort === 'leuk' && s.scope === scope && s.doel === doel).reduce((x, s) => x + verval(s.at, nu), 0);
    if (leuk > 0) {
      const e = Math.min(1.5, 0.5 * leuk);
      extra += e;
      factoren.push({ label: `Je vond eerder ${NAAM[scope]} ${scope === 'onderwerp' || scope === 'uitgever' ? naam(scope, doel) : ''} interessant`.replace(/\s+/g, ' ').trim(), effect: e, soort: 'expliciet' });
    }
  }

  // Impliciet: openen en zoeken. Klein en begrensd, zodat lezen alleen nooit de doorslag geeft.
  let impliciet = 0;
  for (const { scope, doel } of scopes.filter((s) => s.scope === 'onderwerp' || s.scope === 'uitgever')) {
    const n = signalenVoor(scope,doel).filter((s) => s.soort === 'open' && s.scope === scope && s.doel === doel).reduce((x, s) => x + verval(s.at, nu), 0);
    impliciet += 0.03 * n;
  }
  for (const s of (index?.zoek??profiel.signalen.filter((x) => x.soort === 'zoek' && x.scope === 'term'))) {
    if (normaal(s.doel).length >= 3 && tekst.includes(normaal(s.doel))) impliciet += 0.05 * verval(s.at, nu);
  }
  impliciet = Math.min(IMPLICIET_MAX, impliciet);
  if (impliciet >= 0.05) {
    extra += impliciet;
    factoren.push({ label: 'Je opent of zoekt vaker naar dit soort berichten', effect: impliciet, soort: 'impliciet' });
  }

  // Geleerde voorkeuren (inspecteerbaar en aanpasbaar in Mijn filters).
  let geleerd = 0;
  for (const v of profiel.voorkeuren) {
    const raak = v.scope === 'term' ? normaal(v.doel).length >= 3 && tekst.includes(normaal(v.doel))
      : v.scope === 'onderwerp' ? i.onderwerpen.includes(v.doel) : i.bron === v.doel;
    if (!raak || !v.gewicht) continue;
    geleerd += v.gewicht * 0.8;
    factoren.push({ label: `Geleerde voorkeur: ${v.scope === 'onderwerp' || v.scope === 'uitgever' ? naam(v.scope, v.doel) : v.doel}`, effect: v.gewicht * 0.8, soort: 'geleerd' });
  }
  extra += Math.max(-0.8, Math.min(0.8, geleerd));

  // AI-relevantie: begrensd tot ±0,6, met de redenen die het model gaf.
  const r = profiel.relevantie.get(i.id);
  if (r) {
    const e = Math.max(-0.6, Math.min(0.6, (r.score - 0.5) * 1.2));
    if (Math.abs(e) >= 0.05) {
      extra += e;
      factoren.push({ label: `AI-relevantie ${r.score.toFixed(2)}${r.redenen.length ? `: ${r.redenen.join('; ')}` : ''}`, effect: e, soort: 'ai' });
    }
  }
  for (const l of profiel.verhaallijnen.get(i.id) ?? []) factoren.push({ label: `Hoort bij je gevolgde verhaal “${l.titel}”`, effect: 1, soort: 'expliciet' });
  if (profiel.verhaallijnen.get(i.id)?.length) extra += 1;

  return { extra, factor, verborgen, factoren, positief: extra > 0.2 };
}

/**
 * Selectiviteit groeit met het aantal expliciete signalen: in het begin is bijna alles geschikt, later vallen
 * berichten met een duidelijk negatief persoonlijk beeld weg. Groot nieuws en breaking blijven altijd geschikt.
 */
export function selectiviteit(signalen: Signaal[]): number {
  const expliciet = signalen.filter((s) => s.soort !== 'open' && s.soort !== 'zoek').length;
  return Math.min(0.5, expliciet / 200);
}

export function geschikt(i: Pick<PersoonlijkItem, 'belang' | 'breaking'>, p: Persoonlijk, s: number): boolean {
  if (p.verborgen) return false;
  if (i.breaking || i.belang >= 3) return true;
  return p.factor >= 0.12 + 0.2 * s && p.extra >= -(1 - s);
}

/**
 * Ontdekking: in elke lijst van minstens 4 kaarten krijgt één plek een belangrijk bericht zonder persoonlijke
 * aansluiting, zodat de lezer ook buiten zijn interesses ziet wat er speelt.
 */
export function metOntdekking<T>(gekozen: T[], kandidaten: T[], isPositief: (t: T) => boolean, belang: (t: T) => number, n: number): { lijst: T[]; ontdekking: T | null } {
  if (n < 4) return { lijst: gekozen.slice(0, n), ontdekking: null };
  const lijst = gekozen.slice(0, n);
  if (lijst.some((t) => !isPositief(t) && belang(t) >= 2)) return { lijst, ontdekking: null };
  const ontdekking = kandidaten.find((t) => !lijst.includes(t) && !isPositief(t) && belang(t) >= 2) ?? null;
  if (!ontdekking) return { lijst, ontdekking: null };
  return { lijst: [...lijst.slice(0, n - 1), ontdekking], ontdekking };
}
