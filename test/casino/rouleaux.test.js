import { describe, expect, it } from 'vitest';
import {
  angleA,
  angleCible,
  bandeRouleau,
  bandes,
  DEPASSEMENT,
  dureeRouleau,
  faceDe,
  faceVisible,
  FACES,
  libelleCase,
  nomCourt,
  PAS,
  valeursPour,
} from '../../www/musee/casino/rouleaux.js';

const SALLES = [
  { id: 'hall', nom: 'Hall', type: 'accueil' },
  { id: 'sante', nom: 'Santé', type: 'theme' },
  { id: 'climat', nom: 'Climat et énergie', type: 'theme' },
  { id: 'espace', nom: 'Espace', type: 'theme' },
];

describe('bandes des rouleaux', () => {
  it('répète les valeurs pour remplir les faces', () => {
    expect(bandeRouleau(['a', 'b', 'c'], 5)).toEqual(['a', 'b', 'c', 'a', 'b']);
    expect(bandeRouleau([], 2)).toEqual(['', '']);
  });
  it('époques, domaines (salles thématiques seulement) et raretés', () => {
    const [e, d, r] = bandes(SALLES);
    expect(e.slice(0, 4)).toEqual(['2026', '2031', '2036', '2041']);
    expect(d).toHaveLength(FACES);
    expect(d).not.toContain('hall');
    expect(r.filter((x) => x === 'légendaire')).toHaveLength(1);
  });
  it('les valeurs d’une œuvre tirée se trouvent sur les bandes', () => {
    const v = valeursPour({ annee: 2033, salle: 'climat', rarete: 'rare' });
    expect(v).toEqual(['2031', 'climat', 'rare']);
    bandes(SALLES).forEach((b, i) => expect(b).toContain(v[i]));
    expect(valeursPour({ annee: 1999, salle: 'x', rarete: 'commune' })[0]).toBe('1999');
  });
  it('les cases peintes : années, noms courts, étoiles et jackpot', () => {
    expect(libelleCase(0, '2036')).toEqual({ grand: '2036', petit: '→ 2040' });
    expect(libelleCase(0, '1999')).toEqual({ grand: '1999', petit: '' });
    expect(libelleCase(1, 'climat', SALLES).grand).toBe('Climat');
    expect(libelleCase(1, 'inconnue', SALLES).grand).toBe('inconnue');
    expect(libelleCase(2, 'légendaire')).toEqual({ grand: '★★★', petit: 'JACKPOT' });
    expect(libelleCase(2, 'rare').grand).toBe('★★');
    expect(libelleCase(2, 'bizarre').grand).toBe('?');
    expect(nomCourt('20 ans de Nuit de l’Info')).toBe('20 ans de Nuit de l’Info');
    expect(nomCourt(undefined)).toBe('');
  });
});

describe('arrêt des rouleaux', () => {
  it('choisit une des faces qui portent la valeur', () => {
    const b = ['a', 'b', 'a', 'c'];
    expect(faceDe(b, 'a', 0)).toBe(0);
    expect(faceDe(b, 'a', 0.99)).toBe(2);
    expect(faceDe(b, 'z')).toBe(0);
  });
  it('l’angle cible montre la bonne face après au moins deux tours', () => {
    for (const actuel of [0, 1.3, 17.2]) {
      for (let i = 0; i < FACES; i += 1) {
        const c = angleCible(actuel, i);
        expect(faceVisible(c)).toBe(i);
        expect(c - actuel).toBeGreaterThanOrEqual(4 * Math.PI - 1e-9);
        expect(c - actuel).toBeLessThan(6 * Math.PI + 1e-9);
      }
    }
  });
  it('tourne, dépasse un peu sa face, puis s’y pose', () => {
    const cible = angleCible(0, 3);
    expect(angleA(0, 0, cible, 1000)).toBe(0);
    expect(angleA(-5, 0, cible, 1000)).toBe(0);
    const milieu = angleA(400, 0, cible, 1000);
    expect(milieu).toBeGreaterThan(0);
    expect(milieu).toBeLessThan(cible);
    expect(angleA(850, 0, cible, 1000)).toBeCloseTo(cible + DEPASSEMENT, 6);
    expect(angleA(950, 0, cible, 1000)).toBeGreaterThan(cible);
    expect(angleA(1000, 0, cible, 1000)).toBe(cible);
    expect(DEPASSEMENT).toBeLessThan(PAS);
  });
  it('sans mouvement, le rouleau est posé tout de suite', () => {
    expect(angleA(10, 0, 9, 1000, true)).toBe(9);
    expect(angleA(10, 0, 9, 0)).toBe(9);
  });
  it('les rouleaux s’arrêtent de gauche à droite', () => {
    expect(dureeRouleau(0)).toBe(1100);
    expect(dureeRouleau(2)).toBe(2000);
  });
});
