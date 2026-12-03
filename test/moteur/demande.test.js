// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

let precharger;
let MODULES;
beforeAll(async () => {
  globalThis.__sansDemarrage = true;
  ({ precharger, MODULES } = await import('../../www/musee/moteur/entree.js'));
});

describe('préchargement des modules au clic', () => {
  it('demande tous les modules du jeu en parallèle, une seule fois chacun', () => {
    document.head.innerHTML = '';
    expect(precharger(document)).toBe(MODULES.length);
    expect(document.head.querySelectorAll('link[rel="modulepreload"]')).toHaveLength(MODULES.length);
    expect(precharger(document)).toBe(0);
    expect(MODULES).toContain('/musee/moteur/jeu.js');
    expect(MODULES).toContain('/vendor/three/three.module.js');
    expect(precharger({})).toBe(0);
  });
});
