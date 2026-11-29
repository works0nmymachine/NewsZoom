// Finance-scope selectie zonder AI: deterministisch, geen externe API-aanroepen.
// Geen automatisch AI-werk voor een index/aandeel tenzij expliciet als interesse opgeslagen.
export const FINANCE_PATTERN = /(^|[^\p{L}\p{N}])(beurs\w*|aandel\w*|stocks?|shares?|stock market|wall street|nasdaq|s&p\s*500|dow jones|aex|dax|ftse|euro stoxx|rente|interest rates?|inflatie|inflation|central bank|centrale bank|ecb|fed|obligati\w*|bonds?|financ\w*|earnings|kwartaalcijfers|crypt\w*|bitcoin|etf|index|indices|markten)($|[^\p{L}\p{N}])/iu;
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const INDEX_TERMEN = {
  spx: ['S&P 500', 'S&P500', 'S&P 500 index', 'S&P'],
  comp: ['Nasdaq Composite', 'Nasdaq-index', 'Nasdaq'],
  sox: ['PHLX Semiconductor', 'SOX index', 'semiconductor index', 'halfgeleiderindex'],
  aex: ['AEX', 'Amsterdam Exchange Index', 'Amsterdamse beursindex'],
  dax: ['DAX', 'DAX 40', 'Duitse beursindex'],
  cac: ['CAC 40', 'CAC40', 'Franse beursindex'],
  sx5e: ['Euro Stoxx 50', 'EURO STOXX 50', 'Eurostoxx 50'],
  ftse: ['FTSE 100', 'FTSE100', 'Footsie'],
};
export function termenVoor({ naam, ticker = '', id = '', soort = '', synoniemen = [] }) {
  const index = soort === 'index' ? INDEX_TERMEN[String(id || ticker).toLowerCase()] ?? [] : [];
  const basis = [naam, ticker, ...index, ...synoniemen].map((s) => String(s || '').trim()).filter((s) => s.length >= 3);
  return [...new Set(basis)].slice(0, 10);
}
export function pastFinanceArtikel(item, scope) {
  const tekst = `${item.titel ?? ''} ${item.samenvatting ?? ''}`;
  if (scope.soort === 'algemeen') return FINANCE_PATTERN.test(tekst);
  const woorden = termenVoor(scope);
  if (!woorden.length) return false;
  return woorden.some((term) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term)}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(tekst));
}
export function kiesFinanceArtikelen(items, scope, maximaal = 12) {
  return items.filter((x) => pastFinanceArtikel(x, scope))
    .sort((a, b) => new Date(b.gepubliceerd).getTime() - new Date(a.gepubliceerd).getTime())
    .slice(0, maximaal);
}
export function scopeSleutel(soort, id) {
  if (!['algemeen', 'index', 'instrument', 'fonds'].includes(soort)) throw Error('Onbekende finance-scope');
  const sleutel = soort === 'algemeen' ? 'algemeen' : String(id ?? '').toLowerCase();
  if (!/^[a-z0-9.^=-]{1,60}$/.test(sleutel)) throw Error('Ongeldige finance-scope');
  return `${soort}:${sleutel}`;
}
