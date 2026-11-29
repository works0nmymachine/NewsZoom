// Datumcontext naast een datum: "vandaag", "morgen", "dit weekend", "volgende week", "nu bezig, nog 3 dagen".
// Altijd in Nederlandse tijd. Pure functies, getest.

const TZ = 'Europe/Amsterdam';
const dagIso = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const dagNr = (iso: string) => Math.round(new Date(`${iso}T12:00:00Z`).getTime() / 86_400_000);
/** Maandag = 0 … zondag = 6, voor een kalenderdag (YYYY-MM-DD). */
const weekdag = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;

/** Relatieve aanduiding van een kalenderdag ten opzichte van vandaag. */
export function relatieveDag(iso: string, nu = new Date()): string {
  const vandaag = dagIso(nu);
  const dag = dagIso(new Date(iso));
  const verschil = dagNr(dag) - dagNr(vandaag);
  if (verschil === 0) return 'vandaag';
  if (verschil === 1) return 'morgen';
  if (verschil === 2) return 'overmorgen';
  if (verschil === -1) return 'gisteren';
  if (verschil === -2) return 'eergisteren';
  // Weken rekenen vanaf maandag: zo is zaterdag "dit weekend" en de maandag erna "volgende week".
  const week = Math.floor((dagNr(dag) - weekdag(dag) - (dagNr(vandaag) - weekdag(vandaag))) / 7);
  if (week === 0) return weekdag(dag) >= 5 ? 'dit weekend' : 'deze week';
  if (week === 1) return weekdag(dag) >= 5 ? 'volgend weekend' : 'volgende week';
  if (week === -1) return 'vorige week';
  if (week > 1 && week <= 4) return `over ${week} weken`;
  if (week < -1 && week >= -4) return `${-week} weken geleden`;
  const maanden = Math.round(verschil / 30.4);
  if (maanden === 1) return 'volgende maand';
  if (maanden > 1) return `over ${maanden} maanden`;
  if (maanden === -1) return 'vorige maand';
  return `${-maanden} maanden geleden`;
}

/**
 * Context voor een agenda-item met begin en (optioneel) einde: loopt het nu, wanneer begint het, of is het voorbij.
 * Geeft ook aan of het "nu" is (voor de opmaak).
 */
export function agendaContext(start: string | null, eind: string | null, nu = new Date()): { tekst: string; nu: boolean } | null {
  if (!start) return null;
  const s = new Date(start).getTime();
  const e = eind ? new Date(eind).getTime() : null;
  const t = nu.getTime();
  if (s <= t && e != null && e > t) {
    const rest = dagNr(dagIso(new Date(e))) - dagNr(dagIso(nu));
    return { tekst: rest <= 0 ? 'nu, eindigt vandaag' : rest === 1 ? 'nu, tot morgen' : `nu, nog ${rest} dagen`, nu: true };
  }
  if (e != null && e <= t) return { tekst: `afgelopen ${relatieveDag(new Date(e).toISOString(), nu)}`, nu: false };
  if (s <= t && e == null) {
    const r = relatieveDag(start, nu);
    return { tekst: r === 'vandaag' ? 'vandaag' : `sinds ${r.replace(/ geleden$/, '')}`, nu: r === 'vandaag' };
  }
  return { tekst: relatieveDag(start, nu), nu: relatieveDag(start, nu) === 'vandaag' };
}
