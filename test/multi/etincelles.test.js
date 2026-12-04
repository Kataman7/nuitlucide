// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { DUREE_GERBE, GERBES_MAX, PAR_GERBE, creerEtincelles } from '../../www/musee/multi/etincelles.js';
import { brancherMulti } from '../../www/musee/multi/multi.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('gerbes d’étincelles', () => {
  it('écrit départ et vitesse d’une gerbe, la fait briller 1,6 s, puis la cache', () => {
    const e = creerEtincelles(THREE);
    expect(e.objet.visible).toBe(true);
    expect(e.maj(0)).toBe(false);
    e.eclater({ x: 1, y: 2, z: 3 }, 10);
    const depart = e.objet.geometry.attributes.aDepart.array;
    expect([...depart.slice(0, 4)]).toEqual([1, 2, 3, 10]);
    expect(e.objet.geometry.attributes.aVitesse.array[1]).toBeGreaterThan(0.5);
    expect(e.maj(10.5)).toBe(true);
    expect(e.objet.material.uniforms.uTemps.value).toBe(10.5);
    expect(e.maj(10 + DUREE_GERBE + 0.01)).toBe(false);
  });

  it('réutilise ses emplacements en boucle ; en mouvement réduit, les étincelles montent à peine', () => {
    const e = creerEtincelles(THREE, { calme: true });
    for (let k = 0; k <= GERBES_MAX; k++) e.eclater({ x: k, y: 0, z: 0 }, k);
    const depart = e.objet.geometry.attributes.aDepart.array;
    expect(depart[0]).toBe(GERBES_MAX); // la 5e gerbe a repris la place de la 1re
    expect(depart[PAR_GERBE * 4]).toBe(1);
    const vitesse = e.objet.geometry.attributes.aVitesse.array;
    expect([vitesse[0], vitesse[1], vitesse[2]]).toEqual([0, Math.fround(0.15), 0]);
    const scene = new THREE.Scene();
    scene.add(e.objet);
    e.liberer();
    expect(scene.children).toHaveLength(0);
  });

  it('dans le musée partagé : « Bravo ! » d’une luciole et réveil commun lancent une gerbe', () => {
    let t = 2000;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const lien = {};
    brancherMulti(
      {
        THREE,
        scene,
        camera,
        doc: document,
        fenetre: { location: { search: '?multi=1' }, innerWidth: 800, innerHeight: 600, addEventListener: () => {}, removeEventListener: () => {} },
        oeuvres: [{ oeuvre: { id: 'trou-noir', titre: 'Trou noir' }, centre: new THREE.Vector3(5, 1.8, 0), rayon: 0.5 }],
        surImage: (f) => (lien.image = f),
      },
      {
        reseau: ({ surMessage }) => {
          lien.surMessage = surMessage;
          return { envoyer: () => true, fermer: () => {} };
        },
        horloge: () => t,
        ajouterJeton: () => {},
        debloquerSucces: () => {},
      },
    );
    const points = scene.getObjectByName('etincelles');
    const depart = points.geometry.attributes.aDepart.array;
    lien.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [{ i: 2, nom: 'Luciole d’ambre', v: [1, 1.62, 0, 0, 0, 1] }] });
    lien.surMessage({ t: 'e', i: 2, e: 'bravo' });
    expect([depart[0], depart[1], depart[3]]).toEqual([1, Math.fround(1.92), 2]);
    lien.image();
    expect(points.visible).toBe(true);
    lien.surMessage({ t: 'commun', o: 'trou-noir', i: [1, 2] });
    expect(depart[PAR_GERBE * 4]).toBe(5);
  });
});
