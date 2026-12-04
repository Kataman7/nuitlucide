import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HAUTEUR_YEUX } from '../../www/musee/multi/silhouettes.js';
import { veilleurFactice } from './outils/veilleur-factice.js';
import { BALANCEMENT, PALETTE, ampleur, couleurVisiteur, creerVeilleurs, piecesDuVeilleur, urlVeilleur } from '../../www/musee/multi/veilleur.js';

const vue = (i, x, z, lacet = 0, tangage = 0) => ({ i, v: [x, HAUTEUR_YEUX, z, lacet, tangage, 1], eclat: 1 });
const matrice = (mesh, k) => {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(k, m);
  return m;
};
const position = (mesh, k) => new THREE.Vector3().setFromMatrixPosition(matrice(mesh, k));

describe('le Veilleur de l’atelier pour les autres visiteurs', () => {
  it('trouve son adresse dans le manifeste, ou rien tant qu’il n’y est pas', () => {
    expect(urlVeilleur({ personnages: { veilleur: { glb: 'https://medias.nuitlucide.fr/3d/veilleur.abc.glb' } } })).toBe('https://medias.nuitlucide.fr/3d/veilleur.abc.glb');
    expect(urlVeilleur({ oeuvres: {} })).toBeNull();
    expect(urlVeilleur(null)).toBeNull();
  });

  it('découpe le modèle en pièces, chacune dans le repère de son articulation', () => {
    const pieces = piecesDuVeilleur(THREE, veilleurFactice());
    expect(pieces.map((p) => p.membre)).toEqual(['corps', 'tete', 'bras-gauche', 'bras-droit', 'bras-droit', 'jambe-gauche', 'jambe-droite']);
    const brasDroit = pieces.find((p) => p.membre === 'bras-droit');
    expect(new THREE.Vector3().setFromMatrixPosition(brasDroit.pivot).toArray()).toEqual([0.25, 1.45, 0]);
    // la lanterne garde sa place sous la main, dans le repère de l'épaule
    const lanterne = pieces.filter((p) => p.membre === 'bras-droit')[1];
    lanterne.geometrie.computeBoundingBox();
    expect(lanterne.geometrie.boundingBox.getCenter(new THREE.Vector3()).toArray().map((n) => Number(n.toFixed(3)))).toEqual([0, -0.6, -0.05]);
    expect(pieces[0].materiau.name).toBe('teinte');
  });

  it('dessine tous les visiteurs en une dizaine d’instances, teintés chacun de sa couleur, et éclairés par la lampe', () => {
    const eclaires = [];
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, veilleurFactice()), { eclairer: (m) => eclaires.push(m.name) });
    const maillages = v.groupe.children.filter((o) => o.isInstancedMesh && o.name.startsWith('veilleur-'));
    expect(maillages).toHaveLength(7);
    expect(eclaires).toEqual(['teinte', 'fixe', 'teinte', 'teinte', 'fixe', 'fixe', 'fixe']);
    expect(v.maj([vue(2, 0, 0), vue(3, 4, 0)], 2, 0)).toBe(2);
    expect(maillages.every((m) => m.count === 2)).toBe(true);
    const manteau = maillages[0];
    const c = new THREE.Color();
    manteau.getColorAt(1, c);
    expect(c.getHex()).toBe(couleurVisiteur(3));
    expect(couleurVisiteur(3)).toBe(PALETTE[3]);
    expect(couleurVisiteur(-1)).toBe(PALETTE.at(-1));
    // le personnage est posé au sol (y reçu = hauteur des yeux), à une respiration près
    const pose = position(manteau, 1);
    expect([pose.x, pose.z]).toEqual([4, 0]);
    expect(pose.y).toBeCloseTo(0, 1);
    v.liberer();
    expect(v.groupe.parent).toBeNull();
  });

  it('marche en balançant bras et jambes opposés, à la vitesse du visiteur, et respire à l’arrêt', () => {
    expect(ampleur(0)).toBe(0);
    expect(ampleur(1.4)).toBeCloseTo(0.45);
    expect(ampleur(10)).toBe(0.85);
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, veilleurFactice()));
    const jambe = (nom) => v.groupe.getObjectByName(`veilleur-${nom}`);
    const pied = (nom) => new THREE.Vector3(0, -0.6, 0).applyMatrix4(matrice(jambe(nom), 0));
    // le visiteur avance vers -z à 1,4 m/s, une image toutes les 50 ms
    let t = 0;
    let z = 0;
    const avances = [];
    for (let k = 0; k < 12; k++) {
      v.maj([vue(5, 0, z)], 1, t);
      avances.push(pied('jambe-gauche').z - pied('jambe-droite').z);
      t += 50;
      z -= 0.07;
    }
    // les pieds se croisent : l'un passe devant l'autre, puis l'inverse
    expect(Math.max(...avances)).toBeGreaterThan(0.05);
    expect(Math.min(...avances)).toBeLessThan(-0.05);
    expect(BALANCEMENT['jambe-gauche']).toBe(-BALANCEMENT['jambe-droite']);
    // à l'arrêt, les jambes reviennent à la verticale
    for (let k = 0; k < 40; k++) v.maj([vue(5, 0, z)], 1, (t += 50));
    expect(Math.abs(pied('jambe-gauche').z - pied('jambe-droite').z)).toBeLessThan(0.01);
    v.liberer();
  });

  it('la tête suit le regard, et un visiteur parti est oublié', () => {
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, veilleurFactice()));
    const tete = v.groupe.getObjectByName('veilleur-tete');
    v.maj([vue(7, 0, 0, 0, -0.5)], 1, 0);
    const nez = new THREE.Vector3(0, 0, -1).applyMatrix4(matrice(tete, 0)).sub(position(tete, 0));
    expect(nez.y).toBeLessThan(-0.2); // elle regarde vers le bas
    expect(v.maj([], 0, 50)).toBe(0);
    expect(tete.count).toBe(0);
    v.liberer();
  });
});
