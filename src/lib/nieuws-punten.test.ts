import { describe, expect, it } from 'vitest';
import { nieuwsPunten } from './nieuws-punten';

describe('nieuwspunten in de koersgrafiek', () => {
  const koersen = [{ datum: '2026-12-17', slot: 10 }, { datum: '2026-12-18', slot: 11 }, { datum: '2026-12-21', slot: 12 }];
  const kop = (id: number, gepubliceerd: string) => ({ id, titel: `kop ${id}`, gepubliceerd });
  it('zet een kop op de handelsdag, weekendnieuws op vrijdag, en laat ouder nieuws weg', () => {
    const p = nieuwsPunten(koersen, [kop(1, '2026-12-18T09:00:00Z'), kop(2, '2026-12-19T12:00:00Z'), kop(3, '2026-12-01T12:00:00Z')], [{ naam: 'Finance', href: '/finance' }]);
    expect(p.map((x) => [x.id, x.datum, x.slot])).toEqual([['n1', '2026-12-18', 11], ['n2', '2026-12-18', 11]]);
    expect(p[0].href).toMatch(/^\/bericht\/feed-1\?k=/);
  });
});
