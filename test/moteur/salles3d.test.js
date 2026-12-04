import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { construireMusee } from '../../www/musee/moteur/hall.js';
import { GALERIE } from '../../www/musee/moteur/plan.js';
import {
  abscissesDuFond,
  boitePorte,
  cartesDesEditions,
  chargeurDiffere,
  construireSalles,
  OUVERTURE_MIN,
  ouvertureApparente,
  texturesDessinees,
  VERRIERES_GALERIE,
  zonesVisibles,
} from '../../www/musee/moteur/salles3d.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

const SALLES = [
  { id: 'hall', ordre: 0, nom: 'Hall' },
  { id: 'espace', ordre: 1, nom: 'Espace' },
  { id: 'climat', ordre: 2, nom: 'Climat' },
  { id: 'guide', ordre: 3, nom: 'Guide' },
  { id: 'nuit-info', ordre: 4, nom: '20 ans' },
];
const FICHES = [
  { id: 'film-trou-noir-2036', salle: 'espace', titre: 'Trou noir', visuel: '/assets/oeuvres/film-trou-noir-2036' },
  { id: 'a', salle: 'espace', titre: 'A', visuel: '/assets/a' },
  { id: 'b', salle: 'climat', titre: 'B', visuel: '/assets/b.webp' },
];

const monter = (fabriques = {}) => {
  const monde = construireMusee({ torche: creerTorche(), doc: null });
  const salles = construireSalles({ salles: SALLES, fiches: FICHES, kit: monde.kit, hall: monde.racine, boites: monde.boites, murs: monde.murs, fabriques, editions: () => [{ annee: 2007, participants: 202 }] });
  return { monde, salles };
};

describe('les salles autour du hall', () => {
  it('crée une zone par salle, la galerie et le hall, sans rien construire tout de suite', () => {
    const { salles, monde } = monter();
    expect([...salles.zones.keys()].sort()).toEqual(['climat', 'espace', 'galerie', 'guide', 'hall', 'nuit-info']);
    expect(salles.zones.get('hall').groupe).toBe(monde.racine);
    expect(salles.zones.get('espace').groupe.children).toHaveLength(0);
    // les murs du plan sont déjà des obstacles
    expect(salles.boites).toBe(monde.boites);
    expect(monde.boites.length).toBeGreaterThan(salles.plan.murs.length);
  });

  it('construit une salle à la demande : coque, porte et enseigne, œuvres, borne, une seule fois', () => {
    const borne = vi.fn((def) => ({ groupe: new THREE.Group(), centre: new THREE.Vector3(), ...def }));
    const carte = vi.fn((e) => Object.assign(new THREE.Group(), { name: `carte:${e.annee}` }));
    const { salles } = monter({ borne, carte });
    const n = salles.boites.length;
    for (const z of salles.zones.values()) salles.construire(z);
    salles.construire(salles.zones.get('espace'));
    expect(salles.oeuvres.map((o) => o.oeuvre.id).sort()).toEqual(['a', 'b', 'film-trou-noir-2036']);
    // l'objet en volume est sur un socle (obstacle), les tableaux non
    expect(salles.boites.length).toBeGreaterThan(n);
    expect(borne).toHaveBeenCalledWith(expect.objectContaining({ salle: 'guide', titre: 'Parler au guide' }));
    expect(salles.bornes).toHaveLength(1);
    // la salle des 20 ans : vingt cartes, les données d'une édition quand on les a
    expect(carte).toHaveBeenCalledTimes(20);
    expect(carte.mock.calls[0][0]).toEqual({ annee: 2007, participants: 202 });
    expect(carte.mock.calls[19][0]).toEqual({ annee: 2026 });
    expect(salles.zones.get('galerie').groupe.children.length).toBeGreaterThan(0);
    expect(salles.zoneDe(0, (GALERIE.z0 + GALERIE.z1) / 2)).toBe('galerie');
  });

  it('ouvre la baie sur la salle des 20 ans, et la construit sans porte en double', () => {
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const avec = [...SALLES, { id: 'baie', nom: 'La baie', ordre: 10 }];
    const salles = construireSalles({ salles: avec, fiches: FICHES, kit: monde.kit, hall: monde.racine, boites: monde.boites, murs: monde.murs });
    const baie = salles.zones.get('baie');
    expect(baie.portails.map((p) => p.vers)).toEqual(['nuit-info']);
    expect(salles.zones.get('nuit-info').portails.map((p) => p.vers)).toContain('baie');
    expect(salles.zones.get('galerie').portails.map((p) => p.vers)).not.toContain('baie');
    salles.construire(baie);
    expect(baie.groupe.children.length).toBeGreaterThan(1);
    // la vitre au nord : du verre, pas un mur
    const verre = baie.groupe.getObjectByName('vitre');
    expect(verre.material).toBe(monde.kit.verre);
    expect(verre.userData.coque).toBe(true);
  });

  it('perce la voûte de la galerie de verrières en verre, ouvertes sur le ciel', () => {
    const { salles } = monter();
    const galerie = salles.zones.get('galerie');
    salles.construire(galerie);
    const verre = galerie.groupe.getObjectByName('verrieres-galerie');
    expect(verre.material.transparent).toBe(true);
    expect(verre.renderOrder).toBe(7);
    verre.geometry.computeBoundingBox();
    expect(verre.geometry.boundingBox.max.y).toBeCloseTo(GALERIE.hauteur + VERRIERES_GALERIE.puits - 0.02, 6);
    // le plafond n'a plus de surface sous la première verrière
    const plafond = galerie.groupe.children[0].children.find((m) => m.isMesh && m.position.y === GALERIE.hauteur);
    plafond.updateMatrixWorld(true);
    const rayon = new THREE.Raycaster(new THREE.Vector3(0, 1, GALERIE.z1 - 7), new THREE.Vector3(0, 1, 0));
    expect(rayon.intersectObject(plafond)).toHaveLength(0);
    rayon.set(new THREE.Vector3(0, 1, GALERIE.z1 - 1), new THREE.Vector3(0, 1, 0));
    expect(rayon.intersectObject(plafond)).toHaveLength(1);
  });

  it('ouvre l’aile du casino sur la salle de la machine, enseigne tournée vers elle', () => {
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const avec = [...SALLES, { id: 'machine', nom: 'Machine', ordre: 5 }, { id: 'casino', nom: 'Casino', ordre: 11 }];
    const salles = construireSalles({ salles: avec, fiches: FICHES, kit: monde.kit, hall: monde.racine, boites: monde.boites, murs: monde.murs });
    const casino = salles.zones.get('casino');
    expect(casino.portails.map((p) => p.vers)).toEqual(['machine']);
    expect(salles.zones.get('machine').portails.map((p) => p.vers)).toContain('casino');
    salles.construire(casino);
    expect(casino.groupe.children.length).toBeGreaterThan(1);
  });

  it('écarte les plaques du mur du fond de la porte de la baie', () => {
    const s = { x0: -8, x1: 8 };
    const sans = abscissesDuFond(s, 8);
    expect(sans[0]).toBeCloseTo(-6.6, 6);
    expect(sans[7]).toBeCloseTo(6.6, 6);
    const avec = abscissesDuFond({ ...s, portesFond: [{ x: 0, largeur: 2.6 }] }, 8);
    expect(avec).toHaveLength(8);
    // aucune plaque (1,1 m de large) devant la porte (2,6 m)
    for (const x of avec) expect(Math.abs(x) - 0.55).toBeGreaterThanOrEqual(1.3);
    expect(abscissesDuFond({ ...s, portesFond: [{ x: 0, largeur: 2.6 }] }, 3)).toHaveLength(3);
    expect(abscissesDuFond(s, 1)).toEqual([0]);
  });

  it('dispose les cartes des éditions sur trois murs, face à la salle', () => {
    const s = { x0: -8, x1: 8, z0: -73, z1: -57 };
    const g = cartesDesEditions(s, [], (e) => Object.assign(new THREE.Group(), { userData: { annee: e.annee } }));
    expect(g.children).toHaveLength(20);
    for (const c of g.children) {
      expect(c.position.x).toBeGreaterThanOrEqual(s.x0);
      expect(c.position.x).toBeLessThanOrEqual(s.x1);
      expect(c.position.z).toBeGreaterThanOrEqual(s.z0);
    }
  });

  it('ne voit une salle que par une porte dans le champ, assez proche et pas trop de biais', () => {
    const { salles } = monter();
    const tout = () => true;
    const pres = () => 5;
    // depuis le hall : la galerie, puis les salles par la galerie
    const v = zonesVisibles(salles.zones, 'hall', tout, pres);
    expect(v.has('galerie')).toBe(true);
    expect(v.has('espace')).toBe(true);
    // rien dans le champ : seulement la zone courante
    expect([...zonesVisibles(salles.zones, 'hall', () => false, pres)]).toEqual(['hall']);
    // trop loin
    expect([...zonesVisibles(salles.zones, 'hall', tout, () => 100)]).toEqual(['hall']);
    // vue de trop biais
    expect([...zonesVisibles(salles.zones, 'hall', tout, pres, 42, () => OUVERTURE_MIN / 2)]).toEqual(['hall']);
    expect(zonesVisibles(salles.zones, null, tout, pres).size).toBe(0);
  });

  it('mesure la taille apparente d’une porte : de face et proche, grande ; de biais ou loin, petite', () => {
    const porte = boitePorte({ x: -3, z: -15, axe: 'z', largeur: 2.6 });
    const deFace = ouvertureApparente(porte, { x: 0, z: -15 });
    const deBiais = ouvertureApparente(porte, { x: -2.5, z: -40 });
    expect(deFace).toBeGreaterThan(0.5);
    expect(deBiais).toBeLessThan(OUVERTURE_MIN);
    const porteNord = boitePorte({ x: 0, z: -57, axe: 'x', largeur: 2.6 });
    expect(ouvertureApparente(porteNord, { x: 0, z: -50 })).toBeGreaterThan(ouvertureApparente(porteNord, { x: 0, z: -20 }));
  });

  it('envoie au GPU, par la file, les textures dessinées d’une salle à sa construction', () => {
    const { salles, monde } = monter();
    const envoyees = [];
    monde.kit.envoyer = (t) => envoyees.push(t);
    // sans canvas en Node : on pose une texture dessinée sur une matière de la salle
    const z = salles.zones.get('espace');
    const tex = new THREE.Texture({ width: 8, height: 8 });
    z.groupe.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: tex })));
    z.groupe.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: tex, emissiveMap: null })));
    salles.construire(z);
    expect(envoyees).toEqual([tex]);
    expect(texturesDessinees(new THREE.Group())).toEqual([]);
  });

  it('charge une image hors de la boucle puis l’envoie au GPU par la file', () => {
    const renderer = { initTexture: vi.fn() };
    const travaux = [];
    const file = { ajouter: vi.fn((_type, fn) => travaux.push(fn)) };
    let rappel = null;
    const chargeur = { load: vi.fn((_url, ok) => (rappel = ok)) };
    const t = chargeurDiffere(renderer, file, { chargeur })('/assets/x-800.webp');
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(t.image).toBeFalsy();
    const img = { width: 800, height: 600 };
    rappel(img);
    expect(file.ajouter).toHaveBeenCalledWith('texture', expect.any(Function));
    expect(renderer.initTexture).not.toHaveBeenCalled();
    travaux[0]();
    expect(t.image).toBe(img);
    expect(renderer.initTexture).toHaveBeenCalledWith(t);
  });
});
