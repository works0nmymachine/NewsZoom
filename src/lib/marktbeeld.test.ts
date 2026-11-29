import { describe, expect, it } from 'vitest';
import { weekBeeld, weekVan } from './marktbeeld';

const k = (paren: [string, number][]) => paren.map(([datum, slot]) => ({ datum, slot }));

describe('marktbeeld', () => {
  it('week van maandag t/m vrijdag', () => {
    expect(weekVan('2026-11-27')).toEqual({ van: '2026-11-23', tot: '2026-11-27' });
    expect(weekVan('2026-11-23')).toEqual({ van: '2026-11-23', tot: '2026-11-27' });
  });
  it('rendement ten opzichte van het slot van de vorige week; afgesloten week', () => {
    const r = weekBeeld({
      comp: k([['2026-11-19', 100], ['2026-11-20', 110], ['2026-11-23', 105], ['2026-11-27', 99]]),
      sox: k([['2026-11-20', 200], ['2026-11-27', 166]]),
      spx: k([['2026-11-27', 600]]), // geen slot van vóór de week: geen cijfer
      aex: k([['2026-11-20', 900], ['2026-11-27', 918]]),
    }, new Date('2026-11-29T10:00:00Z'))!;
    expect(r).toMatchObject({ van: '2026-11-23', tot: '2026-11-27', lopend: false });
    expect(r.cijfers.map((c) => [c.reeks, Math.round(c.rendement * 10) / 10])).toEqual([['comp', -10], ['sox', -17], ['aex', 2]]);
    expect(r.cijfers.find((c) => c.reeks === 'aex')?.regio).toBe('Europa');
    expect(r.cijfers[1].sector).toBe(true);
  });
  it('lopende week tot de laatste handelsdag', () => {
    const r = weekBeeld({ comp: k([['2026-11-27', 100], ['2026-12-01', 102]]) }, new Date('2026-12-01T22:00:00Z'))!;
    expect(r).toMatchObject({ van: '2026-11-30', tot: '2026-12-04', laatste: '2026-12-01', lopend: true });
    expect(r.cijfers[0].rendement).toBeCloseTo(2);
  });
  it('zonder gegevens: niets', () => {
    expect(weekBeeld({})).toBeNull();
  });
});

import { korteNaam } from '../../scripts/koersen-ophalen.mjs';
describe('korte naam van een instrument', () => {
  it('zonder rechtsvorm en aandelensoort', () => {
    expect(korteNaam('ASML Holding N.V. New York Registry Shares')).toBe('ASML');
    expect(korteNaam('Apple Inc. Common Stock')).toBe('Apple');
    expect(korteNaam('Ethereum')).toBe('Ethereum');
    expect(korteNaam('Vanguard S&P 500 ETF')).toBe('Vanguard S&P 500 ETF');
  });
});
