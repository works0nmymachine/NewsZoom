import { describe, expect, it } from 'vitest';
import { zonIsDonker, zonTijden } from './zon.mjs';

describe('thema op basis van zon voor ingesteld gebied', () => {
  const lat = 52.3676, lon = 4.9041;
  it('is in Amsterdam in winter overdag licht en vroeg in de avond donker', () => {
    expect(zonIsDonker(new Date('2026-12-01T11:00:00Z'), lat, lon)).toBe(false);
    expect(zonIsDonker(new Date('2026-12-01T18:00:00Z'), lat, lon)).toBe(true);
  });
  it('is in de zomer na 20 uur lokale tijd nog licht', () => {
    expect(zonIsDonker(new Date('2026-06-21T18:00:00Z'), lat, lon)).toBe(false);
    expect(zonIsDonker(new Date('2026-06-21T22:00:00Z'), lat, lon)).toBe(true);
  });
  it('levert echte opkomst en ondergang zonder externe API op', () => {
    const t = zonTijden(new Date('2026-11-29T12:00:00Z'), lat, lon);
    expect(t).not.toBeNull();
    expect(t!.opkomst < t!.ondergang).toBe(true);
  });
  it('valt terug op systeemschema wanneer de coördinaten ongeldig zijn', () => {
    expect(zonIsDonker(new Date(), NaN, lon)).toBeNull();
  });
});
