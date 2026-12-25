import { describe, expect, it } from 'vitest';
import { delenTekst, delenUit, eigenTermen, past, termen, zoektermenMetDelen } from './interesses';

describe('interesses', () => {
  it('matcht op het begin van een woord', () => {
    const i = { naam: 'Haven', zoektermen: ['haven'], uitsluitingen: [] };
    expect(past('Open Havendag in Den Helder', i)).toBe(true);
    expect(past('De voorhaven is dicht', i)).toBe(false);
  });

  it('gebruikt de naam als er geen zoektermen zijn', () => {
    expect(past('Databricks haalt geld op', { naam: 'Databricks', zoektermen: [], uitsluitingen: [] })).toBe(true);
  });

  it('uitsluitingen gaan voor', () => {
    const i = { naam: 'AI-modellen', zoektermen: ['model', 'GPT', 'Claude'], uitsluitingen: ['beurs'] };
    expect(past('Nieuw Claude-model scoort beter bij programmeren', i)).toBe(true);
    expect(past('Model van beurswaarde AI-bedrijven', i)).toBe(false);
  });

  it('termen splitst en ontdubbelt', () => {
    expect(termen('Nvidia, nvidia,\nJensen Huang, x')).toEqual(['Nvidia', 'Jensen Huang']);
  });
});

describe('interesse in de planner (scripts/nieuws/interesses.mjs)', () => {
  it('zelfde regel als past()', async () => {
    const { pastInteresse, artikelTekst } = await import('../../scripts/nieuws/interesses.mjs');
    const it = { naam: 'Databricks', zoektermen: ['databricks', 'lakehouse'], uitsluitingen: ['vacature'] };
    for (const [tekst, verwacht] of [['Databricks koopt start-up', true], ['Nieuw lakehousegebied', true], ['Databricks vacature', false], ['Snowflake groeit', false]] as const) {
      expect(pastInteresse(tekst, it)).toBe(verwacht);
      expect(past(tekst, it)).toBe(verwacht);
    }
    expect(pastInteresse(artikelTekst({ titel: 'Release notes', samenvatting: '', uitgever: '', bron: 'databricks-release-notes' }), it)).toBe(true);
  });
});

describe('een markt met delen', () => {
  const delen = delenUit('Datawarehouses: snowflake, bigquery\nDatabricks\n\ndatabricks\nx');
  it('leest delen per regel, zonder dubbele', () => {
    expect(delen).toEqual([{ naam: 'Datawarehouses', termen: ['snowflake', 'bigquery'] }, { naam: 'Databricks', termen: ['Databricks'] }]);
    expect(delenUit(delenTekst(delen))).toEqual(delen);
  });
  it('een bericht over een speler hoort bij de markt; het formulier toont alleen de eigen termen', () => {
    const zoektermen = zoektermenMetDelen('Datamarkt', [], delen);
    expect(past('Snowflake neemt bedrijf over', { naam: 'Datamarkt', zoektermen, uitsluitingen: [] })).toBe(true);
    expect(eigenTermen({ naam: 'Datamarkt', zoektermen, delen })).toEqual([]);
    expect(eigenTermen({ naam: 'Datamarkt', zoektermen: zoektermenMetDelen('Datamarkt', ['data platform'], delen), delen })).toEqual(['data platform']);
    expect(zoektermenMetDelen('Haven', ['haven'], [])).toEqual(['haven']);
  });
});
