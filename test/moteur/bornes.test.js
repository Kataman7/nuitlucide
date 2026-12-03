// Tests de www/musee/moteur/bornes.js : la borne (socle, pupitre incliné, écran dessiné qui luit),
// le centre de l'écran, et le choix de la borne visée (portée, angle de 12°, la plus proche).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BORNE, borneVisee, creerBorne, dessinerEcran } from '../../www/musee/moteur/bornes.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

// contexte 2D de papier : chaque tracé est noté avec la couleur du moment ; un caractère fait 0,55 em
class Papier {
  constructor() {
    this.traces = [];
    this.font = '10px sans-serif';
  }
  get px() {
    return Number(/(\d+)px/.exec(this.font)[1]);
  }
  measureText(t) {
    return { width: t.length * this.px * 0.55 };
  }
  fillRect(...a) {
    this.traces.push({ quoi: 'fillRect', a, couleur: this.fillStyle });
  }
  strokeRect(...a) {
    this.traces.push({ quoi: 'strokeRect', a, couleur: this.strokeStyle });
  }
  fillText(t, x, y) {
    this.traces.push({ quoi: 'fillText', t, x, y, couleur: this.fillStyle, police: this.font });
  }
}

const ecrits = (p) => p.traces.filter((x) => x.quoi === 'fillText');

describe('dessinerEcran', () => {
  it('écrit le titre en lampe et « E pour ouvrir » en brume, sur fond nuit', () => {
    const p = new Papier();
    dessinerEcran(p, 512, 320, 'Les éditions');
    expect(p.traces[0]).toEqual({ quoi: 'fillRect', a: [0, 0, 512, 320], couleur: '#0B0F18' });
    const [titre, e, suite] = ecrits(p);
    expect(titre).toMatchObject({ t: 'Les éditions', couleur: '#FFD49A' });
    expect(titre.police).toContain("'Commissioner Variable'");
    expect(e).toMatchObject({ t: 'E', couleur: '#8D98AC' });
    expect(suite).toMatchObject({ t: 'pour ouvrir', couleur: '#8D98AC', y: e.y });
    expect(suite.x).toBeGreaterThan(e.x);
    expect(e.y).toBeGreaterThan(titre.y);
    expect(e.y).toBeLessThan(320);
    // la touche E : une plaque à angles vifs autour de la lettre
    const touche = p.traces.filter((x) => x.quoi === 'strokeRect').at(-1);
    expect(touche.couleur).toBe('#8D98AC');
    const [tx, ty, tl, th] = touche.a;
    expect(e.x).toBeGreaterThan(tx);
    expect(e.x + p.measureText('E').width).toBeLessThan(tx + tl);
    expect(e.y).toBeGreaterThan(ty);
    expect(e.y).toBeLessThan(ty + th);
    expect(suite.x).toBeGreaterThan(tx + tl);
  });

  it('coupe un long titre sur deux lignes au plus', () => {
    const p = new Papier();
    dessinerEcran(p, 512, 320, 'Vingt ans de nuits blanches racontés par celles et ceux qui les ont veillées');
    const lignes = ecrits(p).filter((x) => x.couleur === '#FFD49A');
    expect(lignes).toHaveLength(2);
    expect(lignes[1].t.endsWith('…')).toBe(true);
    expect(lignes[1].y).toBeGreaterThan(lignes[0].y);
  });
});

describe('creerBorne', () => {
  const action = () => 'ouvrir';
  const lambertEquipee = (m) => m.isMeshLambertMaterial && m.customProgramCacheKey() === 'torche';

  it('assemble en Node une borne d’environ 1,25 m : socle de pierre, pupitre incliné vers +z, écran qui luit', () => {
    const b = creerBorne({ titre: 'Les éditions', action }, creerTorche());
    expect(b.titre).toBe('Les éditions');
    expect(b.action).toBe(action);
    expect(b.groupe).toBeInstanceOf(THREE.Group);
    expect(b.groupe.name).toBe('borne:Les éditions');
    const boite = new THREE.Box3().setFromObject(b.groupe);
    expect(boite.min.y).toBeCloseTo(0, 5);
    expect(boite.max.y).toBeGreaterThan(1.2);
    expect(boite.max.y).toBeLessThan(1.3);
    // la pierre est sombre, la base au sol
    const [base, fut] = b.groupe.children;
    expect(base.material).toBe(fut.material);
    expect(fut.material.color.getHSL({}).l).toBeLessThan(0.2);
    // l’écran regarde vers le haut et vers +z
    const ecran = b.groupe.getObjectByName('ecran');
    b.groupe.updateMatrixWorld(true);
    const n = new THREE.Vector3(0, 0, 1).transformDirection(ecran.matrixWorld);
    expect(n.z).toBeGreaterThan(0.6);
    expect(n.y).toBeGreaterThan(0.4);
    // sans canvas : pas de texture, une lueur faible
    expect(ecran.material.map).toBeNull();
    expect(ecran.material.emissiveIntensity).toBeGreaterThan(0);
    expect(ecran.material.emissiveIntensity).toBeLessThan(0.5);
    // centre : le milieu de l’écran, en coordonnées du groupe
    const milieu = ecran.getWorldPosition(new THREE.Vector3());
    expect(b.centre.distanceTo(milieu)).toBeLessThan(1e-9);
    expect(b.centre.y).toBeGreaterThan(1);
    let lumieres = 0;
    b.groupe.traverse((o) => {
      if (o.isLight) lumieres++;
      if (o.isMesh) expect(lambertEquipee(o.material)).toBe(true);
    });
    expect(lumieres).toBe(0);
  });

  it('dessine l’écran sur une toile avec un document, puis le redessine quand les polices sont chargées', async () => {
    const toiles = [];
    const doc = {
      fonts: { load: async () => [] },
      createElement: () => {
        const c = { papier: new Papier() };
        c.getContext = () => c.papier;
        toiles.push(c);
        return c;
      },
    };
    const b = creerBorne({ titre: 'Le plan', action }, creerTorche(), { doc });
    expect(toiles).toHaveLength(1);
    const [c] = toiles;
    expect([c.width, c.height]).toEqual(BORNE.toile);
    const ecran = b.groupe.getObjectByName('ecran');
    expect(ecran.material.map.image).toBe(c);
    expect(ecran.material.emissiveMap).toBe(ecran.material.map);
    expect(ecran.material.emissiveIntensity).toBeLessThan(0.5);
    expect(ecrits(c.papier)[0].t).toBe('Le plan');
    const version = ecran.material.map.version;
    await new Promise((r) => setTimeout(r, 0));
    expect(ecrits(c.papier).filter((x) => x.t === 'Le plan')).toHaveLength(2);
    expect(ecran.material.map.version).toBeGreaterThan(version);
    // un titre absent ne casse rien
    expect(() => creerBorne({ action }, creerTorche(), { doc })).not.toThrow();
  });
});

describe('borneVisee', () => {
  // deux bornes face au visiteur (qui regarde vers -z), à 2 m et 2,6 m, et une troisième de côté
  function salle() {
    const torche = creerTorche();
    const bornes = [
      creerBorne({ titre: 'loin', action: 'a' }, torche),
      creerBorne({ titre: 'pres', action: 'b' }, torche),
      creerBorne({ titre: 'cote', action: 'c' }, torche),
    ];
    bornes[0].groupe.position.set(0, 0, -2.6);
    bornes[1].groupe.position.set(0, 0, -2);
    bornes[2].groupe.position.set(2.5, 0, -1);
    bornes[2].groupe.rotation.y = -Math.PI / 2;
    for (const b of bornes) b.groupe.updateMatrixWorld(true);
    return bornes;
  }
  const monde = (b) => b.groupe.localToWorld(b.centre.clone());
  const vers = (origine, b) => monde(b).sub(origine);

  it('choisit la plus proche des bornes visées', () => {
    const bornes = salle();
    const o = new THREE.Vector3(0, 1.6, 0);
    expect(borneVisee(bornes, o, vers(o, bornes[1]))).toBe(bornes[1]);
    // l’ordre de la liste ne compte pas
    expect(borneVisee([...bornes].reverse(), o, vers(o, bornes[1]))).toBe(bornes[1]);
    // la direction n’a pas besoin d’être normée
    expect(borneVisee(bornes, o, vers(o, bornes[1]).multiplyScalar(7))).toBe(bornes[1]);
  });

  it('ignore ce qui est hors de portée', () => {
    const bornes = salle();
    const o = new THREE.Vector3(0, 1.6, 0);
    const loin = borneVisee([bornes[0]], o, vers(o, bornes[0]));
    expect(loin).toBe(bornes[0]);
    const d = vers(o, bornes[0]).length();
    expect(borneVisee([bornes[0]], o, vers(o, bornes[0]), d - 0.01)).toBeNull();
    expect(borneVisee(bornes, new THREE.Vector3(0, 1.6, 4), new THREE.Vector3(0, 0, -1))).toBeNull();
  });

  it('demande un regard à moins de 12° du centre de l’écran', () => {
    const bornes = salle();
    const o = new THREE.Vector3(0, 1.6, 0);
    const axe = vers(o, bornes[2]).normalize();
    const cote = new THREE.Vector3(0, 1, 0);
    const tourne = (deg) => axe.clone().applyAxisAngle(cote, THREE.MathUtils.degToRad(deg));
    expect(borneVisee(bornes, o, tourne(11))).toBe(bornes[2]);
    expect(borneVisee(bornes, o, tourne(-11))).toBe(bornes[2]);
    expect(borneVisee(bornes, o, tourne(16))).toBeNull();
    // regard vers le haut : rien
    expect(borneVisee(bornes, o, new THREE.Vector3(0, 1, 0))).toBeNull();
  });

  it('accepte un visiteur sur le centre même, et rend null sans borne ou sans direction', () => {
    const bornes = salle();
    expect(borneVisee(bornes, monde(bornes[2]), new THREE.Vector3(1, 0, 0))).toBe(bornes[2]);
    const o = new THREE.Vector3(0, 1.6, 0);
    expect(borneVisee([], o, new THREE.Vector3(0, 0, -1))).toBeNull();
    expect(borneVisee(null, o, new THREE.Vector3(0, 0, -1))).toBeNull();
    expect(borneVisee(bornes, o, new THREE.Vector3())).toBeNull();
  });
});
