// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { brancherMulti } from '../../www/musee/multi/multi.js';
import { DUREE_REPERE, creerRepere, pointVise } from '../../www/musee/multi/repere.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

function mur() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial());
  m.position.set(0, 1.5, -4);
  m.updateMatrixWorld();
  return m;
}

describe('« Regarde ici »', () => {
  it('trouve le point visé sur le premier objet touché, sinon à 6 m', () => {
    const rayon = new THREE.Raycaster();
    const origine = new THREE.Vector3(0, 1.5, 0);
    const avant = new THREE.Vector3(0, 0, -1);
    expect(pointVise(THREE, rayon, origine, avant, [mur()]).z).toBeCloseTo(-4);
    expect(pointVise(THREE, rayon, origine, avant, []).z).toBeCloseTo(-6);
    expect(pointVise(THREE, rayon, origine, new THREE.Vector3(0, 0, 1), [mur()]).z).toBeCloseTo(6);
  });

  it('montre l’anneau 3 s face à la caméra, puis le cache ; immobile si mouvement réduit', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 4);
    const r = creerRepere(THREE);
    expect(r.objet.visible).toBe(false);
    r.montrer(new THREE.Vector3(0, 1, 0), 1000);
    expect(r.maj(1500, camera)).toBe(true);
    expect(r.objet.material.opacity).toBeCloseTo(1 - 500 / DUREE_REPERE);
    expect(r.maj(1000 + DUREE_REPERE, camera)).toBe(false);
    expect(r.objet.visible).toBe(false);
    const calme = creerRepere(THREE, { calme: true });
    calme.montrer(new THREE.Vector3(0, 1, 0), 0);
    calme.maj(250, camera);
    expect(calme.objet.scale.x).toBeCloseTo(1 + 4.05 * 0.08, 2);
    const scene = new THREE.Scene();
    scene.add(r.objet);
    r.liberer();
    expect(scene.children).toHaveLength(0);
  });

  it('dans le musée partagé : le signe d’un autre et le mien posent l’anneau là où vise la lampe', () => {
    let t = 1000;
    const scene = new THREE.Scene();
    scene.add(mur());
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    camera.position.set(0, 1.62, 2);
    camera.updateMatrixWorld();
    const envoyes = [];
    const lien = {};
    const multi = brancherMulti(
      {
        THREE,
        scene,
        camera,
        doc: document,
        fenetre: { location: { search: '?multi=1' }, innerWidth: 800, innerHeight: 600, addEventListener: () => {}, removeEventListener: () => {} },
        etat: { yaw: 0, pitch: 0 },
        surImage: (f) => (lien.image = f),
      },
      {
        reseau: ({ surMessage }) => {
          lien.surMessage = surMessage;
          return { envoyer: (m) => envoyes.push(m) > 0, fermer: () => {} };
        },
        horloge: () => t,
      },
    );
    const anneau = scene.getObjectByName('regarde-ici');
    lien.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [{ i: 2, nom: 'Luciole d’ambre', v: [1, 1.62, 0, 0, 0, 1] }] });
    lien.surMessage({ t: 'n', n: 2 });
    lien.surMessage({ t: 'e', i: 2, e: 'regarde' });
    lien.image();
    expect(anneau.visible).toBe(true);
    expect(anneau.position.z).toBeCloseTo(-4);
    expect(anneau.position.x).toBeCloseTo(1);
    t += DUREE_REPERE + 10;
    lien.image();
    expect(anneau.visible).toBe(false);
    document.querySelector('[data-emote="regarde"]').click();
    expect(envoyes.at(-1)).toEqual({ t: 'e', e: 'regarde' });
    lien.image();
    expect(anneau.visible).toBe(true);
    expect(anneau.position.x).toBeCloseTo(0);
    document.querySelector('[data-emote="salut"]').click();
    expect(envoyes.at(-1)).toEqual({ t: 'e', e: 'salut' });
    multi.arreter();
    expect(scene.getObjectByName('regarde-ici')).toBeUndefined();
  });
});
