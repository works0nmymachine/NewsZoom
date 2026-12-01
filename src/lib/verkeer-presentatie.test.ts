import { describe, expect, it } from 'vitest';
import type { VerkeerItem } from './agenda-db';
import { groepeerVerkeerOpType, rangschikVerkeer } from './verkeer-presentatie';

const melding = (id: number, extra: Partial<VerkeerItem> = {}): VerkeerItem => ({
  id, bron: 'ndw', bron_naam: 'NDW', type: 'afsluiting', titel: 'Melding', beschrijving: '', wegen: [],
  start: '2026-12-01T10:00:00Z', eind: null, status: 'actief', ernst: 'middel', lat: 52.3676, lon: 4.9041,
  plaats: 'Amsterdam', beheerder: null, url: null, bijgewerkt: '2026-12-01T10:00:00Z', bronnen: 1,
  geannuleerd: false, opgeheven_at: null, adres: null, ...extra,
});

describe('verkeerspresentatie', () => {
  it('zet meldingen binnen Amsterdam 25 km boven gevolgde wegen erbuiten', () => {
    const buiten = melding(1, { lat: 52.9, lon: 4.9, wegen: ['A10'], ernst: 'hoog' });
    const binnen = melding(2, { wegen: ['N200'], ernst: 'laag' });
    expect(rangschikVerkeer([buiten, binnen], { naam: 'Amsterdam', lat: 52.3676, lon: 4.9041, straal: 25 }, ['A10']).map((v) => v.id)).toEqual([2, 1]);
  });

  it('groepeert per verstoringstype en behoudt de volgorde binnen de groep', () => {
    const groepen = groepeerVerkeerOpType([melding(1, { type: 'obstakel' }), melding(2), melding(3, { type: 'obstakel' })]);
    expect(groepen.map((g) => [g.type, g.items.map((v) => v.id)])).toEqual([['obstakel', [1, 3]], ['afsluiting', [2]]]);
  });
});
