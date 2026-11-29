import { describe, expect, it } from 'vitest';
import { agendaContext, relatieveDag } from './datumcontext';

// Zondag 29 november 2026, 10:00 in Amsterdam.
const NU = new Date('2026-11-29T09:00:00Z');

describe('datumcontext', () => {
  it('dagen rond vandaag', () => {
    expect(relatieveDag('2026-11-29T19:00:00Z', NU)).toBe('vandaag');
    expect(relatieveDag('2026-11-30T19:00:00Z', NU)).toBe('morgen');
    expect(relatieveDag('2026-12-01T19:00:00Z', NU)).toBe('overmorgen');
    expect(relatieveDag('2026-11-28T19:00:00Z', NU)).toBe('gisteren');
    expect(relatieveDag('2026-11-29T23:30:00Z', NU)).toBe('morgen'); // 00:30 Nederlandse tijd
  });
  it('weken en maanden', () => {
    expect(relatieveDag('2026-12-03T19:00:00Z', NU)).toBe('volgende week'); // do, de week na deze zondag
    expect(relatieveDag('2026-12-05T19:00:00Z', NU)).toBe('volgend weekend');
    expect(relatieveDag('2026-12-10T19:00:00Z', NU)).toBe('over 2 weken');
    expect(relatieveDag('2027-02-15T19:00:00Z', NU)).toBe('over 3 maanden');
    expect(relatieveDag('2026-11-20T19:00:00Z', NU)).toBe('vorige week');
  });
  it('op een maandag: zaterdag is dit weekend', () => {
    const wo = new Date('2026-11-23T09:00:00Z'); // maandag
    expect(relatieveDag('2026-11-28T19:00:00Z', wo)).toBe('dit weekend');
    expect(relatieveDag('2026-11-27T19:00:00Z', wo)).toBe('deze week');
  });
  it('agenda-items: nu bezig, komend, afgelopen', () => {
    expect(agendaContext('2026-11-26T00:00:00Z', '2027-01-17T22:00:00Z', NU)).toMatchObject({ tekst: expect.stringMatching(/^nu, nog \d+ dagen$/), nu: true });
    expect(agendaContext('2026-11-28T08:00:00Z', '2026-11-30T20:00:00Z', NU)).toEqual({ tekst: 'nu, tot morgen', nu: true });
    expect(agendaContext('2026-11-30T18:00:00Z', null, NU)).toEqual({ tekst: 'morgen', nu: false });
    expect(agendaContext('2026-11-27T18:00:00Z', '2026-11-28T02:00:00Z', NU)).toEqual({ tekst: 'afgelopen gisteren', nu: false });
    expect(agendaContext(null, null, NU)).toBeNull();
    expect(agendaContext('2026-11-05T00:00:00Z', null, NU)).toEqual({ tekst: 'sinds 3 weken', nu: false });
  });
});
