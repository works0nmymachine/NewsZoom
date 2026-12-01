import { describe, expect, it } from 'vitest';
import { kaarten, sorteerKaarten } from './selectie';
import type { Item } from './inhoud';
import type { Profiel } from './persoonlijk';

const nu = new Date('2026-11-29T12:00:00Z');
const artikel = (id: string, minuten: number, onderwerp = 'algemeen', verhaal?: string): Item => ({
  id, titel: `Bericht ${id}`, bron: `bron-${id}`, url: `https://voorbeeld.nl/${id}`,
  gepubliceerd: new Date(nu.getTime() - minuten * 60_000).toISOString(),
  samenvatting: 'Samenvatting', soort: 'journalistiek', belang: 1,
  reikwijdte: 'nederland', onderwerpen: [onderwerp], herkomst: 'feed', taal: 'nl', verhaal,

});

const profiel: Profiel = {
  signalen: Array.from({ length: 60 }, (_, i) => ({
    soort: 'niet_interessant' as const, scope: 'onderwerp' as const, doel: 'algemeen',
    at: new Date(nu.getTime() - i * 1000).toISOString(),
  })),
  voorkeuren: [{ scope: 'onderwerp', doel: 'databricks', gewicht: 1 }],
  relevantie: new Map(), verhaallijnen: new Map(),
};

describe('Vandaag: Nieuwste', () => {
  it('geeft Meer hiervan voorrang bij bijna gelijktijdige berichten, maar niet op een veel ouder artikel', () => {
    const items = [artikel('algemeen', 5), artikel('favoriet', 9, 'databricks'), artikel('favoriet-oud', 70, 'databricks')];
    const regels = [{ id: 2, doelSoort: 'onderwerp' as const, doelId: 'databricks', actie: 'meer' as const }];
    const nieuws = sorteerKaarten(kaarten(items, regels, nu, { chronologisch: true }), 'nieuwste');
    expect(nieuws.map((k) => k.item.id)).toEqual(['favoriet', 'algemeen', 'favoriet-oud']);
  });

  it('geeft de daadwerkelijke recentheid de doorslag boven een sterke voorkeur voor oud nieuws', () => {
    const items = [artikel('recent', 2), artikel('favoriet-oud', 45, 'databricks')];
    const nieuws = sorteerKaarten(kaarten(items, [{ id: 3, doelSoort: 'onderwerp', doelId: 'databricks', actie: 'meer' }], nu, { profiel, chronologisch: true }), 'nieuwste');
    expect(nieuws.map((k) => k.item.id)).toEqual(['recent', 'favoriet-oud']);
  });

  it('toont recent nieuws ook wanneer persoonlijke selectie het zou onderdrukken', () => {
    const items = [artikel('databricks-oud', 90, 'databricks'), artikel('algemeen-nieuw', 1)];
    const standaard = kaarten(items, [], nu, { profiel });
    expect(standaard.map((k) => k.item.id)).not.toContain('algemeen-nieuw');
    const nieuwste = sorteerKaarten(kaarten(items, [], nu, { profiel, chronologisch: true }), 'nieuwste');
    expect(nieuwste.map((k) => k.item.id)).toEqual(['algemeen-nieuw', 'databricks-oud']);
  });

  it('respecteert expliciet verbergen ook in Nieuwste', () => {
    const items = [artikel('verborgen', 1), artikel('zichtbaar', 5)];
    const nieuws = kaarten(items, [{ id: 1, doelSoort: 'bron', doelId: 'bron-verborgen', actie: 'verbergen' }], nu, { chronologisch: true });
    expect(nieuws.map((k) => k.item.id)).toEqual(['zichtbaar']);
  });

  it('kiest bij een verhaalbundel het nieuwste bericht als hoofdbericht, onafhankelijk van belang', () => {
    const items = [
      { ...artikel('oud', 30, 'databricks', 'zelfde-verhaal'), belang: 3 },
      artikel('nieuw', 2, 'algemeen', 'zelfde-verhaal'),
    ];
    const nieuwste = kaarten(items, [], nu, { chronologisch: true });
    expect(nieuwste).toHaveLength(1);
    expect(nieuwste[0].item.id).toBe('nieuw');
    expect(nieuwste[0].ook.map((i) => i.id)).toContain('oud');
  });
});
