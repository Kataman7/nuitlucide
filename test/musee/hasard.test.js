// Le hasard du musée (www/hasard.js) : crypto du navigateur, jamais Math.random.
import { describe, expect, it } from 'vitest';
import { alea, auHasard } from '../../www/hasard.js';

describe('le hasard', () => {
  it('tire un nombre dans [0, 1[ avec getRandomValues', () => {
    expect(alea({ getRandomValues: (t) => { t[0] = 0; return t; } })).toBe(0);
    expect(alea({ getRandomValues: (t) => { t[0] = 2 ** 32 - 1; return t; } })).toBeLessThan(1);
    const x = alea();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
  });

  it('prend un élément au hasard, et rien dans une liste vide', () => {
    expect(auHasard(['a', 'b', 'c'], 0)).toBe('a');
    expect(auHasard(['a', 'b', 'c'], 0.999)).toBe('c');
    expect(auHasard(['a'], 1)).toBe('a');
    expect(auHasard([], 0.5)).toBeNull();
    expect(auHasard(undefined)).toBeNull();
    expect(['a', 'b']).toContain(auHasard(['a', 'b']));
  });
});
