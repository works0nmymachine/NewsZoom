import { describe, expect, it } from 'vitest';
import { koppelVerhaal } from './herkenning';
import { leesTrefwoorden, pasAanpassingenToe, schrijfTrefwoorden, type Aanpassing } from './verhalen-beheer';

const verhaal = (id: string, titel: string, koppel: string[][]) => ({ id, titel, onderwerpen: ['oorlog-en-conflict'], reikwijdte: 'wereld' as const, koppel, laatsteOntwikkeling: 'x' });
const basis = {
  bronnen: new Map(), onderwerpen: new Map(), peildatum: null,
  verhalen: new Map([['oekraine', verhaal('oekraine', 'Oorlog in Oekraïne', [['Oekraine'], ['Kyiv']])], ['gaza', verhaal('gaza', 'Israël en Gaza', [['Gaza']])]]),
  items: [
    { id: 'v1', verhaal: 'oekraine', herkomst: 'voorbeeldset', onderwerpen: ['oorlog-en-conflict'], reikwijdte: 'wereld' },
    { id: 'v2', verhaal: 'gaza', herkomst: 'voorbeeldset', onderwerpen: ['oorlog-en-conflict'], reikwijdte: 'wereld' },
  ],
} as never;
const rij = (a: Partial<Aanpassing>): Aanpassing => ({ verhaal: '', verwijderd: false, titel: null, laatste_ontwikkeling: null, onderwerpen: null, reikwijdte: null, koppel: null, gewijzigd_at: new Date(), ...a });

describe('verhalen beheren', () => {
  it('zonder aanpassingen hetzelfde object', () => {
    expect(pasAanpassingenToe(basis, [])).toBe(basis);
  });
  it('verwijderen haalt het verhaal en zijn voorbeeldberichten weg; nieuwe berichten krijgen het label niet meer', () => {
    const r = pasAanpassingenToe(basis, [rij({ verhaal: 'oekraine', verwijderd: true })]);
    expect([...r.verhalen.keys()]).toEqual(['gaza']);
    expect(r.items.map((i) => i.id)).toEqual(['v2']);
    expect(koppelVerhaal({ titel: 'Aanval op Kyiv', samenvatting: '' }, [...r.verhalen.values()])).toBeUndefined();
  });
  it('bewerken vervangt naam, onderwerpen, reikwijdte en trefwoorden', () => {
    const r = pasAanpassingenToe(basis, [rij({ verhaal: 'gaza', titel: 'Midden-Oosten', reikwijdte: 'nederland', onderwerpen: ['internationale-politiek'], koppel: [['Libanon']] })]);
    expect(r.verhalen.get('gaza')).toMatchObject({ titel: 'Midden-Oosten', reikwijdte: 'nederland', onderwerpen: ['internationale-politiek'], laatsteOntwikkeling: 'x' });
    expect(r.items.find((i) => i.id === 'v2')).toMatchObject({ reikwijdte: 'nederland', onderwerpen: ['internationale-politiek'] });
    expect(koppelVerhaal({ titel: 'Spanning in Libanon', samenvatting: '' }, [...r.verhalen.values()])).toBe('gaza');
  });
  it('trefwoorden: één regel per combinatie, heen en terug', () => {
    const t = leesTrefwoorden('Oekraïne\n Poetin ,  vredesplan \n\nx\n');
    expect(t).toEqual([['Oekraïne'], ['Poetin', 'vredesplan']]);
    expect(schrijfTrefwoorden(t)).toBe('Oekraïne\nPoetin, vredesplan');
  });
});
