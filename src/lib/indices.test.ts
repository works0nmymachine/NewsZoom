import { describe, expect, it } from 'vitest';
import { fondsenUitWikitekst, yahooTicker } from '../../scripts/indices-samenstelling.mjs';

const rijen = (n: number, maak: (i: number) => string) => Array.from({ length: n }, (_, i) => `|-\n${maak(i)}`).join('\n');

describe('samenstelling van indices', () => {
  it('tabel met !! in de kop en || per rij (Euro Stoxx-vorm)', () => {
    const t = `{| class="wikitable" id="constituents"\n! Ticker !! Main listing !! Name\n${rijen(12, (i) => `|T${i}.DE || {{FWB|T${i}}} || [[Bedrijf ${i}|Bedrijf ${i}]]`)}\n|}`;
    const l = fondsenUitWikitekst(t);
    expect(l).toHaveLength(12);
    expect(l[0]).toEqual({ ticker: 'T0.DE', naam: 'Bedrijf 0' });
  });
  it('kop met || (FTSE-vorm) en ticker-sjablonen (S&P-vorm)', () => {
    const ftse = `{| class="wikitable sortable" id="constituents"\n|-\n!|Company|| Ticker || ISIN\n${rijen(11, (i) => `|[[Firma ${i}]]||F${i}|| {{ISIN|sl=n|GB0${i}}}`)}\n|}`;
    expect(fondsenUitWikitekst(ftse)[3]).toEqual({ ticker: 'F3', naam: 'Firma 3' });
    const spx = `{| class="wikitable" id="constituents"\n|-\n![[Ticker symbol|Symbol]]\n! Security !! Sector\n${rijen(10, (i) => `|| {{NyseSymbol|S${i}}}\n|| [[Corp ${i}]]\n|| Tech`)}\n|}`;
    expect(fondsenUitWikitekst(spx)[9]).toEqual({ ticker: 'S9', naam: 'Corp 9' });
  });
  it('Yahoo-tickers', () => {
    expect(yahooTicker('ABN.AS', '.AS')).toBe('ABN.AS');
    expect(yahooTicker('III', '.L')).toBe('III.L');
    expect(yahooTicker('BT.A', '.L')).toBe('BT-A.L');
    expect(yahooTicker('BRK.B', '')).toBe('BRK-B');
  });
});
