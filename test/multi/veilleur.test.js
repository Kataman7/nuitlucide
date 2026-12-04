import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HAUTEUR_YEUX } from '../../www/musee/multi/silhouettes.js';
import { veilleurFactice } from './outils/veilleur-factice.js';
import { BALANCEMENT, PALETTE, ampleur, couleurVisiteur, creerVeilleurs, foyerDuVeilleur, piecesDuVeilleur, poseGeste, urlVeilleur } from '../../www/musee/multi/veilleur.js';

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
    expect(pieces.map((p) => p.membre)).toEqual(['corps', 'tete', 'bras-gauche', 'bras-droit', 'bras-droit', 'bras-droit', 'jambe-gauche', 'jambe-droite']);
    const brasDroit = pieces.find((p) => p.membre === 'bras-droit');
    expect(new THREE.Vector3().setFromMatrixPosition(brasDroit.pivot).toArray()).toEqual([0.25, 1.45, 0]);
    // la lanterne garde sa place sous la main, dans le repère de l'épaule
    const lanterne = pieces.filter((p) => p.membre === 'bras-droit')[1];
    lanterne.geometrie.computeBoundingBox();
    expect(lanterne.geometrie.boundingBox.getCenter(new THREE.Vector3()).toArray().map((n) => Number(n.toFixed(3)))).toEqual([0, -0.6, -0.05]);
    expect(pieces[0].materiau.name).toBe('teinte');
  });

  it('garde ses dimensions quand le modèle est quantifié (positions en entiers, échelle sur le nœud)', () => {
    const racine = new THREE.Group();
    const jambe = new THREE.Group();
    jambe.name = 'jambe-gauche';
    jambe.position.set(-0.1, 0.8, 0);
    // une jambe de 0,8 m : des entiers de -8 000 à 0, et l'échelle 1/10 000 sur le nœud du maillage
    const geometrie = new THREE.BufferGeometry();
    geometrie.setAttribute('position', new THREE.BufferAttribute(new Int16Array([0, 0, 0, 1000, -8000, 0, 0, -8000, 1000]), 3));
    geometrie.setAttribute('normal', new THREE.BufferAttribute(new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127]), 3, true));
    const maillage = new THREE.Mesh(geometrie, new THREE.MeshStandardMaterial({ name: 'fixe' }));
    maillage.scale.setScalar(0.0001);
    jambe.add(maillage);
    racine.add(jambe);
    const [piece] = piecesDuVeilleur(THREE, racine);
    piece.geometrie.computeBoundingBox();
    const taille = piece.geometrie.boundingBox.getSize(new THREE.Vector3());
    expect([taille.x, taille.y, taille.z].map((n) => Number(n.toFixed(3)))).toEqual([0.1, 0.8, 0.1]);
    expect(piece.geometrie.getAttribute('normal').getZ(0)).toBeCloseTo(1, 2);
  });

  it('dessine tous les visiteurs en une dizaine d’instances, teintés chacun de sa couleur, et éclairés par la lampe', () => {
    const eclaires = [];
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, veilleurFactice()), { eclairer: (m) => eclaires.push(m.name) });
    const maillages = v.groupe.children.filter((o) => o.isInstancedMesh && o.name.startsWith('veilleur-'));
    expect(maillages).toHaveLength(8);
    // le verre de la flamme brille seul : il n'est pas éclairé par la lampe du moteur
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

  it('la lampe et son faisceau partent du foyer de la lanterne ; le verre s’éteint avec la lampe', () => {
    const modele = veilleurFactice();
    const foyer = foyerDuVeilleur(THREE, modele);
    expect(foyer.membre).toBe('bras-droit');
    expect(foyer.position.toArray().map((n) => Number(n.toFixed(3)))).toEqual([0, -0.65, -0.05]);
    expect(foyerDuVeilleur(THREE, new THREE.Group())).toBeNull();
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, modele), { foyer });
    const instances = [];
    v.groupe.traverse((o) => o.isInstancedMesh && instances.push(o));
    const halo = instances.find((o) => o.geometry.type === 'SphereGeometry');
    const faisceau = instances.find((o) => o.geometry.type === 'ConeGeometry');
    const verre = instances.find((o) => o.material.name === 'flamme');
    v.maj([vue(2, 0, 0)], 1, 0);
    const ici = position(halo, 0);
    expect([ici.x, ici.z].map((n) => Number(n.toFixed(2)))).toEqual([0.25, -0.05]);
    expect(ici.y).toBeCloseTo(0.8, 1); // 1,45 m d'épaule, 0,65 m de bras et de lanterne
    expect(new THREE.Vector3().setFromMatrixScale(matrice(faisceau, 0)).x).toBe(1);
    expect(new THREE.Vector3().setFromMatrixScale(matrice(verre, 0)).x).toBeCloseTo(1);
    // lampe éteinte : plus de faisceau, plus de verre allumé
    const eteinte = vue(2, 0, 0);
    eteinte.v[5] = 0;
    v.maj([eteinte], 1, 50);
    expect(new THREE.Vector3().setFromMatrixScale(matrice(faisceau, 0)).x).toBe(0);
    expect(new THREE.Vector3().setFromMatrixScale(matrice(verre, 0)).x).toBe(0);
    v.liberer();
  });

  it('mime les signes avec le bras gauche : salut, regarde ici, bravo, suis-moi', () => {
    const v = creerVeilleurs(THREE, piecesDuVeilleur(THREE, veilleurFactice()));
    const bras = v.groupe.getObjectByName('veilleur-bras-gauche');
    // la main au bout du bras (0,6 m sous l'épaule), dans le monde ; le visiteur regarde vers -z
    const main = () => new THREE.Vector3(0, -0.6, 0).applyMatrix4(matrice(bras, 0));
    const epaule = () => position(bras, 0);
    const avecSigne = (signe) => ({ ...vue(4, 0, 0), signe });
    const poses = {};
    for (const signe of ['salut', 'regarde', 'bravo', 'suivre', null]) {
      v.maj([avecSigne(signe)], 1, 1000);
      poses[signe] = { haut: main().y - epaule().y, avant: epaule().z - main().z };
    }
    expect(poses.salut.haut).toBeGreaterThan(0.4); // la main au-dessus de la tête
    expect(poses.bravo.haut).toBeGreaterThan(0.5);
    expect(Math.abs(poses.regarde.haut)).toBeLessThan(0.1); // le bras à l'horizontale…
    expect(poses.regarde.avant).toBeGreaterThan(0.55); // …tendu devant
    expect(poses.suivre.avant).toBeGreaterThan(0.4);
    expect(poses.null.haut).toBeCloseTo(-0.6, 2); // sans signe, le bras pend
    // « salut » : la main va et vient
    const xs = [0, 60, 120, 180, 240].map((t) => {
      v.maj([avecSigne('salut')], 1, 2000 + t);
      return main().x;
    });
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.15);
    expect(poseGeste(new THREE.Matrix4(), 'inconnu', 0, new THREE.Matrix4())).toBeNull();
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
