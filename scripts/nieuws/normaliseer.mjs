// Normalisatie van artikelen uit alle adapters: canonieke URL, domein, kopsleutel en syndicatie. Pure functies.

const VOLG_PARAMS = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|cmpid|xtor|at_medium|at_campaign|ocid|_ga|igshid|s_cid)$/i;

/** Canonieke URL: https, kleine host zonder www., zonder trackingparameters, fragment en afsluitende slash. */
export function canoniekeUrl(ruw) {
  let u;
  try { u = new URL(String(ruw).trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.protocol = 'https:';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  u.hash = '';
  u.port = '';
  for (const k of [...u.searchParams.keys()]) if (VOLG_PARAMS.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return u.toString().replace(/\/(\?|$)/, '$1');
}

/** Registreerbaar-ish domein: host zonder www./m.; subdomeinen van bekende uitgevers blijven apart (nos.nl ≠ feeds.nos.nl niet nodig). */
export function domeinVan(ruw) {
  try {
    return new URL(String(ruw)).hostname.toLowerCase().replace(/^(www|m|amp)\./, '');
  } catch {
    return null;
  }
}

const accentloos = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');

/** Kopsleutel: kleine letters, zonder accenten, leestekens en bronvermeldingen als "(ANP)" of "- NOS". */
export function titelSleutel(titel) {
  return accentloos(String(titel ?? ''))
    .toLowerCase()
    .replace(/\((anp|ap|reuters|afp|dpa|belga)\)/g, ' ')
    .replace(/\s[-–|]\s[^-–|]{2,30}$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200);
}

const PERSBUREAU = /\b(ANP|AP|Reuters|AFP|dpa|Belga)\b/;

/**
 * Is b een overgenomen versie van a (syndicatie)? Zelfde kopsleutel binnen 48 uur bij een andere uitgever,
 * of beide noemen hetzelfde persbureau en hebben vrijwel dezelfde samenvatting. Zulke kopieën tellen niet
 * als onafhankelijke bevestiging.
 */
export function isSyndicatie(a, b) {
  if (!a || !b || a.uitgever === b.uitgever) return false;
  const verschil = Math.abs(new Date(a.gepubliceerd).getTime() - new Date(b.gepubliceerd).getTime());
  if (verschil > 48 * 3_600_000) return false;
  const ka = titelSleutel(a.titel);
  if (ka.length >= 20 && ka === titelSleutel(b.titel)) return true;
  const sa = titelSleutel(a.samenvatting ?? '');
  const sb = titelSleutel(b.samenvatting ?? '');
  return sa.length >= 60 && sa === sb && PERSBUREAU.test(`${a.samenvatting} ${b.samenvatting}`);
}
