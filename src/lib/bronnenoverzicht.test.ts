import { describe, expect, it } from 'vitest';
import { bronnenoverzicht } from './bronnenoverzicht.mjs';

describe('Bronnenoverzicht zonder AI', () => {
  it('toont uitsluitend tekst die expliciet door bronnen is geleverd en schrijft die toe', () => {
    const overzicht = bronnenoverzicht([
      { naam: 'NOS', samenvatting: 'De brug blijft maandag gesloten. Reizigers worden omgeleid.' },
      { naam: 'RTL', samenvatting: 'De brug blijft maandag gesloten. Reizigers worden omgeleid.' },
      { naam: 'AD', samenvatting: 'De gemeente heeft een omleiding aangekondigd voor automobilisten.' },
    ], (a: { naam: string }) => a.naam);
    expect(overzicht).toEqual([
      { bron: 'NOS', tekst: 'De brug blijft maandag gesloten.' },
      { bron: 'AD', tekst: 'De gemeente heeft een omleiding aangekondigd voor automobilisten.' },
    ]);
  });

  it('maakt geen verzonnen tekst wanneer bronnen alleen een titel hebben', () => {
    expect(bronnenoverzicht([{ naam: 'NOS', titel: 'Bericht', samenvatting: '' }], (a: { naam: string }) => a.naam)).toEqual([]);
  });
});
