// Samenstelling van de indices in het marktbeeld (welke aandelen erin zitten), met Yahoo-tickers.
// Bron: Wikipedia (tabel met fondsen) en voor de VS de Nasdaq-API (marktwaarde, om de grootste te kiezen).
// Handmatig draaien, de uitkomst staat in data/indices.json met peildatum:  node scripts/indices-samenstelling.mjs
// Wikipedia begrenst het aantal verzoeken; het script wacht daarom tussen de pagina's en probeert opnieuw.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const UA = 'NewsZoom/0.5 (https://newszoom.craftstudio.work; hobbyproject)';
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

const INDICES = [
  { reeks: 'aex', pagina: 'AEX_index', achtervoegsel: '.AS', max: 40 },
  { reeks: 'dax', pagina: 'DAX', achtervoegsel: '.DE', max: 40 },
  { reeks: 'cac', pagina: 'CAC_40', achtervoegsel: '.PA', max: 40 },
  { reeks: 'sx5e', pagina: 'EURO_STOXX_50', achtervoegsel: '', max: 50 },
  { reeks: 'ftse', pagina: 'FTSE_100_Index', achtervoegsel: '.L', max: 100 },
  { reeks: 'spx', pagina: 'List_of_S&P_500_companies', achtervoegsel: '', max: 50, grootste: true },
];

async function wikitekst(pagina) {
  for (let poging = 0; poging < 5; poging++) {
    const r = await fetch(`https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pagina)}&prop=wikitext&format=json&formatversion=2&redirects=1`, { headers: { 'user-agent': UA } });
    const t = await r.text();
    if (r.ok && t.startsWith('{')) return JSON.parse(t).parse?.wikitext ?? '';
    await wacht(20000 * (poging + 1));
  }
  throw new Error(`Wikipedia ${pagina}: geen antwoord`);
}

const schoon = (s) => s.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{(?:Flagicon|flagicon|flag)\|[^}]*\}\}/g, '').replace(/\{\{[A-Z]{3}\}\}/g, '').trim();
const naamUit = (cel) => {
  const m = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(cel);
  return (m ? (m[2] ?? m[1]) : cel.replace(/'''?/g, '')).trim();
};
const tickerUit = (cel) => {
  const t = /\{\{[^|}]+\|([^|}]+)/.exec(cel)?.[1] ?? cel.replace(/[[\]']/g, '');
  return t.trim().replace(/\s+/g, '');
};

/** Fondsen uit de eerste tabel met een kolom Ticker/Symbol/EPIC en een kolom met de naam. */
export function fondsenUitWikitekst(tekst) {
  for (const m of tekst.matchAll(/\{\|[\s\S]*?\n\|\}/g)) {
    const tabel = m[0];
    const rijen = tabel.split(/\n\|-[^\n]*/).map((r) => r.trim());
    const kop = rijen.find((r) => r.startsWith('!') || r.includes('\n!'));
    if (!kop) continue;
    const koppen = kop.split('\n').filter((r) => r.startsWith('!')).join('!!').replace(/^!/, '').split(/!!|\|\|/).map((k) => schoon(k.replace(/^[!|]+/, '')).replace(/\[\[[^|\]]*\|([^\]]+)\]\]/g, '$1').replace(/[[\]]/g, '').replace(/<br\s*\/?>/g, ' ').toLowerCase());
    const ti = koppen.findIndex((k) => /ticker|symbol|epic/.test(k));
    const ni = koppen.findIndex((k) => /^(company|name|security|constituent)/.test(k.replace(/^.*\|/, '').trim()));
    if (ti < 0 || ni < 0) continue;
    const uit = [];
    for (const r of rijen) {
      if (r.startsWith('{|') || r.startsWith('!') || !r.includes('|')) continue;
      const cellen = r.replace(/^\|/, '').split(/\n\||\|\|/).map((c) => c.trim()).filter((c, i) => i > 0 || c !== '');
      if (cellen.length <= Math.max(ti, ni)) continue;
      const ticker = tickerUit(schoon(cellen[ti]));
      const naam = naamUit(schoon(cellen[ni]));
      if (ticker && naam && /^[A-Z0-9.\-]{1,12}$/i.test(ticker)) uit.push({ ticker, naam });
    }
    if (uit.length >= 10) return uit;
  }
  return [];
}

const BEURS = /\.(AS|DE|PA|MI|MC|BR|HE|L|SW|LS|IR|VI|F|CO|ST|OL)$/;
/** Ticker zoals Yahoo hem kent: beursachtervoegsel erbij (tenzij al aanwezig), aandelenklasse met streepje (BRK.B → BRK-B). */
export const yahooTicker = (t, achtervoegsel) => (BEURS.test(t) ? t : `${t.replace(/\.$/, '').replace(/\.([A-D])$/, '-$1')}${achtervoegsel}`);

let screener = null;
async function screenerVS() {
  if (!screener) {
    const r = await fetch('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=6000&download=true', { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
    screener = ((await r.json())?.data?.rows ?? []).map((x) => ({ ticker: String(x.symbol).replace('/', '-'), naam: String(x.name), industrie: String(x.industry ?? ''), waarde: Number(String(x.marketCap ?? '').replace(/,/g, '')) || 0 }));
  }
  return screener;
}
async function marktwaardenVS() {
  return new Map((await screenerVS()).map((x) => [x.ticker, x.waarde]));
}
const kaleNaam = (n) => n.replace(/ (Common Stock|Ordinary Shares|American Depositary Shares|Class [A-C] .*|Inc\.?|Corporation|N\.V\.).*$/i, '').trim();

async function nasdaq100() {
  const r = await fetch('https://api.nasdaq.com/api/quote/list-type/nasdaq100', { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  const rows = (await r.json())?.data?.data?.rows ?? [];
  return rows.map((x) => ({ ticker: x.symbol, naam: String(x.companyName).replace(/ (Common Stock|Class [A-C] Common Stock|Ordinary Shares|American Depositary Shares).*$/i, ''), waarde: Number(String(x.marketCap).replace(/,/g, '')) || 0 }))
    .sort((a, b) => b.waarde - a.waarde);
}

async function main() {
  const bestand = path.join(ROOT, 'data', 'indices.json');
  const vorig = JSON.parse(await readFile(bestand, 'utf8').catch(() => '{"indices":{}}'));
  const indices = { ...vorig.indices };
  const waarden = await marktwaardenVS().catch(() => new Map());
  for (const ix of INDICES) {
    try {
      let lijst = fondsenUitWikitekst(await wikitekst(ix.pagina)).map((f) => ({ naam: f.naam, ticker: yahooTicker(f.ticker, ix.achtervoegsel) }));
      if (ix.grootste) lijst = lijst.sort((a, b) => (waarden.get(b.ticker) ?? 0) - (waarden.get(a.ticker) ?? 0));
      lijst = [...new Map(lijst.map((f) => [f.ticker, f])).values()].slice(0, ix.max);
      if (lijst.length >= 10) indices[ix.reeks] = { bron: `Wikipedia: ${ix.pagina.replace(/_/g, ' ')}`, grootste: !!ix.grootste, fondsen: lijst };
      console.log(ix.reeks, lijst.length);
    } catch (e) { console.log(ix.reeks, 'MISLUKT', e.message); }
    await wacht(15000);
  }
  try {
    const n = await nasdaq100();
    if (n.length) indices.comp = { bron: 'Nasdaq: Nasdaq-100 (de grootste fondsen van de Composite)', grootste: true, fondsen: n.slice(0, 50).map(({ ticker, naam }) => ({ ticker, naam })) };
    console.log('comp', indices.comp?.fondsen.length);
  } catch (e) { console.log('comp MISLUKT', e.message); }
  try {
    // PHLX Semiconductor (SOX): geen openbare lijst; benadering met de grootste halfgeleiderbedrijven aan de Amerikaanse beurzen.
    const semi = (await screenerVS()).filter((x) => x.industrie === 'Semiconductors' && x.waarde > 0).sort((a, b) => b.waarde - a.waarde).slice(0, 30);
    if (semi.length >= 10) indices.sox = { bron: 'Nasdaq-screener: de 30 grootste halfgeleiderbedrijven aan de Amerikaanse beurzen (benadering; de officiële samenstelling is niet openbaar)', grootste: true, fondsen: semi.map((x) => ({ ticker: x.ticker, naam: kaleNaam(x.naam) })) };
    console.log('sox', indices.sox?.fondsen.length);
  } catch (e) { console.log('sox MISLUKT', e.message); }
  await writeFile(bestand, `${JSON.stringify({ toelichting: 'Samenstelling van de indices in het marktbeeld, met Yahoo-tickers. Gemaakt met scripts/indices-samenstelling.mjs; kan afwijken van de actuele samenstelling.', peildatum: new Date().toISOString().slice(0, 10), indices }, null, 1)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
