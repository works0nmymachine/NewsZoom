import { describe, expect, it } from 'vitest';
import { kiesSnelkoppelingen } from './snelkoppelingen';

const g = (actie: string, score: number, vastgepind = false) => ({ actie, score, vastgepind });

describe('adaptieve snelkoppelingen', () => {
  it('pas na de drempel, hooguit twee', () => {
    expect(kiesSnelkoppelingen([g('leuk', 3)], [])).toEqual([]);
    expect(kiesSnelkoppelingen([g('leuk', 9), g('samenvatten', 7), g('achtergrond', 6)], [])).toEqual(['leuk', 'samenvatten']);
  });
  it('stabiele posities en hysterese', () => {
    expect(kiesSnelkoppelingen([g('leuk', 6), g('samenvatten', 6), g('achtergrond', 8)], ['samenvatten', 'leuk'])).toEqual(['samenvatten', 'leuk']);
    expect(kiesSnelkoppelingen([g('leuk', 6), g('samenvatten', 6), g('achtergrond', 10)], ['samenvatten', 'leuk'])).toEqual(['achtergrond', 'leuk']);
  });
  it('verdwijnt bij weinig gebruik; vastgepind gaat voor', () => {
    expect(kiesSnelkoppelingen([g('leuk', 1)], ['leuk'])).toEqual([]);
    expect(kiesSnelkoppelingen([g('volgen', 0, true), g('leuk', 9), g('samenvatten', 8)], ['leuk', 'samenvatten'])).toEqual(['leuk', 'volgen']);
    expect(kiesSnelkoppelingen([g('onbekend', 99)], [])).toEqual([]);
  });
});
