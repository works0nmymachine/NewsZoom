import { describe, expect, it } from 'vitest';
import { rolVoor } from './sessie';

describe('beheerdersrol', () => {
  it('volgt NZ_BEHEERDERS, hoofdletterongevoelig', () => {
    const env = { NODE_ENV: 'production', NZ_BEHEERDERS: 'Eigenaar@Voorbeeld.nl, ander@x.nl' };
    expect(rolVoor('eigenaar@voorbeeld.nl', env)).toBe('beheerder');
    expect(rolVoor('lid@voorbeeld.nl', env)).toBe('lid');
    expect(rolVoor(null, env)).toBe('lid');
  });
  it('zonder lijst in productie: niemand; lokaal: alleen de testgebruiker', () => {
    expect(rolVoor('eigenaar@voorbeeld.nl', { NODE_ENV: 'production' })).toBe('lid');
    expect(rolVoor('test@lokaal', { NODE_ENV: 'production' })).toBe('lid');
    expect(rolVoor('test@lokaal', { NODE_ENV: 'development' })).toBe('beheerder');
  });
});
