import { describe, expect, it } from 'vitest';
import { kiesFinanceArtikelen, pastFinanceArtikel, scopeSleutel } from './finance-nieuws.mjs';

const item = (id: number, titel: string, minuten = 0) => ({
  id, titel, samenvatting: '', gepubliceerd: new Date(Date.UTC(2026, 10, 29, 12, 0) - minuten * 60_000),
});

describe('Finance nieuws zonder AI', () => {
  it('herkent algemene financiële actualiteit zonder persoonlijke voorkeur', () => {
    expect(pastFinanceArtikel(item(1, 'ECB bespreekt opnieuw de rente'), { soort: 'algemeen' })).toBe(true);
    expect(pastFinanceArtikel(item(2, 'Nieuwe expositie opent in Utrecht'), { soort: 'algemeen' })).toBe(false);
  });
  it('matcht een aandeel op naam of ticker maar niet op een deel van een ander woord', () => {
    const scope = { soort: 'fonds', naam: 'ASML', ticker: 'ASML' };
    expect(pastFinanceArtikel(item(1, 'ASML presenteert resultaten'), scope)).toBe(true);
    expect(pastFinanceArtikel(item(2, 'Niet gerelateerd aan ASML-concurrenten'), scope)).toBe(true);
    expect(pastFinanceArtikel(item(3, 'Het KASML-project is afgerond'), scope)).toBe(false);
  });
  it('selecteert nieuws van nieuwste naar oudste', () => {
    const r = kiesFinanceArtikelen([item(1, 'AEX stijgt', 60), item(2, 'AEX daalt', 2)], { soort: 'index', naam: 'AEX' });
    expect(r.map((x) => x.id)).toEqual([2, 1]);
  });
  it('valideert scope-identificaties', () => {
    expect(scopeSleutel('index', 'AEX')).toBe('index:aex');
    expect(() => scopeSleutel('index', 'aex;drop')).toThrow();
  });
});
