import { describe, expect, it } from 'vitest';
import { icsVoor, mapsLink } from './agenda-links';

describe('agenda-links', () => {
  it('Maps: naam en adres, anders coördinaten', () => {
    expect(mapsLink({ locatie: 'Melkweg', adres: 'Lijnbaansgracht 234A, Amsterdam' })).toBe('https://www.google.com/maps/search/?api=1&query=Melkweg%2C%20Lijnbaansgracht%20234A%2C%20Amsterdam');
    expect(mapsLink({ lat: 52.36, lon: 4.88 })).toContain('query=52.36%2C4.88');
    expect(mapsLink({})).toBeNull();
  });
  it('ics: tijden in UTC, standaard twee uur, hele dag bij alleen een datum', () => {
    const a = icsVoor({ id: 'nz-4', titel: 'Elmiene, live', start: '2026-11-29T18:00:00.000Z', locatie: 'Melkweg, Amsterdam' });
    expect(a).toContain('DTSTART:20261129T180000Z');
    expect(a).toContain('DTEND:20261129T200000Z');
    expect(a).toContain('SUMMARY:Elmiene\\, live');
    expect(icsVoor({ id: 'x', titel: 'Markt', start: '2026-12-05' })).toContain('DTSTART;VALUE=DATE:20261205');
  });
});
