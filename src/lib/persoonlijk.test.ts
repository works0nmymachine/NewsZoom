import { describe, expect, it } from 'vitest';
import { geschikt, metOntdekking, nietInteressantFactor, persoonlijk, selectiviteit, type Profiel, type Signaal } from './persoonlijk';

const nu = new Date('2026-11-28T12:00:00Z');
const dagenGeleden = (n: number) => new Date(nu.getTime() - n * 86_400_000).toISOString();
const item = { id: 'feed-1', verhaal: 'oekraine', onderwerpen: ['oorlog-en-conflict'], bron: 'nos', titel: 'Nieuwe aanval op Kyiv', samenvatting: '', belang: 1.5 };
const profiel = (signalen: Signaal[], extra: Partial<Profiel> = {}): Profiel => ({ signalen, voorkeuren: [], relevantie: new Map(), verhaallijnen: new Map(), ...extra });
const ni = (scope: Signaal['scope'], doel: string, dagen = 0): Signaal => ({ soort: 'niet_interessant', scope, doel, at: dagenGeleden(dagen) });

describe('niet interessant', () => {
  it('stapelt per scope tot vrijwel niets', () => {
    const f = (n: number) => nietInteressantFactor(Array.from({ length: n }, () => ni('onderwerp', 'x')), 'onderwerp', 'x', nu).factor;
    expect(f(1)).toBeCloseTo(0.5);
    expect(f(2)).toBeCloseTo(0.25);
    expect(f(5)).toBeLessThan(0.05);
  });
  it('vervalt langzaam (herstel)', () => {
    expect(nietInteressantFactor([ni('onderwerp', 'x', 30)], 'onderwerp', 'x', nu).factor).toBeCloseTo(0.5 ** 0.5);
    expect(nietInteressantFactor([ni('onderwerp', 'x', 365)], 'onderwerp', 'x', nu).factor).toBeGreaterThan(0.99);
  });
  it('een afgewezen verhaal raakt het onderwerp niet', () => {
    const p = persoonlijk({ ...item, verhaal: 'gaza' }, profiel([ni('verhaal', 'oekraine'), ni('verhaal', 'oekraine')]), nu);
    expect(p.factor).toBe(1);
    const zelfde = persoonlijk(item, profiel([ni('verhaal', 'oekraine'), ni('verhaal', 'oekraine')]), nu);
    expect(zelfde.factor).toBeCloseTo(0.25);
  });
  it('legt de factor uit', () => {
    const p = persoonlijk(item, profiel([ni('onderwerp', 'oorlog-en-conflict')]), nu, (_s, d) => `naam:${d}`);
    expect(p.factoren.some((f) => f.soort === 'niet_interessant' && f.label.includes('naam:oorlog-en-conflict'))).toBe(true);
  });
});

describe('impliciete signalen', () => {
  it('openen alleen kan niet domineren', () => {
    const opens: Signaal[] = Array.from({ length: 500 }, () => ({ soort: 'open', scope: 'onderwerp', doel: 'oorlog-en-conflict', at: dagenGeleden(0) }));
    const p = persoonlijk(item, profiel(opens), nu);
    expect(p.extra).toBeLessThanOrEqual(0.4 + 1e-9);
    const leuk = persoonlijk(item, profiel([{ soort: 'leuk', scope: 'onderwerp', doel: 'oorlog-en-conflict', at: dagenGeleden(0) }]), nu);
    expect(leuk.extra).toBeGreaterThan(0.4);
  });
});

describe('AI-relevantie en geleerde voorkeuren', () => {
  it('zijn begrensd en zichtbaar', () => {
    const p = persoonlijk(item, profiel([], { relevantie: new Map([['feed-1', { score: 1, redenen: ['volgt Oekraïne'] }]]), voorkeuren: [{ scope: 'term', doel: 'Kyiv', gewicht: 1 }] }), nu);
    expect(p.extra).toBeCloseTo(0.6 + 0.8);
    expect(p.factoren.map((f) => f.soort)).toEqual(expect.arrayContaining(['ai', 'geleerd']));
  });
});

describe('geschiktheid en ontdekking', () => {
  it('begint breed en wordt selectiever', () => {
    const veel: Signaal[] = Array.from({ length: 300 }, (_, n) => ni('uitgever', `b${n}`));
    expect(selectiviteit([])).toBe(0);
    expect(selectiviteit(veel)).toBe(0.5);
    const p = { extra: -0.7, factor: 0.5, verborgen: false, factoren: [], positief: false };
    expect(geschikt({ belang: 1 }, p, 0)).toBe(true);
    expect(geschikt({ belang: 1 }, p, 0.5)).toBe(false);
  });
  it('groot nieuws en breaking blijven geschikt, behalve bij verbergen', () => {
    const p = { extra: -3, factor: 0.01, verborgen: false, factoren: [], positief: false };
    expect(geschikt({ belang: 3 }, p, 0.5)).toBe(true);
    expect(geschikt({ belang: 1, breaking: 'x' }, p, 0.5)).toBe(true);
    expect(geschikt({ belang: 3 }, { ...p, verborgen: true }, 0)).toBe(false);
  });
  it('houdt een plek vrij voor belangrijk nieuws buiten de interesses', () => {
    const k = (id: string, positief: boolean, belang: number) => ({ id, positief, belang });
    const gekozen = [k('a', true, 1), k('b', true, 1), k('c', true, 1), k('d', true, 1)];
    const r = metOntdekking(gekozen, [...gekozen, k('x', false, 3)], (t) => t.positief, (t) => t.belang, 4);
    expect(r.lijst.map((t) => t.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(r.ontdekking?.id).toBe('x');
  });
});
