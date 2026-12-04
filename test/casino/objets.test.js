// @vitest-environment happy-dom
// Les objets de l'atelier 3D, avec des GLB synthétiques de même structure (nœuds nommés, atlas commun,
// feutre sans UV, positions quantifiées comme celles de gltfpack).
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { creerModuleCasino } from '../../www/musee/casino/casino.js';
import { creerCroupier, OUVERTURE } from '../../www/musee/casino/croupier3d.js';
import { disposition } from '../../www/musee/casino/disposition.js';
import { atlasDe, boiteFeutre, chargerObjets, entreesCasino, feutreDe, geometrieDe, materiauCuit, PIECES } from '../../www/musee/casino/objets.js';
import { bandes } from '../../www/musee/casino/rouleaux.js';
import { creerSalle } from '../../www/musee/casino/salle3d.js';
import { fauxCanvas, fauxCtx, MUSEE } from './aides.js';

const atlas = new THREE.Texture();
const matiere = (nom, map = atlas) => Object.assign(new THREE.MeshStandardMaterial({ map }), { name: nom });
const boite = (l, h, p, nom = 'atlas') => new THREE.Mesh(new THREE.BoxGeometry(l, h, p), matiere(nom, nom === 'atlas' ? atlas : null));

// un maillage aux positions quantifiées (Int16 normalisées) sous un groupe de déquantification, comme gltfpack
function quantifie(l, h, p) {
  const g = new THREE.BoxGeometry(l, h, p);
  const pos = g.attributes.position;
  const q = new Int16Array(pos.count * 3);
  for (let i = 0; i < pos.count * 3; i += 1) q[i] = Math.round((pos.array[i] / 2) * 32767);
  g.setAttribute('position', new THREE.BufferAttribute(q, 3, true));
  const m = new THREE.Mesh(g, matiere('atlas'));
  const groupe = new THREE.Group();
  groupe.scale.setScalar(2);
  groupe.add(m);
  return groupe;
}

function noeud(nom, x = 0, y = 0, z = 0, ...enfants) {
  const o = new THREE.Object3D();
  o.name = nom;
  o.position.set(x, y, z);
  o.add(...enfants);
  return o;
}

function machine() {
  const s = new THREE.Group();
  s.add(noeud('corps', 0, 0, 0, quantifie(0.7, 1.7, 0.6), noeud('bouton', 0.17, 0.98, 0.335, boite(0.05, 0.02, 0.05)), noeud('fenetre_1', -0.19, 1.15, 0.185), noeud('fenetre_2', 0, 1.15, 0.185), noeud('fenetre_3', 0.19, 1.15, 0.185), noeud('levier', 0.39, 1.02, 0.02, boite(0.03, 0.4, 0.03))));
  return s;
}
function table(nom, l, p) {
  const s = new THREE.Group();
  const feutre = new THREE.Mesh(new THREE.PlaneGeometry(l, p).rotateX(-Math.PI / 2).translate(0, 0.9, 0), matiere('feutre', null));
  feutre.geometry.deleteAttribute('uv');
  s.add(noeud(nom, 0, 0, 0, boite(l + 0.1, 0.1, p + 0.1), feutre));
  return s;
}
function croupier() {
  const s = new THREE.Group();
  const yeux = boite(0.05, 0.02, 0.02, 'yeux');
  const tete = noeud('tete', 0, 1.455, 0, noeud('machoire', 0, 0.05, -0.035, boite(0.1, 0.04, 0.1)), noeud('yeux', 0, 0.13, 0.085, yeux), boite(0.2, 0.25, 0.2));
  s.add(noeud('corps', 0, 0, 0, noeud('bras_droit', 0.27, 1.27, 0, boite(0.08, 0.4, 0.08)), tete, boite(0.5, 1.4, 0.3)));
  return s;
}
const OBJETS = () => ({ machine: machine(), table_blackjack: table('table_blackjack', 2.08, 1.04), table_poker: table('table_poker', 2.26, 1.16), tabouret: (() => { const s = new THREE.Group(); s.add(noeud('tabouret', 0, 0, 0, boite(0.42, 0.75, 0.42))); return s; })(), croupier: croupier() });

describe('outils des objets', () => {
  it('matière cuite : ombrage par la normale, programme commun', () => {
    const m = materiauCuit(atlas);
    const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    m.onBeforeCompile(shader);
    expect(shader.vertexShader).toMatch(/vNormaleCuite = normalize\(mat3\(modelMatrix\) \* mat3\(instanceMatrix\)/);
    expect(shader.fragmentShader).toMatch(/diffuseColor\.rgb \*=/);
    expect(m.customProgramCacheKey()).toBe('casino-cuit');
  });
  it('géométrie d’un GLB : déquantifiée, sans feutre ni yeux, sous-arbres exclus', () => {
    const m = machine();
    const tout = geometrieDe(m);
    tout.computeBoundingBox();
    // la boîte quantifiée retrouve sa vraie taille (1,7 m de haut)
    expect(tout.boundingBox.max.y).toBeCloseTo(1.22, 1);
    const sansLevier = geometrieDe(m, null, m, ['levier']);
    expect(sansLevier.attributes.position.count).toBeLessThan(tout.attributes.position.count);
    // le levier, dans le repère de son pivot
    const levier = geometrieDe(m, 'levier', m.getObjectByName('levier'));
    levier.computeBoundingBox();
    expect(levier.boundingBox.min.y).toBeCloseTo(-0.2);
    expect(geometrieDe(m, 'inconnu')).toBeNull();
    expect(geometrieDe(new THREE.Group())).toBeNull();
    const c = croupier();
    expect(geometrieDe(c).attributes.uv).toBeTruthy();
  });
  it('feutre : UV recalculées dans la bonne moitié du tapis ; boîte du feutre', () => {
    const bj = feutreDe(table('table_blackjack', 2.08, 1.04), 'blackjack');
    const v = [...bj.attributes.uv.array].filter((_, i) => i % 2 === 1);
    expect(Math.min(...v)).toBeCloseTo(0.5);
    expect(Math.max(...v)).toBeCloseTo(1);
    const pk = feutreDe(table('table_poker', 2.26, 1.16), 'poker');
    const w = [...pk.attributes.uv.array].filter((_, i) => i % 2 === 1);
    expect(Math.max(...w)).toBeCloseTo(0.5);
    expect(feutreDe(machine(), 'poker')).toBeNull();
    expect(boiteFeutre(table('table_poker', 2.26, 1.16)).min.z).toBeCloseTo(-0.58);
    expect(boiteFeutre(machine())).toBeNull();
  });
  it('atlas commun, chargement en parallèle, une pièce en échec vaut null', async () => {
    expect(atlasDe([new THREE.Group(), machine()])).toBe(atlas);
    expect(atlasDe([new THREE.Group()])).toBeNull();
    const entrees = Object.fromEntries(PIECES.map((p) => [p, { glb: `/${p}.glb` }]));
    const o = await chargerObjets(entrees, async (url) => {
      if (url === '/tabouret.glb') throw new Error('perdu');
      return url === '/croupier.glb' ? croupier() : { scene: machine() };
    });
    expect(o.tabouret).toBeNull();
    expect(o.croupier.getObjectByName('tete')).toBeTruthy();
    expect(o.machine.getObjectByName('levier')).toBeTruthy();
    expect((await chargerObjets({}, async () => null)).machine).toBeNull();
  });
  it('lit la clé casino d’un manifeste (objet, promesse, adresse), ou rien', async () => {
    expect(await entreesCasino({ casino: { a: 1 } })).toEqual({ a: 1 });
    expect(await entreesCasino(Promise.resolve(null))).toBeNull();
    expect(await entreesCasino('/m.json', async () => ({ json: async () => ({ casino: { b: 2 } }) }))).toEqual({ b: 2 });
    expect(await entreesCasino('/m.json', async () => { throw new Error('réseau'); })).toBeNull();
  });
});

describe('la salle adopte les objets de l’atelier', () => {
  const salle = () => creerSalle({ disposition: disposition(), salles: MUSEE.salles, bandes: bandes(MUSEE.salles), creerCanvas: fauxCanvas });
  it('rien sans atlas ou sans machine', async () => {
    expect(await salle().adopterObjets({ machine: null, croupier: croupier() })).toBeNull();
    expect(await salle().adopterObjets({ machine: new THREE.Group() })).toBeNull();
  });
  it('prépare à part, par étapes, puis échange : décor, rouleaux calés sur les fenêtres, levier, plaques', async () => {
    const s = salle();
    s.poserRouleau(0, 1, 1.25);
    s.eclairer(0, 1);
    const anciens = s.rouleaux;
    let souffles = 0;
    const r = await s.adopterObjets(OBJETS(), async () => {
      souffles += 1;
    });
    // une respiration entre chaque pièce : machines, blackjack, poker, tabourets, automates, fusion
    expect(souffles).toBe(5);
    expect(r.groupe.parent).toBeNull();
    expect(s.decor.visible).toBe(true);
    expect(r.activer()).toBe(true);
    expect(s.decor.visible).toBe(false);
    expect(s.rouleaux).not.toBe(anciens);
    expect(r.groupe.parent).toBe(s.racine);
    expect(r.groupe.getObjectByName('casino-objets-decor')).toBeTruthy();
    // le rouleau du milieu de la machine 1 garde son angle, à la place de la fenêtre 2
    const m = new THREE.Matrix4();
    s.rouleaux[1].getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.y).toBeCloseTo(1.15);
    expect(new THREE.Euler().setFromRotationMatrix(m).x).toBeCloseTo(1.25);
    s.poserLevier(2, -0.5);
    s.jeter();
  });
  it('sans tables ni tabouret ni croupier, la machine suffit', async () => {
    const s = salle();
    const r = await s.adopterObjets({ machine: machine() });
    expect(r.activer()).toBe(true);
  });
});

describe('le décor de repli, construit à la demande', () => {
  it('sans décor au départ, construit une seule fois si les objets manquent', () => {
    const s = creerSalle({ disposition: disposition(), salles: MUSEE.salles, bandes: bandes(MUSEE.salles), creerCanvas: fauxCanvas, avecDecor: false });
    expect(s.decor.geometry.attributes.position).toBeUndefined();
    expect(s.construireDecor()).toBe(true);
    expect(s.decor.geometry.attributes.position.count).toBeGreaterThan(1000);
    expect(s.construireDecor()).toBe(false);
  });
});

describe('le croupier de l’atelier', () => {
  it('adopte le modèle : la mâchoire s’ouvre vers −x, les yeux s’allument en parlant', () => {
    const c = creerCroupier({ x: 0, z: 0 });
    expect(c.adopter(new THREE.Group())).toBeNull();
    const a = c.adopter(croupier());
    expect(c.modele).toBe(false);
    a.activer();
    expect(c.modele).toBe(true);
    for (let i = 0; i < 30; i += 1) c.maj(1 / 30, i / 30, 1);
    const machoire = a.objet.getObjectByName('machoire');
    expect(machoire.rotation.x).toBeCloseTo(-OUVERTURE, 2);
    const yeux = a.objet.getObjectByName('yeux').children[0].material;
    expect(yeux.color.r).toBeGreaterThan(1);
    c.distribuer();
    c.maj(0.2, 1, 0);
    expect(a.objet.getObjectByName('bras_droit').rotation.x).toBeLessThan(0);
  });
});

describe('le module charge les objets après coup', () => {
  async function monter(options = {}) {
    const module = creerModuleCasino({
      manifesteVoix: null,
      chargerMusee: async () => MUSEE,
      reseau: false,
      style: null,
      chargeurObjets: async () => async (url) => ({ scene: OBJETS()[url.slice(1, -4)] }),
      ...options,
    });
    const compiler = vi.fn(async () => {});
    const envoyer = vi.fn();
    const ctx = { ...fauxCtx(THREE, document), renderer: {}, compiler, envoyer, manifeste: Promise.resolve({ casino: Object.fromEntries(PIECES.map((p) => [p, { glb: `/${p}.glb` }])) }) };
    const c = await module.monter(ctx);
    return { module, ctx, c, compiler, envoyer };
  }
  it('charge, envoie, compile, puis échange les formes de repli', async () => {
    const { module, c, compiler, envoyer } = await monter();
    expect(await c.objets).toBe(true);
    expect(c.croupier.modele).toBe(true);
    expect(c.salle.decor.visible).toBe(false);
    expect(compiler).toHaveBeenCalledTimes(2);
    expect(envoyer).toHaveBeenCalledWith(atlas);
    module.demonter();
  });
  it('sans renderer, sans chargeur ou sans entrée casino : les formes de repli restent', async () => {
    const sans = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const c = await sans.monter(fauxCtx(THREE, document));
    expect(await c.objets).toBe(false);
    const { c: d } = await monter({ chargeurObjets: null });
    expect(await d.objets).toBe(false);
    // le manifeste du moteur suffit : l'adresse de secours n'est pas lue
    const { c: e } = await monter({ manifesteObjets: null });
    expect(await e.objets).toBe(true);
    expect(e.salle.decor.visible).toBe(false);
  });
  it('la salle reste cachée jusqu’aux objets ; en cas d’échec, le décor de repli la montre', async () => {
    const { c } = await monter();
    expect(c.groupe.visible).toBe(false);
    expect(c.salle.decor.geometry.attributes.position).toBeUndefined();
    expect(await c.objets).toBe(true);
    expect(c.groupe.visible).toBe(true);
    // le chargeur échoue : décor de repli
    const { c: d } = await monter({ chargeurObjets: async () => async () => { throw new Error('réseau'); } });
    expect(await d.objets).toBe(false);
    expect(d.groupe.visible).toBe(true);
    expect(d.salle.decor.geometry.attributes.position.count).toBeGreaterThan(1000);
  });
  it('démonté pendant le chargement : rien n’est échangé', async () => {
    const { module, c } = await monter();
    module.demonter();
    expect(await c.objets).toBe(false);
  });
});
