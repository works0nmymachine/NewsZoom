// Leesbare tekst van een artikelpagina, voor een samenvatting op basis van het artikel zelf. Via de
// SSRF-veilige ophaler, begrensd in tijd en grootte. Geen tekst (betaalmuur, blokkade, te kort): null.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', euml: 'ë', eacute: 'é', iuml: 'ï', ouml: 'ö', uuml: 'ü' };
const ontsleutel = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

/** Haalt de lopende tekst uit HTML: alinea's binnen <article> (of anders de hele pagina), zonder menu's en scripts. */
export function tekstUitHtml(html, max = 8000) {
  let h = String(html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|figure|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const art = /<article\b[\s\S]*?<\/article>/i.exec(h);
  if (art) h = art[0];
  const alineas = [...h.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => ontsleutel(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 40);
  const tekst = alineas.join('\n').slice(0, max);
  return tekst.length >= 300 ? tekst : null;
}

/** @param {string} url @param {(u: string, o?: any) => Promise<any>} ophalen */
export async function haalArtikelTekst(url, ophalen) {
  try {
    const r = await ophalen(url, { timeoutMs: 10000, maxBytes: 3_000_000, headers: { accept: 'text/html' } });
    if (r.status !== 200 || !/html/i.test(String(r.headers?.['content-type'] ?? 'text/html'))) return null;
    return tekstUitHtml(r.body);
  } catch {
    return null;
  }
}
