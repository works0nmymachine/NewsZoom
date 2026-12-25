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
const RECHTSVORM = /\s*\b(N\.?V\.?|S\.?A\.?|S\.?p\.?A\.?|SE|AG|plc|Inc\.?|Corp(?:oration)?\.?|Holdings?|Group|Groep|Company|Co\.?|Ltd\.?|Limited|& Co\.? KGaA|KGaA|Platforms?|Class [A-C])(?=$|[\s,.)])\.?/giu;
/** Naam zoals hij in koppen staat: "ASML Holding N.V." → "ASML", "Apple Inc." → "Apple". */
export function kernNaam(naam) {
  const kort = String(naam ?? '').replace(RECHTSVORM, '').replace(/[,.\s]+$/u, '').replace(/\s+/gu, ' ').trim();
  return kort.length >= 2 ? kort : String(naam ?? '').trim();
}
/** Ticker zonder beursachtervoegsel ("ASML.AS" → "ASML", "BRK-B" → "BRK"); alleen bruikbaar in hoofdletters. */
export const kaleTicker = (ticker) => String(ticker ?? '').toUpperCase().replace(/\.[A-Z]{1,3}$/u, '').replace(/-[A-D]$/u, '');
export function termenVoor({ naam, id = '', ticker = '', soort = '', synoniemen = [] }) {
  const index = soort === 'index' ? INDEX_TERMEN[String(id || ticker).toLowerCase()] ?? [] : [];
  const basis = [kernNaam(naam), naam, ...index, ...synoniemen].map((s) => String(s || '').trim()).filter((s) => s.length >= 3);
  return [...new Set(basis)].slice(0, 10);
}
/** Noemt de tekst het bedrijf, fonds of de index zelf? Een ticker telt alleen in hoofdletters: CAT is Caterpillar, "cat" niet. */
export function noemtDirect(tekst, scope) {
  const grens = (term, vlag) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term)}(?=$|[^\\p{L}\\p{N}])`, vlag).test(tekst);
  if (termenVoor(scope).some((t) => grens(t, 'iu'))) return true;
  const t = scope.soort === 'index' ? '' : kaleTicker(scope.ticker);
  return t.length >= 3 && grens(t, 'u');
}
const GROEPEN=[
 {ids:['btc','bitcoin','eth','ethereum','sol','solana','coin','coinbase'],sector:/\b(cryptocurrency|crypto\w*|bitcoin|stablecoins?|blockchain)\b/iu,geo:/\b(crypto regulation|cryptoregelgeving|crypto ban|crypto sanctions)\b/iu},
 {ids:['databricks','snow','snowflake','msft','microsoft','googl','goog','alphabet','amzn','amazon','oracle','orcl'],sector:/\b(cloud computing|cloudplatform\w*|datacenters?|data centers?|data platforms?|ai infrastructure|cloud infrastructure|cloudmarkt)\b/iu,geo:null},
 {ids:['aapl','apple','samsung','sony'],sector:/\b(smartphones?|consumer electronics|consumentenelektronica|smartphoneverkopen)\b/iu,geo:null},
 {ids:['tsla','tesla','byd','volkswagen','vow','vow3','bmw','stellantis','stla'],sector:/\b(electric vehicles?|elektrische auto\w*|automotive|autoverkopen|accuproductie|ev sales)\b/iu,geo:/\b(auto tariffs?|autotarieven|importheffingen op auto)\b/iu},
 {ids:['novo','novob','nvo','novo nordisk','lly','eli lilly','pfe','pfizer','roche','novartis','nvs'],sector:/\b(farmaceut\w*|pharmaceutical\w*|drug approvals?|medicijnprijzen|klinische proeven|clinical trials?)\b/iu,geo:null},
 {ids:['unilever','ulvr','una','nesn','nestle','nestlé','pg','procter & gamble','ahold','ad','ahold delhaize'],sector:/\b(consumer staples|consumentenbestedingen|supermarkt\w*|voedselprijzen|food prices)\b/iu,geo:null},
 {ids:['rhm','rheinmetall','lmt','lockheed martin','ba','boeing','airbus','air','bae'],sector:/\b(defensie-uitgaven|defence spending|defense spending|defensie-industrie|aerospace)\b/iu,geo:/\b(defensiecontract\w*|defence procurement|defense procurement)\b/iu},
 {ids:['vwce','vwrL'.toLowerCase(),'iwda','swda','eunl','msci world','all world','spyi','acwi'],sector:/\b(global equities|wereldwijde aandelen|world stocks|global markets)\b/iu,geo:null},
 {ids:['asml','asml.as','nvda','nvidia','amd','tsm','tsmc','sox','semiconductors'],sector:/\b(chips?|chipindustrie|semiconductors?|halfgeleider\w*|chipmachines?|lithograf\w*|wafer\w*)\b/iu,geo:/\b(exportbeperkingen|export controls?|chip sanctions?|chipsancties|chip export|chipverbod)\b/iu},
 {ids:['shell','shel','shel.as','xom','exxon','bp','brent','oil'],sector:/\b(olieprijs|oil prices?|brent|crude oil|opec|gasprijzen|lng)\b/iu,geo:/\b(oil sanctions?|oliesancties|oil embargo|olie-embargo)\b/iu},
 {ids:['ing','inga.as','abn','abn.am','jpm','jpmorgan','banking'],sector:/\b(banken|banking|bankensector|kredietverlening|loan losses)\b/iu,geo:null},
];
const MACRO=/\b(rente|rentebesluit|interest rates?|inflatie|inflation|central bank|centrale bank|ecb|federal reserve|monetary policy|werkloosheid|unemployment)\b/iu;
export function relatieFinance(item,scope) {
  const tekst = `${item.titel ?? ''} ${item.samenvatting ?? ''}`;
  if (scope.soort === 'algemeen') return FINANCE_PATTERN.test(tekst)?'direct':null;
  if (noemtDirect(tekst, scope)) return 'direct';
  const ids=[scope.id,scope.ticker,scope.naam,kernNaam(scope.naam)].flatMap(x=>{const s=String(x??'').toLowerCase().trim();return [s,s.replace(/\.(as|de|l|pa|mi|sw|co|to|hk)$/,'')];});
  const groep=GROEPEN.find(g=>g.ids.some(id=>ids.includes(id)));
  if(groep?.geo?.test(tekst))return 'geopolitiek';
  if(groep?.sector.test(tekst))return 'sector';
  if((scope.soort==='index'||scope.soort==='fonds'||groep)&&MACRO.test(tekst))return 'economisch';
  return null;
}
export function pastFinanceArtikel(item,scope){return relatieFinance(item,scope)!==null;}
export function kiesFinanceArtikelen(items, scope, maximaal = 12) {
  const gewicht={direct:3,sector:2,geopolitiek:2,economisch:1};
  const gerangschikt=items.map(x=>({x,relatie:relatieFinance(x,scope)})).filter(r=>r.relatie)
    .sort((a,b)=>(gewicht[b.relatie]??0)-(gewicht[a.relatie]??0)||+new Date(b.x.gepubliceerd)-+new Date(a.x.gepubliceerd));
  const resultaat=[],groepen=new Map();
  for(const {x} of gerangschikt){
    const sleutel=x.gebeurtenis?String(x.gebeurtenis):'a:'+x.id;
    if((groepen.get(sleutel)??0)>=2)continue;
    groepen.set(sleutel,(groepen.get(sleutel)??0)+1);resultaat.push(x);
    if(resultaat.length>=maximaal)break;
  }
  return resultaat;
}
export function scopeSleutel(soort, id) {
  if (!['algemeen', 'index', 'instrument', 'fonds'].includes(soort)) throw Error('Onbekende finance-scope');
  const sleutel = soort === 'algemeen' ? 'algemeen' : String(id ?? '').toLowerCase();
  if (!/^[a-z0-9.^=-]{1,60}$/.test(sleutel)) throw Error('Ongeldige finance-scope');
  return `${soort}:${sleutel}`;
}
