// Tests de www/musee/moteur/collisions.js : boîtes de murs, disque repoussé, ligne de vue
// et déplacement qui glisse le long des murs sans les traverser.
import { describe, expect, it } from 'vitest';
import { aVue, boiteCentree, boiteDuMur, deplacer, repousser, segmentCoupe } from '../../www/musee/moteur/collisions.js';

// une salle de 2 m × 2 m posée sur l'origine
const CARRE = { minX: 0, maxX: 2, minZ: 0, maxZ: 2 };

describe('boîtes', () => {
  it('épaissit un mur horizontal de 15 cm de chaque côté par défaut', () => {
    expect(boiteDuMur({ x0: 0, z0: 0, x1: 4, z1: 0 })).toEqual({ minX: -0.15, maxX: 4.15, minZ: -0.15, maxZ: 0.15 });
  });

  it('donne la même boîte quel que soit le sens du mur', () => {
    expect(boiteDuMur({ x0: 1, z0: 5, x1: 1, z1: -3 }, 1)).toEqual({ minX: 0.5, maxX: 1.5, minZ: -3.5, maxZ: 5.5 });
    expect(boiteDuMur({ x0: 1, z0: -3, x1: 1, z1: 5 }, 1)).toEqual(boiteDuMur({ x0: 1, z0: 5, x1: 1, z1: -3 }, 1));
  });

  it('centre une boîte de socle sur sa position', () => {
    expect(boiteCentree(1, 2, 4, 2)).toEqual({ minX: -1, maxX: 3, minZ: 1, maxZ: 3 });
  });
});

describe('repousser un disque', () => {
  it('laisse en place un disque loin de la boîte', () => {
    const p = { x: 5, z: 5 };
    expect(repousser(p, 0.3, CARRE)).toBe(false);
    expect(p).toEqual({ x: 5, z: 5 });
  });

  it('ne compte pas un simple effleurement', () => {
    // valeurs exactes en binaire : la distance vaut pile le rayon
    const p = { x: 2.5, z: 1 };
    expect(repousser(p, 0.5, CARRE)).toBe(false);
    expect(p).toEqual({ x: 2.5, z: 1 });
  });

  it('repousse perpendiculairement à la face touchée', () => {
    const p = { x: 2.2, z: 1 };
    expect(repousser(p, 0.3, CARRE)).toBe(true);
    expect(p.x).toBeCloseTo(2.3, 12);
    expect(p.z).toBe(1);
  });

  it('repousse en diagonale contre un coin', () => {
    const p = { x: 2.1, z: 2.1 };
    expect(repousser(p, 0.3, CARRE)).toBe(true);
    expect(p.x).toBeCloseTo(2 + 0.3 * Math.SQRT1_2, 12);
    expect(p.z).toBeCloseTo(2 + 0.3 * Math.SQRT1_2, 12);
    expect(Math.hypot(p.x - 2, p.z - 2)).toBeCloseTo(0.3, 12);
  });

  it('sort un centre entré dans la boîte par le côté le plus proche', () => {
    const gauche = { x: 0.2, z: 1 };
    expect(repousser(gauche, 0.3, CARRE)).toBe(true);
    expect(gauche).toEqual({ x: -0.3, z: 1 });

    const fond = { x: 1, z: 1.9 };
    repousser(fond, 0.3, CARRE);
    expect(fond.x).toBe(1);
    expect(fond.z).toBeCloseTo(2.3, 12);

    const droite = { x: 1.8, z: 1.1 };
    repousser(droite, 0.3, CARRE);
    expect(droite.x).toBeCloseTo(2.3, 12);

    const devant = { x: 1.2, z: 0.1 };
    repousser(devant, 0.3, CARRE);
    expect(devant.z).toBeCloseTo(-0.3, 12);
  });

  it('tranche une égalité parfaite (centre exact) par le premier côté, sans rester coincé', () => {
    // rayon de 0,5 : les quatre sorties valent exactement 1,5 m
    const p = { x: 1, z: 1 };
    expect(repousser(p, 0.5, CARRE)).toBe(true);
    expect(p).toEqual({ x: -0.5, z: 1 });
  });
});

describe('segment qui coupe une boîte', () => {
  it('voit un segment qui traverse la boîte, dans les deux sens', () => {
    expect(segmentCoupe(-1, 1, 3, 1, CARRE)).toBe(true);
    expect(segmentCoupe(3, 1, -1, 1, CARRE)).toBe(true);
    expect(segmentCoupe(-1, -1, 3, 3, CARRE)).toBe(true);
  });

  it('écarte un segment parallèle qui passe à côté', () => {
    expect(segmentCoupe(-1, 3, 3, 3, CARRE)).toBe(false);
    expect(segmentCoupe(-0.5, -1, -0.5, 3, CARRE)).toBe(false);
  });

  it('voit un segment vertical qui longe l’intérieur de la boîte', () => {
    expect(segmentCoupe(1, -1, 1, 3, CARRE)).toBe(true);
  });

  it('écarte un segment qui s’arrête avant la boîte', () => {
    expect(segmentCoupe(-2, 1, -1, 1, CARRE)).toBe(false);
    expect(segmentCoupe(1, 5, 1, 2.5, CARRE)).toBe(false);
  });

  it('écarte une diagonale qui frôle le coin sans entrer', () => {
    expect(segmentCoupe(-1, 1.5, 1.5, 4, CARRE)).toBe(false);
  });

  it('traite un segment réduit à un point', () => {
    expect(segmentCoupe(1, 1, 1, 1, CARRE)).toBe(true);
    expect(segmentCoupe(3, 3, 3, 3, CARRE)).toBe(false);
  });
});

describe('ligne de vue', () => {
  const mur = boiteDuMur({ x0: 0, z0: -2, x1: 0, z1: 2 });

  it('est coupée par un mur entre les deux points', () => {
    expect(aVue({ x: -1, z: 0 }, { x: 1, z: 0 }, [mur])).toBe(false);
  });

  it('passe au-dessus du bout du mur et sans mur du tout', () => {
    expect(aVue({ x: -1, z: 3 }, { x: 1, z: 3 }, [mur])).toBe(true);
    expect(aVue({ x: -1, z: 0 }, { x: 1, z: 0 }, [])).toBe(true);
  });

  it('suffit d’un seul mur sur plusieurs pour couper la vue', () => {
    const loin = boiteCentree(10, 10, 1, 1);
    expect(aVue({ x: -1, z: 0 }, { x: 1, z: 0 }, [loin, mur])).toBe(false);
    expect(aVue({ x: -1, z: 0 }, { x: -0.5, z: 0 }, [loin, mur])).toBe(true);
  });
});

describe('déplacement avec glissement', () => {
  // un mur de 30 cm à x ∈ [2 ; 2,3], très long
  const murEst = { minX: 2, maxX: 2.3, minZ: -50, maxZ: 50 };

  it('avance librement sans obstacle et rend le même objet', () => {
    const p = { x: 0, z: 0 };
    expect(deplacer(p, 1, -0.5, 0.3, [])).toBe(p);
    expect(p.x).toBeCloseTo(1, 12);
    expect(p.z).toBeCloseTo(-0.5, 12);
  });

  it('ne bouge pas pour un déplacement nul', () => {
    const p = { x: 0.5, z: 0.5 };
    deplacer(p, 0, 0, 0.3, [murEst]);
    expect(p).toEqual({ x: 0.5, z: 0.5 });
  });

  it('s’arrête contre un mur', () => {
    const p = { x: 0, z: 0 };
    deplacer(p, 5, 0, 0.3, [murEst]);
    expect(p.x).toBeCloseTo(1.7, 9);
    expect(p.z).toBe(0);
  });

  it('ne traverse pas un mur fin, même très vite', () => {
    const fin = { minX: 1, maxX: 1.05, minZ: -50, maxZ: 50 };
    const p = { x: 0, z: 0 };
    deplacer(p, 40, 0, 0.3, [fin]);
    expect(p.x).toBeLessThanOrEqual(0.7 + 1e-9);
  });

  it('glisse le long du mur en gardant le mouvement parallèle', () => {
    const p = { x: 1.6, z: 0 };
    deplacer(p, 1, 1, 0.3, [murEst]);
    expect(p.x).toBeCloseTo(1.7, 9);
    expect(p.z).toBeCloseTo(1, 9);
  });

  it('reste hors de deux boîtes qui forment un coin', () => {
    const murNord = { minX: -50, maxX: 2.3, minZ: -2.3, maxZ: -2 };
    const p = { x: 1, z: -1 };
    deplacer(p, 3, -3, 0.3, [murEst, murNord]);
    expect(p.x).toBeCloseTo(1.7, 9);
    expect(p.z).toBeCloseTo(-1.7, 9);
    // plus aucun contact
    expect(repousser({ ...p }, 0.3 - 1e-6, murEst)).toBe(false);
    expect(repousser({ ...p }, 0.3 - 1e-6, murNord)).toBe(false);
  });
});
