import type { Samengevoegd } from './inhoud';
import type { Verhaal } from './inhoud-types';

/** Een aanpassing op een verhaal uit de voorbeeldset, of een eigen verhaal (tabel nz_verhaal_aanpassingen). Velden null = origineel. */
export type Aanpassing = {
  verhaal: string; verwijderd: boolean; titel: string | null; laatste_ontwikkeling: string | null;
  onderwerpen: string[] | null; reikwijdte: Verhaal['reikwijdte'] | null; koppel: string[][] | null; gewijzigd_at: Date | string;
  eigen?: boolean; // door een beheerder zelf gemaakt, dus zonder origineel in de voorbeeldset
};

/**
 * Past aanpassingen toe op de voorbeeldset: bewerkte velden vervangen het origineel, een verwijderd verhaal
 * verdwijnt met zijn voorbeeldberichten (nieuwe berichten krijgen het label dan ook niet meer). Puur.
 */
export function pasAanpassingenToe(basis: Samengevoegd, rijen: Aanpassing[]): Samengevoegd {
  if (!rijen.length) return basis;
  const verhalen = new Map(basis.verhalen);
  const weg = new Set<string>();
  for (const a of rijen) {
    if (a.eigen) {
      if (!a.verwijderd && a.titel) verhalen.set(a.verhaal, { id: a.verhaal, titel: a.titel, onderwerpen: a.onderwerpen ?? [], reikwijdte: a.reikwijdte ?? 'nederland', koppel: a.koppel ?? [], laatsteOntwikkeling: a.laatste_ontwikkeling ?? '' });
      continue;
    }
    const v = verhalen.get(a.verhaal);
    if (!v) continue;
    if (a.verwijderd) { verhalen.delete(a.verhaal); weg.add(a.verhaal); continue; }
    verhalen.set(a.verhaal, {
      ...v,
      titel: a.titel ?? v.titel,
      laatsteOntwikkeling: a.laatste_ontwikkeling ?? v.laatsteOntwikkeling,
      onderwerpen: a.onderwerpen ?? v.onderwerpen,
      reikwijdte: a.reikwijdte ?? v.reikwijdte,
      koppel: a.koppel ?? v.koppel,
    });
  }
  const items = basis.items
    .filter((i) => !(i.herkomst === 'voorbeeldset' && i.verhaal && weg.has(i.verhaal)))
    .map((i) => {
      const v = i.herkomst === 'voorbeeldset' && i.verhaal ? verhalen.get(i.verhaal) : undefined;
      return v ? { ...i, onderwerpen: v.onderwerpen, reikwijdte: v.reikwijdte } : i;
    });
  return { ...basis, verhalen, items };
}

/** Trefwoordgroepen uit tekst: één groep per regel, termen met komma's. Alle termen van een regel moeten voorkomen. */
export function leesTrefwoorden(tekst: string): string[][] {
  return String(tekst ?? '').split('\n')
    .map((r) => r.split(',').map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => t.length >= 2).slice(0, 5).map((t) => t.slice(0, 60)))
    .filter((g) => g.length > 0)
    .slice(0, 30);
}

export const schrijfTrefwoorden = (koppel: string[][] | undefined) => (koppel ?? []).map((g) => g.join(', ')).join('\n');
