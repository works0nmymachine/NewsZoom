// Leesbare toelichting bij een wegmelding. Wegbeheerders plakken alles achter elkaar (" · "): de naam van het werk,
// de gevolgen, interne kenmerken, en soms naam en e-mailadres van een contactpersoon. Hier uit elkaar gehaald.

/** Contactgegevens van personen horen niet in de app en worden ook niet opgeslagen. */
export function zonderContact(tekst) {
  return String(tekst ?? '').split(' · ').filter((d) => !/^\s*contact(informatie|persoon|gegevens)?\s*:/i.test(d)).join(' · ')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]*\w/g, '').replace(/(?<!\d)(?:\+31|0031|0)[\s-]?\d(?:[\s-]?\d){8}(?!\d)/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

const INTERN = /^(beperking|omleiding|fase|maatregel)\s*[A-Z0-9]{0,3}(\s*:\s*nvt)?$|^nvt$/i;
const GEVOLG = /\b(dicht|afgesloten|afsluiting|gestremd|versperd|minder rijstroken|verminderd aantal rijstroken|rijstro(ok|ken)|om en om|geen gevolgen|omgeleid|omleiding via|beperking voor|snelheid|parkeerverbod)\b/i;

/** @returns {{ werk: string, gevolgen: string[], uitleg: string[] }} */
export function toelichtingVan(beschrijving) {
  const delen = zonderContact(beschrijving).split(' · ').map((d) => d.trim()).filter((d) => d && !INTERN.test(d)).map((d) => d.replace(/^(beperking|omleiding)\s*[A-Z0-9]{0,3}\s*:\s*/i, (_, w) => (/^o/i.test(w) ? 'Omleiding: ' : '')));
  const uniek = delen.filter((d, n) => delen.indexOf(d) === n);
  const eerste = uniek.shift() ?? '';
  // Vergunningnummers "(634165)" en projectcodes zeggen de weggebruiker niets.
  const werk = eerste.replace(/\s*\(\d{5,}\)/g, '').replace(/\s+/g, ' ').trim();
  const gevolgen = [], uitleg = [];
  for (const d of uniek) {
    if (/^project\s*:/i.test(d)) continue;
    if (d.length <= 160 && GEVOLG.test(d)) gevolgen.push(d.replace(/\s+/g, ' ').replace(/\.$/, ''));
    else uitleg.push(...d.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean));
  }
  return { werk, gevolgen, uitleg };
}

const VULWOORD = /^(de|het|een|van|dicht|open|zuid|noord|oost|west|bouwproject|bouwverkeer|verkeer|afrit|oprit|knooppunt)$/i;
/** Richting die letterlijk in de tekst staat: 'beide', 'een' (niet welke) of een plaatsnaam. */
export function richtingUitTekst(tekst) {
  const t = String(tekst ?? '');
  if (/\b(in )?beide (rij)?richtingen\b/i.test(t)) return { soort: 'beide', naar: null };
  const m = /\b[Rr]ichting\s+(?:de\s+|het\s+)?(\p{Lu}[\p{L}'’-]+(?:\s+(?:aan|den|de|op|\p{Lu}[\p{L}'’-]+)){0,3})/u.exec(t);
  const naar = m?.[1].replace(/\s+(aan|den|de|op)$/i, '');
  if (naar && !VULWOORD.test(naar.split(' ')[0])) return { soort: 'een', naar };
  if (/\bin (een|één|1) (rij)?richting\b/i.test(t)) return { soort: 'een', naar: null };
  return null;
}
