import { describe, expect, it } from 'vitest';
import { perVerhaalSamen } from './selectie';

const b = (id: string, verhaal: string | undefined, uur: number, ook: string[] = []) => ({
  hoofd: { id, verhaal, gepubliceerd: new Date(Date.UTC(2026, 10, 29, uur)).toISOString() },
  ook: ook.map((o) => ({ id: o, verhaal, gepubliceerd: new Date(Date.UTC(2026, 10, 29, uur)).toISOString() })),
});

describe('één kaart per verhaal', () => {
  it('drie berichten over de Spaanse verkiezingen worden één kaart met drie bronnen; de best scorende is hoofdbericht', () => {
    const r = perVerhaalSamen([b('bbc', 'spanje', 9), b('oekraine', 'oekraine', 9), b('nos', 'spanje', 8), b('f24', 'spanje', 10, ['dw'])]);
    expect(r.map((x) => x.hoofd.id)).toEqual(['bbc', 'oekraine']);
    expect(r[0].ook.map((o) => o.id)).toEqual(['nos', 'f24', 'dw']);
  });
  it('berichten zonder verhaal blijven los; hetzelfde verhaal maar dagen later ook', () => {
    const later = { hoofd: { id: 'oud', verhaal: 'spanje', gepubliceerd: '2026-11-25T08:00:00.000Z' }, ook: [] };
    const r = perVerhaalSamen([b('a', undefined, 9), b('b', undefined, 9), b('bbc', 'spanje', 9), later]);
    expect(r.map((x) => x.hoofd.id)).toEqual(['a', 'b', 'bbc', 'oud']);
  });
});
