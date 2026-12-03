// @vitest-environment happy-dom
// La caisse des jetons (www/jetons.js) : départ, gains, dépenses, album, garantie.
import { afterEach, describe, expect, it } from 'vitest';
import { CLE, creerCaisse, ecouterReveils, JETONS_DEPART } from '../../www/jetons.js';

afterEach(() => localStorage.clear());

describe('la caisse', () => {
  it('offre trois jetons au départ et les garde entre deux pages', () => {
    const c = creerCaisse();
    expect(c.jetons).toBe(JETONS_DEPART);
    c.ajouter(2);
    expect(creerCaisse().jetons).toBe(JETONS_DEPART + 2);
  });

  it('ne dépense pas un jeton qu’on n’a pas', () => {
    const c = creerCaisse();
    for (let i = 0; i < JETONS_DEPART; i += 1) expect(c.depenser()).toBe(true);
    expect(c.depenser()).toBe(false);
    expect(c.jetons).toBe(0);
  });

  it('donne un jeton par souvenir réveillé, une seule fois par œuvre', () => {
    const c = creerCaisse();
    expect(c.reveil('a')).toBe(true);
    expect(c.reveil('a')).toBe(false);
    expect(c.reveil(undefined)).toBe(false);
    expect(c.jetons).toBe(JETONS_DEPART + 1);
    expect(c.reveilles).toEqual(['a']);
  });

  it('range les tirages dans l’album et compte les tirages sans légendaire', () => {
    const c = creerCaisse();
    expect(c.collecter('x')).toBe(true);
    expect(c.collecter('x')).toBe(false);
    expect(c.sansLegendaire).toBe(2);
    c.collecter('y', true);
    expect(c.sansLegendaire).toBe(0);
    expect(c.album).toEqual(['x', 'y']);
  });

  it('repart de zéro si le stockage est illisible', () => {
    localStorage.setItem(CLE, '{pas du json');
    expect(creerCaisse().jetons).toBe(JETONS_DEPART);
    localStorage.setItem(CLE, JSON.stringify({ jetons: 'beaucoup', album: 'non' }));
    expect(creerCaisse().album).toEqual([]);
  });

  it('tient en mémoire quand le stockage est bloqué', () => {
    const bloque = { getItem: () => null, setItem: () => { throw new Error('bloqué'); } };
    const c = creerCaisse(bloque);
    c.ajouter(1);
    expect(c.jetons).toBe(JETONS_DEPART + 1);
  });
});

describe('les réveils rapportent des jetons', () => {
  it('écoute souvenir-reveille et prévient quand un jeton tombe', () => {
    const cible = new EventTarget();
    const c = creerCaisse();
    const gains = [];
    const arreter = ecouterReveils(cible, c, (n) => gains.push(n));
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));
    expect(gains).toEqual([JETONS_DEPART + 1]);
    arreter();
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'b' } }));
    expect(c.jetons).toBe(JETONS_DEPART + 1);
  });

  it('fonctionne avec ses valeurs par défaut', () => {
    const arreter = ecouterReveils();
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'z' } }));
    expect(creerCaisse().jetons).toBe(JETONS_DEPART + 1);
    arreter();
  });
});
