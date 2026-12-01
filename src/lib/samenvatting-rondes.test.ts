import { describe, expect, it } from 'vitest';
import { geplandSlot, inhaalSlot, maakBundels, planVasteRonde, voerSamenvattingsRondeUit } from '../../scripts/ai/samenvatting-rondes.mjs';

describe('Samenvattingen drie keer per dag (Europe/Amsterdam)', () => {
  it('draait om 06:00, 12:00 en 18:00 Nederlandse tijd en nooit ieder uur', () => {
    expect(geplandSlot(new Date('2026-11-29T05:00:00Z'))).toBe('2026-11-29:06');
    expect(geplandSlot(new Date('2026-11-29T11:00:00Z'))).toBe('2026-11-29:12');
    expect(geplandSlot(new Date('2026-11-29T17:00:00Z'))).toBe('2026-11-29:18');
    expect(geplandSlot(new Date('2026-11-29T09:00:00Z'))).toBeNull();
    expect(geplandSlot(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01:06');
  });

  it('haalt een gemist tijdvak in zonder oudere rondes te stapelen',()=>{
    expect(inhaalSlot(new Date('2026-11-29T09:00:00Z'))).toBe('2026-11-29:06');
    expect(inhaalSlot(new Date('2026-11-29T01:00:00Z'))).toBe('2026-11-28:18');
  });

  it('pland een tijdvak idempotent', async () => {
    let calls = 0;
    const db = { query: async (_sql: string, values: string[]) => {
      expect(values).toEqual(['2026-11-29:06']);
      return { rowCount: ++calls === 1 ? 1 : 0 };
    } };
    expect(await planVasteRonde(db, new Date('2026-11-29T05:01:00Z'))).toBe(true);
    expect(await planVasteRonde(db, new Date('2026-11-29T05:02:00Z'))).toBe(false);
  });

  it('bundelt verschillende goedgekeurde uitgevers bij hetzelfde nieuws, niet verschillende gebeurtenissen', async () => {
    const t = new Date('2026-11-29T11:00:00Z');
    const rows = [
      { id: 12, titel: 'Gemeente sluit grote brug in Rotterdam wegens werkzaamheden', url: 'https://a.nl/12', gepubliceerd: t, uitgever_id: 1 },
      { id: 13, titel: 'Gemeente sluit grote brug in Rotterdam wegens werkzaamheden', url: 'https://b.nl/13', gepubliceerd: t, uitgever_id: 2 },
      { id: 14, titel: 'Nieuwe tentoonstelling opent in Utrecht', url: 'https://c.nl/14', gepubliceerd: t, uitgever_id: 3 },
    ];
    const db = { query: async () => ({ rows }) };
    expect(await maakBundels(db)).toEqual([[12, 13]]);
  });
});
