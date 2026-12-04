import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ATLAS_CARTES, canvasPeint, caseCarte, DOS, peindreCartes, peindreRouleaux, peindreTapis, texteAjuste, uvCarte } from '../../www/musee/casino/atlas.js';
import { capVers, creerCroupier, geste, OUVERTURE } from '../../www/musee/casino/croupier3d.js';
import { assiseMachine, croupierTable, disposition, HAUTEUR_TABLE, placesTable, posesCartes, repereDeZone, ROULEAUX, versMonde } from '../../www/musee/casino/disposition.js';
import { ombrer, rouleauGeometrie } from '../../www/musee/casino/fabrique.js';
import { bandes, FACES, PAS } from '../../www/musee/casino/rouleaux.js';
import { CARTES_MAX, creerSalle, JETONS_MAX } from '../../www/musee/casino/salle3d.js';
import { faux2D, fauxCanvas, MUSEE } from './aides.js';

describe('disposition de la salle', () => {
  it('quatre machines au fond, une table au milieu, quatre places autour de l’arc', () => {
    const d = disposition({ largeur: 20, profondeur: 14 });
    expect(d.machines).toHaveLength(4);
    expect(d.machines.every((m) => m.z < -6)).toBe(true);
    const places = placesTable(d.tables[0]);
    expect(places.map((p) => p.numero)).toEqual([1, 2, 3, 4]);
    // chaque place est plus près de la porte (+z) que le croupier
    const c = croupierTable(d.tables[0]);
    for (const p of places) expect(p.yeux.z).toBeGreaterThan(c.z);
    expect(places[0].yeux.y).toBeGreaterThan(HAUTEUR_TABLE);
  });
  it('assis devant une machine, on regarde ses rouleaux', () => {
    const a = assiseMachine({ x: 2, z: -5 });
    expect(a.yeux.z).toBeGreaterThan(a.regard.z);
    expect(a.regard.y).toBeCloseTo(ROULEAUX.y + 0.02);
  });
  it('les cartes d’une main s’étalent côte à côte, sans allocation si on rend le tableau', () => {
    const out = [];
    const r = posesCartes({ x: 0, z: 0 }, 0, 3, out);
    expect(r).toBe(out);
    expect(r[0].x).toBeLessThan(r[2].x);
    expect(r[2].y).toBeGreaterThan(r[0].y);
    expect(posesCartes({ x: 0, z: 0 }, 0, 1)[0].x).toBe(0);
  });
  it('passe du repère de la salle à celui du musée', () => {
    expect(versMonde({ x: 1, z: 0 }, { cx: 10, cz: 5, angle: 0 })).toEqual({ x: 11, y: 0, z: 5 });
    const p = versMonde({ x: 0, z: 1, y: 2 }, { cx: 0, cz: 0, angle: Math.PI / 2 });
    expect(p.x).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(0);
    expect(p.y).toBe(2);
  });
  it('lit une zone du moteur : centre, direction de la porte, largeur et profondeur', () => {
    const r = repereDeZone({ x0: -37, x1: -17, z0: -60, z1: -46, porte: { x: -17, z: -53 } });
    expect(r).toMatchObject({ cx: -27, cz: -53, largeur: 14, profondeur: 20 });
    expect(r.angle).toBeCloseTo(Math.PI / 2);
    const s = repereDeZone({ x0: 0, x1: 20, z0: 0, z1: 14 });
    expect(s).toMatchObject({ angle: 0, largeur: 20, profondeur: 14 });
  });
});

describe('atlas peints en canvas', () => {
  it('les cases des cartes et leurs UV', () => {
    expect(caseCarte(0)).toEqual({ col: 0, ligne: 0 });
    expect(caseCarte(51)).toEqual({ col: 12, ligne: 3 });
    expect(caseCarte(DOS)).toEqual({ col: 0, ligne: 4 });
    expect(caseCarte(null)).toEqual({ col: 0, ligne: 4 });
    const uv = uvCarte(13);
    expect(uv.v).toBeCloseTo(1 - (2 * 176) / ATLAS_CARTES.h);
    expect(uv.su).toBeCloseTo(128 / 2048);
  });
  it('réduit un texte trop long pour sa case', () => {
    const g = faux2D();
    expect(texteAjuste(g, 'court', 0, 0, 1000, 40)).toBe(40);
    expect(texteAjuste(g, 'un texte beaucoup trop long pour la case', 0, 0, 100, 40)).toBeLessThan(40);
  });
  it('peint les rouleaux, les cartes et le tapis', () => {
    const g = faux2D();
    peindreRouleaux(g, bandes(MUSEE.salles), MUSEE.salles);
    expect(g.appels.filter(([n]) => n === 'fillText').map(([, t]) => t)).toEqual(expect.arrayContaining(['2026', 'Santé', '★★★', 'JACKPOT']));
    const h = faux2D();
    peindreCartes(h);
    expect(h.appels.filter(([n]) => n === 'fillText').length).toBe(52 * 2 + 1);
    const k = faux2D();
    peindreTapis(k, [0.3, -0.3]);
    expect(k.appels.filter(([n]) => n === 'fillText').map(([, t]) => t)).toContain('LE BLACKJACK PAIE 3 CONTRE 2');
    expect(canvasPeint(() => ({ getContext: () => null }), { l: 1, h: 1 }, () => { throw new Error('jamais'); })).toBeTruthy();
  });
});

describe('formes procédurales', () => {
  it('lumière cuite : le dessus plus clair que le dessous', () => {
    expect(ombrer(0, 1, 0, 1)).toBeGreaterThan(ombrer(0, -1, 0, 1));
    expect(ombrer(0, 0, 1, 0)).toBeGreaterThan(ombrer(0, 0, -1, 0));
  });
  it('un rouleau a FACES faces, chacune peinte sur sa case', () => {
    const g = rouleauGeometrie(0.12, 0.17, 1, 3, 1);
    expect(g.attributes.position.count).toBe(FACES * 4);
    // la face 0 est devant (+z) : sa normale moyenne regarde +z ; ses UV sont dans la colonne 1
    const uv = g.attributes.uv;
    expect(uv.getX(0)).toBeCloseTo(1 / 3);
    expect(uv.getX(1)).toBeCloseTo(2 / 3);
    expect(uv.getY(0)).toBeCloseTo(1);
    const n = g.attributes.normal;
    expect((n.getZ(0) + n.getZ(2)) / 2).toBeGreaterThan(0.9);
    // le haut de la face 0 est au-dessus de son bas
    expect(g.attributes.position.getY(0)).toBeGreaterThan(g.attributes.position.getY(3));
    expect(PAS).toBeCloseTo((2 * Math.PI) / FACES);
  });
});

describe('la salle en 3D', () => {
  const salle = () => creerSalle({ disposition: disposition(), salles: MUSEE.salles, bandes: bandes(MUSEE.salles), creerCanvas: fauxCanvas });
  it('tient dans le budget : 10 appels de dessin, moins de 30 000 triangles', () => {
    const s = salle();
    expect(s.appelsDeDessin).toBe(10);
    let maillages = 0;
    let triangles = 0;
    s.racine.traverse((o) => {
      if (!o.isMesh) return;
      maillages += 1;
      const t = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      triangles += t * (o.isInstancedMesh ? o.count : 1);
    });
    expect(maillages).toBe(10);
    expect(s.racine.getObjectByName('casino-lampes')).toBeTruthy();
    expect(triangles).toBeLessThan(30000);
    s.jeter();
  });
  it('pose les rouleaux, le levier, les cartes et les jetons', () => {
    const s = salle();
    s.poserRouleau(0, 1, 1.5);
    const m = new THREE.Matrix4();
    s.rouleaux[1].getMatrixAt(0, m);
    const e = new THREE.Euler().setFromRotationMatrix(m);
    expect(e.x).toBeCloseTo(1.5);
    s.poserLevier(2, -0.8);
    s.eclairer(1, 1);
    s.poserCartes([{ carte: 0, x: 0, z: 0, rot: 0 }, { carte: null, x: 1, z: 0 }]);
    const aCase = s.cartes.geometry.attributes.aCase;
    expect(aCase.getX(1)).toBe(0);
    expect(aCase.getY(1)).toBeCloseTo(1 - (5 * 176) / 1024);
    s.poserCartes(Array.from({ length: CARTES_MAX + 5 }, () => ({ carte: 1, x: 0, z: 0 })));
    s.poserJetons([{ x: 0, z: 0, n: JETONS_MAX + 3, valeur: 2 }]);
    // une pile à l'échelle (le bouton du donneur) : plus large, pas plus haute
    s.poserJetons([{ x: 0, z: 0, n: 1, valeur: 0, echelle: 1.7 }]);
    s.jetons.getMatrixAt(0, m);
    expect(new THREE.Vector3().setFromMatrixScale(m).x).toBeCloseTo(1.7);
    expect(new THREE.Vector3().setFromMatrixScale(m).y).toBeCloseTo(1);
    s.cartes.getMatrixAt(CARTES_MAX - 1, m);
    expect(m.elements[0]).not.toBe(0);
    s.jeter();
  });
});

describe('le croupier automate', () => {
  it('tourne la tête vers un point, borné', () => {
    expect(capVers(1, 0)).toBeCloseTo(0.9);
    expect(capVers(0, 1)).toBe(0);
  });
  it('le geste du bras monte puis redescend', () => {
    expect(geste(0)).toBe(0);
    expect(geste(0.225)).toBeCloseTo(1);
    expect(geste(1)).toBe(0);
  });
  it('ouvre la mâchoire selon l’amplitude, regarde, distribue', () => {
    const c = creerCroupier({ x: 0, z: 0 });
    expect(c.appelsDeDessin).toBe(4);
    c.regarder(1, 1);
    c.distribuer();
    let bouge = false;
    for (let i = 0; i < 30; i += 1) bouge = c.maj(1 / 30, i / 30, 1);
    expect(bouge).toBe(true);
    expect(c.machoire.rotation.x).toBeCloseTo(OUVERTURE, 2);
    expect(c.cap).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i += 1) bouge = c.maj(1 / 30, 1, 0, true);
    expect(bouge).toBe(false);
    expect(c.tete.rotation.x).toBe(0);
    c.jeter();
  });
});
