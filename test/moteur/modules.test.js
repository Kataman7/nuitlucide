import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { creerAssise, creerInteractions, creerModules, creerSons, regardVers } from '../../www/musee/moteur/modules.js';

const attendre = () => new Promise((r) => setTimeout(r, 0));

const monter = (options = {}) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const pos = { x: 0, z: 0 };
  const etat = { yaw: 0, pitch: 0, vx: 1, vz: 1 };
  const boites = [];
  const zoneBaie = { id: 'baie', groupe: new THREE.Group() };
  const plan = { places: [{ id: 'baie', x0: -11, x1: 11 }, { id: 'casino', x0: 20, x1: 40 }] };
  const signalerMouvement = vi.fn();
  const surErreur = vi.fn();
  const modules = creerModules({
    scene,
    camera,
    torche: {},
    pos,
    etat,
    boites,
    plan: () => plan,
    zones: () => new Map([['baie', zoneBaie]]),
    signalerMouvement,
    surErreur,
    fenetre: {},
    ...options,
  });
  return { modules, scene, camera, pos, etat, boites, zoneBaie, signalerMouvement, surErreur };
};

describe('les interactions des modules', () => {
  it('donne l’invite la plus proche à portée, et l’oublie quand on la retire', () => {
    const i = creerInteractions();
    const action = () => {};
    expect(i.ajouter({ id: 'banc', position: { x: 2, z: 0 }, rayon: 1.7, libelle: 's’asseoir', action })).toBe('banc');
    i.ajouter({ id: 'borne', position: { x: 1, z: 0 }, rayon: 1.5, action });
    expect(i.ajouter({ id: 'sans-action', position: { x: 0, z: 0 } })).toBeNull();
    expect(i.proche(0.2, 0).id).toBe('borne');
    expect(i.proche(3, 0).id).toBe('banc');
    expect(i.proche(10, 0)).toBeNull();
    expect(i.retirer('borne')).toBe(true);
    expect(i.proche(0.2, 0)).toBeNull();
    expect(i.taille).toBe(1);
  });

  it('vise un point comme la caméra (−z devant)', () => {
    expect(regardVers({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -5 })).toEqual({ yaw: -0, pitch: 0 });
    const r = regardVers({ x: 0, y: 1, z: 0 }, { x: -1, y: 2, z: 0 });
    expect(r.yaw).toBeCloseTo(Math.PI / 2, 12);
    expect(r.pitch).toBeCloseTo(Math.PI / 4, 12);
  });
});

describe('l’assise', () => {
  it('pose le visiteur, bloque sa course, et le relève à sa place debout', () => {
    const pos = { x: 1, z: 2 };
    const etat = { yaw: 0, pitch: 0, vx: 3, vz: 3 };
    const changements = [];
    const a = creerAssise({ pos, etat, surChangement: (v) => changements.push(v) });
    const surQuitter = vi.fn();
    expect(a.prendre({})).toBe(false);
    expect(a.prendre({ position: { x: 5, y: 1.2, z: -3 }, regard: { yaw: 1, pitch: -0.4 }, surQuitter })).toBe(true);
    expect(pos).toEqual({ x: 5, z: -3 });
    expect(etat).toMatchObject({ yaw: 1, pitch: -0.4, vx: 0, vz: 0 });
    expect(a).toMatchObject({ assis: true, hauteur: 1.2 });
    // les deux noms rendent la main
    expect(a.liberer()).toBe(true);
    expect(surQuitter).toHaveBeenCalledOnce();
    expect(pos).toEqual({ x: 1, z: 2 });
    expect(a).toMatchObject({ assis: false, hauteur: null });
    expect(a.rendre()).toBe(false);
    expect(changements).toEqual([true, false]);
  });

  it('donne au module assis ses actions et les boutons du téléphone', () => {
    const a = creerAssise({ pos: { x: 0, z: 0 }, etat: { yaw: 0, pitch: 0 } });
    expect(a.actions).toEqual([]);
    expect(a.action('a')).toBe(false);
    const recus = [];
    a.prendre({
      position: { x: 1, y: 1.3, z: 1 },
      actions: Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, libelle: 'X' })),
      surAction: (id) => {
        recus.push(id);
        return id !== 'ignore';
      },
    });
    expect(a.actions).toHaveLength(7);
    expect(a.action('miser')).toBe(true);
    expect(a.action('ignore')).toBe(false);
    expect(recus).toEqual(['miser', 'ignore']);
    a.prendre({ position: { x: 1, y: 1.3, z: 1 }, surAction: () => {
      throw new Error('panne');
    } });
    expect(a.action('a')).toBe(false);
    a.prendre({ position: { x: 1, y: 1.3, z: 1 }, actions: 'pas une liste' });
    expect(a.actions).toEqual([]);
  });

  it('regarde un point donné, et survit à un module qui plante au lever', () => {
    const pos = { x: 0, z: 0 };
    const etat = { yaw: 0, pitch: 0 };
    const a = creerAssise({ pos, etat });
    a.prendre({ position: { x: 0, y: 1.36, z: 0 }, regard: { x: 0, y: 1.36, z: -2 }, surQuitter: () => {
      throw new Error('panne');
    } });
    expect(etat.yaw).toBeCloseTo(0, 12);
    // une seconde assise relève d'abord de la première
    a.prendre({ position: { x: 3, y: 1.2, z: 0 } });
    expect(a.assis).toBe(true);
    expect(a.rendre()).toBe(true);
    expect(pos).toEqual({ x: 0, z: 0 });
  });
});

describe('le son des modules', () => {
  it('joue une voix si le navigateur sait, et se tait quand on coupe', () => {
    const joue = [];
    class Audio {
      constructor(url) {
        this.url = url;
        joue.push(this);
      }
      play() {
        return Promise.resolve();
      }
    }
    const s = creerSons({ Audio });
    expect(s.actif).toBe(true);
    const a = s.jouer('/voix.mp3', { volume: 3 });
    expect(a).toMatchObject({ url: '/voix.mp3', volume: 1 });
    s.couper();
    expect(s.actif).toBe(false);
    expect(s.jouer('/x.mp3')).toBeNull();
    expect(s.basculer()).toBe(true);
    expect(s.actif).toBe(true);
    expect(s.basculer()).toBe(false);
    expect(creerSons({}).actif).toBe(false);
    expect(creerSons({}).jouer('/x.mp3')).toBeNull();
  });
});

describe('le gestionnaire de modules', () => {
  it('monte un module quand sa zone est vue, lui passe le contexte, puis lui donne chaque image', async () => {
    const { modules, scene, zoneBaie, boites, signalerMouvement } = monter();
    const vus = [];
    const module = {
      nom: 'monde',
      zones: ['hall', 'baie'],
      monter: vi.fn((ctx) => {
        ctx.environnement.ciel(new THREE.Group());
        ctx.zones.racine('baie').add(new THREE.Object3D());
        ctx.collisions.ajouter({ minX: 0, maxX: 1, minZ: 0, maxZ: 1 });
        ctx.interactions.ajouter({ id: 'banc', position: { x: 0, z: 0 }, rayon: 2, libelle: 's’asseoir', action: () => vus.push('assis') });
      }),
      surImage: vi.fn((dt, ctx) => {
        vus.push(ctx.zones.visible('baie'));
      }),
    };
    modules.brancher(module);
    modules.maj(0.016, new Set(['galerie']));
    expect(module.monter).not.toHaveBeenCalled();
    modules.maj(0.016, new Set(['hall']));
    await attendre();
    expect(module.monter).toHaveBeenCalledOnce();
    const ctx = module.monter.mock.calls[0][0];
    expect(ctx).toMatchObject({ scene, calme: false });
    expect(ctx.plan.places).toHaveLength(2);
    expect(scene.children).toHaveLength(1);
    expect(zoneBaie.groupe.children).toHaveLength(1);
    expect(boites).toHaveLength(1);
    expect(ctx.collisions.retirer(boites[0])).toBe(true);
    expect(ctx.collisions.retirer({})).toBe(false);
    expect(ctx.zones.racine('inconnue')).toBeNull();
    expect(ctx.creerCanvas(4, 2)).toBeNull();
    expect(ctx.envoyer(new THREE.Texture())).toBeUndefined();
    await expect(ctx.compiler(new THREE.Object3D())).resolves.toBeUndefined();
    expect(ctx.oeuvres()).toEqual([]);
    expect(ctx.reveiller('x')).toBe(false);
    expect(ctx.torchesAutres.definir([{}])).toBe(0);
    expect(ctx.joueur.cap).toBe(0);
    expect(ctx.joueur.regard).toBe(0);
    modules.maj(0.016, new Set(['hall', 'baie']));
    expect(vus).toEqual([true]);
    // E : l'invite à portée
    expect(modules.invite().id).toBe('banc');
    expect(modules.interagir()).toBe(true);
    expect(vus).toContain('assis');
    expect(modules.modules).toEqual([{ nom: 'monde', etat: 'monte' }]);
    expect(signalerMouvement).not.toHaveBeenCalled();
  });

  it('charge un module à la demande et lui donne sa zone dans le plan', async () => {
    const { modules, signalerMouvement } = monter();
    const casino = { nom: 'casino', zone: 'casino', monter: vi.fn(), surImage: vi.fn(() => true) };
    const charger = vi.fn(async () => ({ default: casino }));
    modules.brancher({ nom: 'casino', zones: ['casino'], charger });
    modules.maj(0.016, new Set(['hall']));
    expect(charger).not.toHaveBeenCalled();
    modules.maj(0.016, new Set(['casino']));
    await attendre();
    await attendre();
    expect(casino.monter).toHaveBeenCalledOnce();
    expect(casino.monter.mock.calls[0][0].plan.zone).toMatchObject({ id: 'casino', x0: 20 });
    // une image qui bouge garde le rendu à pleine cadence
    modules.maj(0.016, new Set(['casino']));
    expect(signalerMouvement).toHaveBeenCalled();
    // une fabrique (export par défaut) est appelée
    const fabrique = vi.fn(() => ({ nom: 'f', monter: vi.fn() }));
    modules.brancher({ nom: 'f', charger: async () => ({ default: fabrique }) });
    modules.maj(0.016, new Set());
    await attendre();
    await attendre();
    expect(fabrique).toHaveBeenCalledOnce();
  });

  it('écarte un module en panne sans casser les autres', async () => {
    const { modules, surErreur } = monter();
    const sain = { nom: 'sain', monter: vi.fn(), surImage: vi.fn() };
    modules.brancher({ nom: 'casse', monter: () => Promise.reject(new Error('montage')) });
    modules.brancher({ nom: 'image', monter: () => {}, surImage: () => {
      throw new Error('image');
    } });
    modules.brancher({ nom: 'introuvable', charger: async () => ({ default: null }) });
    modules.brancher(sain);
    modules.brancher(null);
    modules.maj(0.016, new Set());
    await attendre();
    await attendre();
    modules.maj(0.016, new Set());
    modules.maj(0.016, new Set());
    expect(surErreur.mock.calls.map(([nom]) => nom).sort()).toEqual(['casse', 'image', 'introuvable']);
    expect(sain.surImage).toHaveBeenCalledTimes(2);
    expect(modules.modules.find((m) => m.nom === 'sain').etat).toBe('monte');
  });

  it('assis, pas d’invite ; au démontage, le visiteur se relève et chaque module se démonte', async () => {
    const { modules, pos } = monter();
    const demonter = vi.fn();
    const module = { nom: 'm', monter: (ctx) => ctx.interactions.ajouter({ id: 'i', position: { x: 0, z: 0 }, action: () => {} }), demonter };
    modules.brancher(module);
    modules.maj(0.016, new Set());
    await attendre();
    modules.assise.prendre({ position: { x: 4, y: 1.2, z: 4 } });
    expect(modules.invite()).toBeNull();
    expect(modules.interagir()).toBe(false);
    modules.demonter();
    expect(pos).toEqual({ x: 0, z: 0 });
    expect(demonter).toHaveBeenCalledOnce();
    expect(modules.modules[0].etat).toBe('demonte');
  });
});

describe('les signes de la manette', () => {
  it('vont aux modules abonnés, et plus après désabonnement', async () => {
    const { modules } = monter();
    const vus = [];
    let desabonner = null;
    modules.brancher({ nom: 'multi', monter: (ctx) => {
      desabonner = ctx.entrees.surSigne((n) => vus.push(n));
      ctx.entrees.surSigne(() => {
        throw new Error('abonné en panne');
      });
    } });
    modules.maj(0.016, new Set());
    await attendre();
    expect(modules.signe(2)).toBe(2);
    expect(vus).toEqual([2]);
    desabonner();
    modules.signe(3);
    expect(vus).toEqual([2]);
  });
});

describe('le ciel des modules', () => {
  it('passe par le moteur quand il sait le préparer, sinon va droit dans la scène', async () => {
    const ajouterCiel = vi.fn();
    const { modules } = monter({ ajouterCiel });
    let ctx = null;
    modules.brancher({ nom: 'monde', monter: (c) => (ctx = c) });
    modules.maj(0.016, new Set());
    await attendre();
    const ciel = new THREE.Group();
    ctx.environnement.ciel(ciel);
    expect(ajouterCiel).toHaveBeenCalledWith(ciel);
  });
});

describe('les voix des modules', () => {
  it('passent par la file du musée quand elle existe, sinon rien', async () => {
    const dire = vi.fn(() => 'promesse');
    const { modules } = monter({ dire });
    let ctx = null;
    modules.brancher({ nom: 'casino', monter: (c) => (ctx = c) });
    modules.maj(0.016, new Set());
    await attendre();
    expect(ctx.sons.dire('/croupier.mp3', { priorite: 'croupier' })).toBe('promesse');
    expect(dire).toHaveBeenCalledWith('/croupier.mp3', { priorite: 'croupier' });
    const sans = monter();
    expect(sans.modules.sons.dire('/x.mp3')).toBeNull();
  });
});

describe('la manette des modules', () => {
  it('un module pose sa manette ; ses boutons lui reviennent ; elle s’efface au lever', async () => {
    const { modules } = monter();
    let ctx = null;
    modules.brancher({ nom: 'monde', monter: (c) => (ctx = c) });
    modules.maj(0.016, new Set());
    await attendre();
    expect(modules.manetteModule).toBeNull();
    const recus = [];
    const v0 = modules.versionManette;
    ctx.manette.contexte({ mode: 'banc', titre: 'Banc', actions: [{ id: 'se-lever', libelle: 'Se lever' }, { id: 'x', libelle: 'X', style: 'principal' }], surAction: (id, appui) => recus.push([id, appui]) });
    expect(modules.versionManette).toBe(v0 + 1);
    expect(modules.manetteModule).toEqual({ mode: 'banc', titre: 'Banc', actions: [{ id: 'se-lever', libelle: 'Se lever' }, { id: 'x', libelle: 'X', style: 'principal' }] });
    expect(modules.actionManette('se-lever', true)).toBe(true);
    expect(modules.actionManette('lampe', true)).toBe(false);
    expect(recus).toEqual([['se-lever', true]]);
    // assis puis relevé : retour au mode libre
    modules.assise.prendre({ position: { x: 0, y: 1.2, z: 0 } });
    expect(modules.manetteModule).not.toBeNull();
    modules.assise.rendre();
    expect(modules.manetteModule).toBeNull();
    // un contexte sans mode, ou un module en panne, ne casse rien
    ctx.manette.contexte({ titre: 'sans mode' });
    expect(modules.manetteModule).toBeNull();
    ctx.manette.contexte({ mode: 'borne', actions: 'x', surAction: () => {
      throw new Error('panne');
    } });
    expect(modules.manetteModule.actions).toEqual([]);
    ctx.manette.contexte({ mode: 'borne', actions: [{ id: 'ok', libelle: 'Ok' }], surAction: () => {
      throw new Error('panne');
    } });
    expect(modules.actionManette('ok', true)).toBe(true);
    ctx.manette.libre();
    expect(modules.manetteModule).toBeNull();
  });
});
