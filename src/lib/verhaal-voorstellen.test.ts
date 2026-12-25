import { describe, expect, it } from 'vitest';
import type { Samengevoegd } from './inhoud';
import { pasAanpassingenToe, type Aanpassing } from './verhalen-beheer';
import { namenIn, verhaalId, verhaalVoorstellen } from './verhaal-voorstellen';

const item = (titel: string, bron: string, dag: string, verhaal?: string) => ({ titel, bron, gepubliceerd: `2026-12-${dag}T10:00:00Z`, verhaal });

describe('voorstellen voor een nieuw verhaal', () => {
  const items = [
    item('Trump sluit ingrijpen in Cuba niet uit', 'NOS', '22'), item('Druk van Trump op Cuba loopt op', 'NU.nl', '23'), item('China waarschuwt Trump over Cuba', 'AD', '24'),
    item('Rusland en Oekraïne ruilen gevangenen', 'NOS', '22', 'oorlog-oekraine'), item('Weer aanval van Rusland op Oekraïne', 'AD', '23', 'oorlog-oekraine'), item('Leider van Rusland belt Oekraïne', 'NU.nl', '24', 'oorlog-oekraine'),
    item('Brand bij Shell in Pernis', 'NOS', '24'), item('Grote brand in Pernis bij Shell', 'AD', '24'), item('Rook door brand Shell Pernis', 'NU.nl', '24'), // één dag: een gebeurtenis, geen verhaal
  ];
  it('stelt alleen terugkerende combinaties zonder verhaal voor', () => {
    expect(verhaalVoorstellen(items).map((v) => [v.termen, v.aantal, v.bronnen, v.dagen])).toEqual([[['Cuba', 'Trump'], 3, 3, 3]]);
  });
  it('negeert koppen In Title Case en gewone beginwoorden', () => {
    expect(namenIn('How The New Data Platform Changes Everything Today')).toEqual([]);
    expect(namenIn('Druk op Cuba')).toEqual(['?Druk', 'Cuba']);
  });
  it('maakt een veilige id', () => { expect(verhaalId('Oekraïne & de VS!')).toBe('eigen-oekraine-de-vs'); });
});

describe('eigen verhalen', () => {
  const basis = { verhalen: new Map(), items: [], bronnen: new Map(), onderwerpen: new Map() } as unknown as Samengevoegd;
  const rij: Aanpassing = { verhaal: 'eigen-cuba', eigen: true, verwijderd: false, titel: 'Cuba', laatste_ontwikkeling: null, onderwerpen: ['politiek'], reikwijdte: 'wereld', koppel: [['Cuba', 'Trump']], gewijzigd_at: new Date() };
  it('komen in de lijst en verdwijnen bij verwijderen', () => {
    expect(pasAanpassingenToe(basis, [rij]).verhalen.get('eigen-cuba')).toMatchObject({ titel: 'Cuba', koppel: [['Cuba', 'Trump']], laatsteOntwikkeling: '' });
    expect(pasAanpassingenToe(basis, [{ ...rij, verwijderd: true }]).verhalen.size).toBe(0);
  });
});
