// Tests de www/musee/monde/baie.js : la place de la baie, bancs, borne, mur, et les bancs de la galerie.
import { describe, expect, it } from 'vitest';
import {
  amenagerBaie,
  BAIE_DEFAUT,
  bancsDeGalerie,
  boiteBanc,
  capVers,
  dansLaBaie,
  HAUTEUR_ASSIS,
  orientationVers,
  placeAssise,
  procheDeLaBaie,
  repere,
  trouverBaie,
} from '../../www/musee/monde/baie.js';
import { GALERIE } from '../../www/musee/moteur/plan.js';

// direction vue par une caméra de cap yaw (0 : elle regarde −z)
const vue = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];

describe('orientations', () => {
  it('orientationVers tourne l’avant (+z) vers la direction voulue', () => {
    expect(orientationVers(0, 1)).toBeCloseTo(0);
    expect(Math.abs(orientationVers(0, -1))).toBeCloseTo(Math.PI);
    expect(orientationVers(1, 0)).toBeCloseTo(Math.PI / 2);
  });
  it('capVers donne le cap de la caméra qui regarde la direction voulue', () => {
    for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const [x, z] = vue(capVers(dx, dz));
      expect(x).toBeCloseTo(dx);
      expect(z).toBeCloseTo(dz);
    }
  });
});

describe('trouverBaie et repere', () => {
  it('lit la baie dans le plan du moteur, sinon garde la place demandée', () => {
    expect(trouverBaie(null)).toEqual(BAIE_DEFAUT);
    const p = { id: 'baie', x0: 8, x1: 28, z0: -77, z1: -57, hauteur: 7, vitre: 'est' };
    expect(trouverBaie({ places: [{ id: 'hall' }, p] })).toMatchObject(p);
    expect(trouverBaie({ places: [{ ...p, vitre: undefined }] }).vitre).toBe('nord');
  });
  it('place l’origine au pied de la vitre, au milieu', () => {
    const r = repere(BAIE_DEFAUT);
    expect(r.origine).toEqual([0, -93]);
    expect(r.profondeur).toBe(20);
    expect(r.largeur).toBe(22);
    expect(r.point(5, 2)).toEqual({ x: 2, z: -88 });
  });
  it('suit une vitre à l’est', () => {
    const r = repere({ x0: 8, x1: 28, z0: -77, z1: -57, vitre: 'est' });
    expect(r.origine).toEqual([28, -67]);
    expect(r.point(4, 1)).toEqual({ x: 24, z: -66 });
  });
});

describe('amenagerBaie', () => {
  const a = amenagerBaie();
  it('pose trois bancs face à la vitre, à 5,5 m d’elle', () => {
    expect(a.bancs).toHaveLength(3);
    for (const b of a.bancs) {
      expect(b.zone).toBe('baie');
      expect(b.z).toBeCloseTo(-87.5);
      expect(Math.abs(b.orientation)).toBeCloseTo(Math.PI);
      expect(b.regard.yaw).toBeCloseTo(0);
      expect(b.regard.pitch).toBeGreaterThan(0);
    }
    expect(a.bancs.map((b) => b.x)).toEqual([-6, 0, 6]);
  });
  it('met la borne à droite, tournée vers la salle, et le mur à gauche', () => {
    expect(a.borne.x).toBeGreaterThan(5);
    expect(a.borne.orientation).toBeCloseTo(-Math.PI / 2);
    expect(a.mur.x).toBeLessThan(-10);
    expect(a.mur.orientation).toBeCloseTo(Math.PI / 2);
    expect(a.mur.largeur).toBeLessThanOrEqual(11);
  });
  it('n’entasse pas les bancs dans une baie étroite', () => {
    expect(amenagerBaie({ x0: -5, x1: 5, z0: -90, z1: -75, vitre: 'nord' }).bancs).toHaveLength(1);
  });
});

describe('bancsDeGalerie, placeAssise, boiteBanc', () => {
  it('pose deux bancs dans l’axe de la galerie ; assis, on regarde vers la baie, au bout', () => {
    const b = bancsDeGalerie();
    expect(b).toHaveLength(2);
    for (const x of b) {
      expect(x.x).toBe((GALERIE.x0 + GALERIE.x1) / 2);
      expect(x.z).toBeLessThan(GALERIE.z1);
      expect(x.z).toBeGreaterThan(GALERIE.z0);
      expect(x.regard.yaw).toBeCloseTo(0);
      expect(Math.abs(x.orientation)).toBeCloseTo(Math.PI);
    }
  });
  it('assoit la caméra au milieu du banc, à hauteur des yeux assis', () => {
    const p = placeAssise({ x: 0, z: -87.5, orientation: Math.PI });
    expect(p.y).toBe(HAUTEUR_ASSIS);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(-87.38);
  });
  it('donne une boîte de collision dans le sens du banc', () => {
    expect(boiteBanc({ x: 0, z: 0, orientation: Math.PI })).toEqual({ minX: -1, maxX: 1, minZ: -0.25, maxZ: 0.25 });
    const g = boiteBanc({ x: 1, z: 2, orientation: -Math.PI / 2 });
    expect(g.maxZ - g.minZ).toBeCloseTo(2);
    expect(g.maxX - g.minX).toBeCloseTo(0.5);
  });
});

describe('dansLaBaie et procheDeLaBaie', () => {
  it('sait si l’on est dans la baie, ou à l’approche', () => {
    expect(dansLaBaie({ x: 0, z: -80 })).toBe(true);
    expect(dansLaBaie({ x: 0, z: -60 })).toBe(false);
    expect(procheDeLaBaie({ x: 0, z: -60 })).toBe(true);
    expect(procheDeLaBaie({ x: 0, z: 0 })).toBe(false);
    expect(procheDeLaBaie({ x: 0, z: -80 })).toBe(true);
  });
});
