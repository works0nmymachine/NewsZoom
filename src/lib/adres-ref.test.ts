import { describe, expect, it } from 'vitest';
import { adresUit, wegenUitRef } from '../../scripts/nieuws/adres.mjs';

describe('OpenStreetMap: adres en wegnummer', () => {
  it('haalt wegnummers uit ref', () => {
    expect(wegenUitRef({ namedetails: { ref: 'A27' } })).toEqual(['A27']);
    expect(wegenUitRef({ namedetails: { ref: 'N200;N201' } })).toEqual(['N200', 'N201']);
    expect(wegenUitRef({ namedetails: { ref: 'A 9' } })).toEqual(['A9']);
    expect(wegenUitRef({ namedetails: { ref: 's 106' } })).toEqual(['S106']);
    expect(wegenUitRef({ namedetails: {} })).toEqual([]);
  });
  it('straat en plaats', () => {
    expect(adresUit({ address: { road: 'Delhuijzenweg', city: 'Arnhem' } })).toBe('Delhuijzenweg, Arnhem');
  });
});
