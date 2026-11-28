import { describe, expect, it } from 'vitest';
import { bevestiging, onafhankelijk, vereisteBronnen } from './bevestiging';

const b = (bron: string, extra: object = {}) => ({ bron, belang: 3, herkomst: 'feed', ...extra });

describe('bevestiging', () => {
  it('vertrouwen bepaalt de eis, niet de zichtbaarheid', () => {
    expect([-2, -1, 0, 1, 2].map(vereisteBronnen)).toEqual([3, 3, 2, 1, 1]);
  });
  it('overgenomen berichten en dezelfde redactie tellen niet als onafhankelijk', () => {
    expect(onafhankelijk([b('nos'), b('nu', { syndicatie: true }), b('nos-sport', { uitgever: 'nos' }), b('nos', { uitgever: 'nos' })])).toBe(1);
  });
  it('markeert belangrijk nieuws met te weinig onafhankelijke bronnen', () => {
    const v = (x: string) => (x === 'telegraaf' ? -1 : 0);
    expect(bevestiging(b('nos'), [], v).bevestigd).toBe(false);
    expect(bevestiging(b('nos'), [b('nu')], v).bevestigd).toBe(true);
    expect(bevestiging(b('telegraaf'), [b('nu')], v).bevestigd).toBe(false);
    expect(bevestiging(b('nos', { belang: 1 }), [], v).bevestigd).toBe(true);
    expect(bevestiging(b('nos', { herkomst: 'voorbeeldset' }), [], v).bevestigd).toBe(true);
  });
});
