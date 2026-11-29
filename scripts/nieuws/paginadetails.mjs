// Extra informatie van een evenementpagina: beschrijving, prijs, adres, afbeelding. Uit gangbare metadata
// (og:description, description) en schema.org Event (JSON-LD), plus een prijs in ingebedde paginagegevens.
// Alleen tekst; geen scripts uitvoeren.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…' };
const schoon = (s) => String(s ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
  .replace(/\\u003c[\s\S]*?\\u003e/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const meta = (html, naam) => {
  const r = new RegExp(`<meta[^>]+(?:property|name)=["']${naam}["'][^>]*>`, 'i').exec(html)?.[0];
  return r ? /content=["']([^"']*)["']/i.exec(r)?.[1] ?? null : null;
};

function jsonLdEvent(html) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const d = JSON.parse(m[1]);
      for (const x of [d, ...(Array.isArray(d) ? d : []), ...(d['@graph'] ?? [])]) {
        if (x && /Event$/.test(String(x['@type'] ?? ''))) return x;
      }
    } catch { /* ongeldige JSON-LD */ }
  }
  return null;
}

/** @param {string} html */
export function detailsUitHtml(html) {
  const ev = jsonLdEvent(html);
  const offer = Array.isArray(ev?.offers) ? ev.offers[0] : ev?.offers;
  const adres = ev?.location?.address;
  const adresTekst = typeof adres === 'string' ? adres : adres ? [adres.streetAddress, adres.postalCode, adres.addressLocality].filter(Boolean).join(', ') : null;
  const prijsLd = offer?.price != null ? `${offer.priceCurrency === 'EUR' || !offer.priceCurrency ? '€ ' : `${offer.priceCurrency} `}${String(offer.price).replace('.', ',')}` : null;
  const prijsData = /"price"\s*:\s*"(€\s?[\d.,]+)"/.exec(html)?.[1] ?? null;
  const beschrijving = schoon(ev?.description) || schoon(meta(html, 'og:description')) || schoon(meta(html, 'description')) || null;
  return {
    beschrijving: beschrijving ? beschrijving.slice(0, 1200) : null,
    prijs: prijsLd ?? prijsData,
    adres: adresTekst || null,
    afbeelding: meta(html, 'og:image'),
    deuren: ev?.doorTime ?? null,
  };
}

/** @param {string} url @param {(u: string, o?: any) => Promise<any>} ophalen */
export async function haalPaginaDetails(url, ophalen) {
  try {
    const r = await ophalen(url, { timeoutMs: 8000, maxBytes: 3_000_000, headers: { accept: 'text/html' } });
    if (r.status !== 200 || r.headers?.['x-amzn-waf-action'] || r.headers?.['cf-mitigated']) return null;
    return detailsUitHtml(String(r.body));
  } catch {
    return null;
  }
}
