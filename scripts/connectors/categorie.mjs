// Categorieën voor agenda-items met trefwoorden (geen model). Een hint van de bron (bijvoorbeeld het profiel
// "Concert" bij Melkweg) gaat voor. Bij twijfel: overig.

export const EVENEMENT_CATEGORIEEN = ['festival', 'markt', 'wijkfeest', 'traditie', 'livemuziek', 'theater', 'open-dag', 'expositie', 'kinderen', 'sport', 'overig'];
export const FILM_CATEGORIEEN = ['release', 'voorstelling', 'filmfestival', 'speciale-vertoning'];

const REGELS = [
  ['kinderen', /\b(kinder\w*|kids|familievoorstelling|voor het hele gezin|peuter|jeugd\w*|sinterklaas\w*)\b/i],
  ['festival', /\b(festival|fest\b|parade)\b/i],
  ['markt', /\b(markt|kerstmarkt|vlooienmarkt|rommelmarkt|braderie|fair|bazaar|market|\w*beurs)\b/i],
  ['wijkfeest', /\b(wijkfeest|buurtfeest|straatfeest|buurtbarbecue|block ?party)\b/i],
  ['traditie', /\b(intocht|koningsdag|herdenking|carnaval|lichtjesavond|kerstnacht|oud en nieuw|sint maarten|dodenherdenking|bevrijdingsdag)\b/i],
  ['sport', /\b(marathon|loop\b|run\b|wedstrijd|toernooi|voetbal|hockey|schaats\w*|wielren\w*|triatlon|sport\w*)\b/i],
  ['theater', /\b(theater|toneel|cabaret|musical|dans(voorstelling)?|opera|ballet|comedy|stand-?up|voorstelling)\b/i],
  ['open-dag', /\b(open dag|open huis|rondleiding|open atelier)\b/i],
  ['expositie', /\b(expositie|tentoonstelling|exhibition|museum|galerie|kunst)\b/i],
  ['livemuziek', /\b(concert|live|band|optreden|dj'?s?|club\w*|techno|house|drum ?(&|and|n) ?bass|jungle|rave|hip-?hop|r&b|soul|funk|folk|metal|punk|jazz|pop|rock|singer|tour|muziek|orkest|koor)\b/i],
];

export function evenementCategorie(tekst, hint) {
  if (hint && EVENEMENT_CATEGORIEEN.includes(hint)) return hint;
  const t = String(tekst ?? '');
  for (const [cat, re] of REGELS) if (re.test(t)) return cat;
  return 'overig';
}

/** Tags als korte teksten: bronnen leveren losse woorden of objecten met een naam. */
export function tagsVan(ruw) {
  const lijst = Array.isArray(ruw) ? ruw : typeof ruw === 'string' ? ruw.split(',') : [];
  return [...new Set(lijst.map((t) => String(typeof t === 'object' && t ? t.name ?? t.title ?? t.naam ?? '' : t ?? '').trim()).filter((t) => t && t.length <= 40))].slice(0, 12);
}

export function filmCategorie(tekst) {
  const t = String(tekst ?? '');
  if (/\b(filmfestival|film festival|IFFR|IDFA|festival)\b/i.test(t)) return 'filmfestival';
  if (/\b(sneak|premi[eè]re|voorpremi[eè]re|live orgelspel|met inleiding|Q&A|special|marathon|klassieker)\b/i.test(t)) return 'speciale-vertoning';
  return 'release';
}

export function familievriendelijk(tekst) {
  // "Een familie in Taipei" is een verhaal over een familie, geen film voor het gezin.
  return /\b(kinder(voorstelling|film|theater|workshop|activiteit|concert|feest|editie|middag|dag)\w*|voor (de )?kinderen|(met|en) (de )?kinderen|kids|familie(voorstelling|film|dag|concert|programma|activiteit|show)\w*|(hele|met de|voor de) familie|familievriendelijk|family[- ]friendly|for (kids|children|the whole family)|(hele|voor het|met het) gezin|jong en oud|alle leeftijden|all ages|peuters?|kleuters?|jeugd(voorstelling|theater|film)\w*|\d{1,2}\+? ?(t\/m|-) ?\d{1,2} jaar)\b/i.test(String(tekst ?? '')) || null;
}

/**
 * Binnen of buiten? Alleen als de tekst of de soort het duidelijk maakt; anders null (onbekend), zodat het filter
 * niets beweert. true = binnen, false = buiten.
 */
export function binnenBuiten({ titel = '', beschrijving = '', locatie = '', categorie = '' }) {
  const t = `${titel} ${beschrijving} ${locatie}`;
  if (/\b(openlucht\w*|open air|outdoor|buitenpodium|in het park|vondelpark|westerpark|strand|straatfeest|braderie|optocht|intocht|wandeling|walking tour|stadswandeling|fietstocht|vlooienmarkt|kerstmarkt)\b/i.test(t)) return false;
  if (/\b(indoor|overdekt|melkweg|paradiso|rai amsterdam|concertgebouw|ziggo dome|afas live|carré|muziekgebouw|bimhuis|podium moza[iï]ek|zaal|theater|museum|galerie|studio|hal|kerk|club|poppodium|bibliotheek|bioscoop)\b/i.test(t) || categorie === 'expositie' || categorie === 'theater') return true;
  return null;
}
