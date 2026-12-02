import { describe, expect, it } from 'vitest';
import { richtingUit } from '../../scripts/connectors/datex2.mjs';
import { richtingTekst, stadInRichting, windNaam } from './verkeer-richting';

describe('rijrichting', () => {
  it('uit NDW-locatie: beide, koers uit de lijn, of onbekend', () => {
    expect(richtingUit([{ alertCAffectedDirection: 'both' }]).richting).toBe('beide');
    const zuid = richtingUit([{ alertCLinear: { alertCAffectedDirection: 'aligned' }, gmlLineString: { posList: '51.70 5.30 51.60 5.33' } }]);
    expect(zuid.richting).toBe('een');
    expect(windNaam(zuid.koers!)).toBe('zuid');
    expect(richtingUit([{ gmlLineString: { posList: '51.81 4.61 51.81 4.62' } }]).richting).toBeNull(); // straat: niets claimen
  });
  it('stad in de rijrichting op een snelweg, niet op de ring', () => {
    expect(stadInRichting(51.69, 5.30, 160, ['A2'])).toBe('Eindhoven');
    expect(stadInRichting(52.33, 4.87, 180, ['A10'])).toBeNull();
    expect(richtingTekst({ koers: 180, lat: 52.33, lon: 4.87, wegen: ['A10'] })).toBe('rijrichting zuid');
    expect(richtingTekst({ richting: 'beide', lat: null, lon: null, wegen: [] })).toBe('beide richtingen');
  });
});
