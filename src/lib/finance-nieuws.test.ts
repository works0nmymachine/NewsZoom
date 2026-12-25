import { describe, expect, it } from 'vitest';
import { kernNaam, kiesFinanceArtikelen, pastFinanceArtikel, relatieFinance, scopeSleutel } from './finance-nieuws.mjs';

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
  it('labelt indirect nieuws zonder causaliteit te suggereren',()=>{
    const scope={soort:'instrument',naam:'ASML',ticker:'ASML.AS'};
    expect(relatieFinance(item(1,'Nieuwe exportbeperkingen voor chips'),scope)).toBe('geopolitiek');
    expect(relatieFinance(item(2,'Chipindustrie groeit'),scope)).toBe('sector');
    expect(relatieFinance(item(3,'ECB bespreekt opnieuw rente'),scope)).toBe('economisch');
    expect(relatieFinance(item(4,'Nieuwe expositie opent'),scope)).toBeNull();
  });
  it('herkent crypto, cloud en automotive relaties',()=>{
    expect(relatieFinance(item(1,'Nieuwe cloud infrastructure voor AI'),{soort:'instrument',naam:'Databricks'})).toBe('sector');
    expect(relatieFinance(item(2,'Nieuwe stablecoins op de markt'),{soort:'instrument',naam:'Bitcoin'})).toBe('sector');
    expect(relatieFinance(item(3,'Electric vehicles sales rise'),{soort:'instrument',naam:'Tesla'})).toBe('sector');
  });
  it('herkent een bedrijf ook zonder rechtsvorm, en een ticker alleen in hoofdletters', () => {
    expect(kernNaam('ASML Holding N.V.')).toBe('ASML');
    expect(kernNaam('Apple Inc.')).toBe('Apple');
    expect(kernNaam('ING Groep')).toBe('ING');
    const asml = { soort: 'fonds', naam: 'ASML Holding', ticker: 'ASML.AS' };
    expect(relatieFinance(item(1, 'Kabinet wil alles doen voor ASML'), asml)).toBe('direct');
    const cat = { soort: 'fonds', naam: 'Caterpillar Inc.', ticker: 'CAT' };
    expect(relatieFinance(item(2, 'CAT verlaagt verwachting'), cat)).toBe('direct');
    expect(relatieFinance(item(3, 'Missing cat found after a year'), cat)).toBeNull();
  });
  it('valideert scope-identificaties', () => {
    expect(scopeSleutel('index', 'AEX')).toBe('index:aex');
    expect(() => scopeSleutel('index', 'aex;drop')).toThrow();
  });
});
