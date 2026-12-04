// @vitest-environment happy-dom
// Tests de www/musee/monde/monde.js et mobilier.js : le module branché sur un faux ctx de l'API des modules.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { creerBancs, creerBorneSouvenir, creerMurSouvenirs, geometrieBanc } from '../../www/musee/monde/mobilier.js';
import { ACTIONS_BORNE, CIEL_ATELIER, PHASES, lireEssais, chargerCiel, chargerImagesTerre, chargerTexturesMonde, chaufferHorsChamp, TEXTURES_TERRE, creerModuleMonde, envoyerTextures, poser, TOTAL_SOUVENIRS } from '../../www/musee/monde/monde.js';
import { RAYON_TERRE } from '../../www/musee/monde/orbite.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

const reponse = (corps, ok = true) => ({ ok, status: ok ? 200 : 404, json: async () => corps });
const ETAPES = [{ id: 'domaine', question: 'Dans quel domaine ?', choix: [{ id: 'ocean', libelle: 'Les océans' }] }];

// faux fetch : routes connues de l'API
function fauxFetch({ choix = { etapes: ETAPES }, souvenirs = [] } = {}) {
  return vi.fn(async (url, options) => {
    if (url === '/api/voix') return reponse({ sons: [] });
    if (url === '/api/souvenirs-futur/choix') return choix ? reponse(choix) : reponse({}, false);
    if (url === '/api/souvenirs-futur' && options?.method === 'POST') return reponse({ souvenir: { id: 'n', titre: 'Neuf' } });
    if (url === '/api/souvenirs-futur') return reponse({ souvenirs });
    return reponse({}, false);
  });
}

// faux ctx de l'API des modules (coordination.md)
function fauxCtx() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.05, 90);
  camera.position.set(0, 1.62, 0);
  const racines = { baie: new THREE.Group(), galerie: new THREE.Group(), hall: new THREE.Group() };
  const interactions = new Map();
  const ui = document.createElement('div');
  document.body.append(ui);
  return {
    scene,
    camera,
    torche: creerTorche(),
    plan: { places: [{ id: 'baie', x0: -11, x1: 11, z0: -93, z1: -73, hauteur: 8 }] },
    ui,
    joueur: { position: camera.position },
    sons: { actif: false },
    calme: false,
    racines,
    interactions: { ajouter: vi.fn((i) => interactions.set(i.id, i)), retirer: vi.fn((id) => interactions.delete(id)), liste: interactions },
    assise: {
      prendre: vi.fn(function (o) {
        this.courante = o;
      }),
      rendre: vi.fn(function () {
        const o = this.courante;
        this.courante = null;
        o?.surQuitter?.();
      }),
    },
    zones: { racine: (id) => racines[id], visible: vi.fn(() => true) },
    environnement: { ciel: vi.fn((objet) => scene.add(objet)) },
    collisions: { ajouter: vi.fn() },
  };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));

describe('mobilier', () => {
  it('un banc : une géométrie, couleurs de sommet, assise à 0,45 m', () => {
    const g = geometrieBanc();
    g.computeBoundingBox();
    expect(g.boundingBox.max.y).toBeCloseTo(0.45);
    expect(g.boundingBox.max.x - g.boundingBox.min.x).toBeCloseTo(2);
    expect(g.attributes.color).toBeDefined();
  });
  it('les bancs d’une zone tiennent en un seul appel de dessin', () => {
    const m = creerBancs([{ x: 0, z: -87.5, orientation: Math.PI }, { x: 6, z: -87.5, orientation: Math.PI }], creerTorche());
    expect(m.isInstancedMesh).toBe(true);
    expect(m.count).toBe(2);
    const p = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(m.instanceMatrix.array, 16));
    expect(p.x).toBeCloseTo(6);
    expect(creerBancs([], creerTorche()).count).toBe(0);
  });
  it('la borne et le mur se posent et se tournent comme demandé', () => {
    const borne = creerBorneSouvenir({ x: 9, z: -82, orientation: -Math.PI / 2 }, creerTorche(), { doc: document });
    expect(borne.groupe.position.x).toBe(9);
    expect(borne.groupe.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(borne.titre).toBe('Ton souvenir du futur');
    const mur = creerMurSouvenirs({ x: -10.8, y: 2.35, z: -82, orientation: Math.PI / 2, largeur: 11 }, creerTorche(), { doc: document });
    expect(mur.objet.geometry.parameters.width).toBe(11);
    expect(mur.objet.geometry.parameters.height).toBeCloseTo(2.75);
    // sans toile (pas de canvas 2D ici) : la liste est gardée, rien n'est redessiné
    expect(mur.afficher([{ id: 'a' }], { depots: 3 })).toBe(false);
    expect(mur.souvenirs).toEqual([{ id: 'a' }]);
    expect(mur.depots).toBe(3);
    // sans compte, on garde le dernier connu
    mur.afficher([{ id: 'a' }]);
    expect(mur.depots).toBe(3);
    mur.afficher(null);
    expect(mur.souvenirs).toEqual([]);
  });
});

describe('creerModuleMonde', () => {
  it('se monte par l’API : ciel, bancs, borne, mur, interactions, collisions', async () => {
    const ctx = fauxCtx();
    const envoyer = fauxFetch();
    const m = creerModuleMonde({ envoyer, fenetre: window, doc: document, alea: () => 0.5 });
    expect(m.nom).toBe('monde');
    m.monter(ctx);
    expect(ctx.environnement.ciel).toHaveBeenCalledTimes(1);
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeDefined();
    // le mobilier arrive un objet par image : rien encore au montage
    expect(ctx.racines.baie.children).toHaveLength(0);
    let tenu = false;
    void m.pret.then(() => (tenu = true));
    for (let i = 0; i < 5; i++) m.surImage(0.016, ctx);
    await attendre();
    expect(tenu).toBe(false);
    expect(ctx.racines.baie.getObjectByName('monde:flaque-soleil')).toBeUndefined();
    // sixième image : tout est posé, le ciel a fini sa chauffe, le moteur peut lever le rideau
    m.surImage(0.016, ctx);
    await attendre();
    expect(tenu).toBe(true);
    expect(ctx.racines.baie.getObjectByName('monde:bancs')).toBeDefined();
    expect(ctx.racines.baie.getObjectByName('monde:borne')).toBeDefined();
    expect(ctx.racines.baie.getObjectByName('monde:mur')).toBeDefined();
    expect(ctx.racines.galerie.getObjectByName('monde:bancs')).toBeDefined();
    m.surImage(0.016, ctx);
    expect([...ctx.interactions.liste.keys()]).toEqual(['monde:banc:baie-1', 'monde:banc:baie-2', 'monde:banc:baie-3', 'monde:banc:galerie-1', 'monde:banc:galerie-2', 'monde:borne']);
    expect(ctx.collisions.ajouter).toHaveBeenCalledTimes(5);
    expect(document.head.querySelector('link[data-monde]').href).toContain('monde.css');
    await attendre();
    expect(envoyer).toHaveBeenCalledWith('/api/voix');
    m.demonter();
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeUndefined();
    expect(ctx.racines.baie.children).toHaveLength(0);
    expect(ctx.interactions.liste.size).toBe(0);
    expect(document.head.querySelector('link[data-monde]')).toBeNull();
    m.demonter();
  });

  it('sans environnement ni zones, pose tout dans la scène', () => {
    const ctx = fauxCtx();
    delete ctx.environnement;
    delete ctx.zones;
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    for (let i = 0; i < 6; i++) m.surImage(0.016, ctx);
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeDefined();
    expect(ctx.scene.getObjectByName('monde:borne')).toBeDefined();
    // loin de la baie : la Terre n'est pas dessinée
    m.surImage(0.016, ctx);
    expect(m.etat.ciel.etat.terreVisible).toBe(false);
    ctx.camera.position.set(0, 1.62, -60);
    m.surImage(0.016, ctx);
    expect(m.etat.ciel.etat.terreVisible).toBe(true);
    m.demonter();
  });

  it('chaque image : l’orbite avance, le ciel suit la caméra, sans allouer', () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    const theta = m.etat.orbite.etat.theta;
    ctx.camera.position.set(1, 1.62, -20);
    m.surImage(0.5, ctx);
    expect(m.etat.orbite.etat.theta).not.toBe(theta);
    expect(m.etat.ciel.groupe.position.x).toBe(1);
    expect(ctx.zones.visible).toHaveBeenCalledWith('baie');
    m.demonter();
  });

  it('la première entrée dans la baie annonce un lever de soleil ; les cartes de la Terre sont demandées dès le montage', () => {
    const ctx = fauxCtx();
    ctx.manifeste = Promise.resolve(null);
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    ctx.camera.position.set(0, 1.62, -50);
    m.surImage(0.016, ctx);
    expect(m.etat.texturesDemandees).toBe(true);
    expect(m.etat.dejaVenu).toBe(false);
    ctx.camera.position.set(0, 1.62, -80);
    m.surImage(0.016, ctx);
    expect(m.etat.dejaVenu).toBe(true);
    expect(m.etat.orbite.avantLever()).toBeCloseTo(8, 0);
    expect(m.etat.sousTitre.element.textContent).toContain('c’est bien elle');
    // assis ensuite, le conservateur passe à la phrase suivante
    ctx.interactions.liste.get('monde:banc:baie-1').action();
    expect(m.etat.sousTitre.element.textContent).toContain('taches brunes');
    m.surImage(9, ctx);
    expect(m.etat.orbite.etat.theta).toBeGreaterThan(RAYON_TERRE);
    m.demonter();
  });

  it('la Terre guérit à mesure que l’on réveille des souvenirs, sans saut', () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    const avant = m.etat.ciel.etat.guerison;
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { trouvees: TOTAL_SOUVENIRS } }));
    expect(m.etat.cible).toBe(1);
    m.surImage(1, ctx);
    expect(m.etat.ciel.etat.guerison).toBeCloseTo(avant + 0.02);
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: {} }));
    expect(m.etat.cible).toBeCloseTo(0.3);
    m.demonter();
  });

  it('s’asseoir sur un banc : la caméra se pose, le conservateur parle, Échap rend la main', async () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    await attendre();
    ctx.interactions.liste.get('monde:banc:baie-2').action();
    const o = ctx.assise.prendre.mock.calls[0][0];
    expect(o.position).toMatchObject({ y: 1.2 });
    expect(o.regard.yaw).toBeCloseTo(0);
    const st = m.etat.sousTitre.element;
    expect(st.hidden).toBe(false);
    expect(st.textContent).toContain('c’est bien elle');
    // déjà assis : un second banc ne fait rien
    expect(m.asseoir(m.etat.amenagement.bancs[0])).toBe(false);
    ctx.assise.rendre();
    expect(m.etat.assis).toBeNull();
    expect(st.hidden).toBe(true);
    // banc de la galerie : une autre série de phrases
    ctx.interactions.liste.get('monde:banc:galerie-1').action();
    expect(st.textContent).toContain('Elles bougent');
    m.demonter();
  });

  it('assis dans la baie, le conservateur commente un événement rare, une fois', () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    ctx.interactions.liste.get('monde:banc:baie-1').action();
    m.etat.evenements.declencher('vaisseau');
    m.surImage(0.1, ctx);
    expect(m.etat.sousTitre.element.textContent).toContain('cargo');
    m.etat.sousTitre.cacher();
    m.surImage(0.1, ctx);
    expect(m.etat.sousTitre.element.hidden).toBe(true);
    m.demonter();
  });

  it('la borne ouvre le panneau, pose le visiteur devant, et rend la main à la fermeture', async () => {
    const ctx = fauxCtx();
    const exitPointerLock = vi.fn();
    document.exitPointerLock = exitPointerLock;
    const envoyer = fauxFetch();
    const m = creerModuleMonde({ feuille: null, envoyer, fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    for (let i = 0; i < 6; i++) m.surImage(0.016, ctx);
    const p = await m.ouvrirBorne();
    expect(p.element.isConnected).toBe(true);
    expect(ctx.ui.contains(p.element)).toBe(true);
    expect(exitPointerLock).toHaveBeenCalled();
    expect(ctx.assise.prendre).toHaveBeenCalledTimes(1);
    expect(ctx.assise.prendre.mock.calls[0][0].position.y).toBeCloseTo(1.62);
    expect(await m.ouvrirBorne()).toBe(p);
    // un souvenir déposé rejoint le mur tout de suite
    [...p.element.querySelectorAll('button')].find((b) => b.textContent === 'Les océans').click();
    [...p.element.querySelectorAll('button')].find((b) => b.textContent === 'Écrire mon souvenir').click();
    await p.envoi;
    expect(m.etat.mur.souvenirs[0].id).toBe('n');
    expect(m.etat.sousTitre.element.textContent).toContain('Ton souvenir est au mur');
    p.fermer();
    expect(ctx.assise.rendre).toHaveBeenCalledTimes(1);
    expect(m.etat.panneau).toBeNull();
    // Échap côté moteur : surQuitter ferme le panneau
    const p2 = await m.ouvrirBorne();
    ctx.assise.rendre();
    expect(p2.element.isConnected).toBe(false);
    m.demonter();
  });

  it('borne fermée tant que l’API n’existe pas : le conservateur le dit', async () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch({ choix: null }), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    expect(await m.ouvrirBorne()).toBeNull();
    expect(m.etat.sousTitre.element.textContent).toContain('L’exposition ouvre');
    expect(ctx.assise.prendre).not.toHaveBeenCalled();
    m.demonter();
  });

  it('remplit le mur avec les souvenirs de la nuit', async () => {
    const ctx = fauxCtx();
    const souvenirs = [{ id: 'a', titre: 'A' }];
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch({ souvenirs }), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    // les souvenirs arrivés avant le mur l'attendent
    expect(await m.rafraichirMur()).toEqual(souvenirs);
    expect(m.etat.mur).toBeNull();
    for (let i = 0; i < 6; i++) m.surImage(0.016, ctx);
    expect(m.etat.mur.souvenirs).toEqual(souvenirs);
    await m.rafraichirMur();
    expect(m.etat.mur.souvenirs).toEqual(souvenirs);
    m.demonter();
  });

  it('?monde=aurore, vaisseau, lever, guerie : pour les essais et les captures', () => {
    for (const [essai, verifier] of [
      ['aurore', (m) => expect(m.etat.evenements.courant.nom).toBe('aurore')],
      ['vaisseau', (m) => expect(m.etat.evenements.courant.nom).toBe('vaisseau')],
      ['lever', (m) => expect(m.etat.orbite.avantLever()).toBeCloseTo(6)],
      ['guerie', (m) => expect(m.etat.ciel.etat.guerison).toBe(1)],
    ]) {
      const fenetre = { location: { search: `?monde=${essai}` }, matchMedia: () => ({ matches: false }) };
      const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre, doc: document, alea: () => 0.5 });
      const ctx = fauxCtx();
      delete ctx.calme;
      m.monter(ctx);
      verifier(m);
      expect(fenetre.__monde.orbite).toBe(m.etat.orbite);
      m.demonter();
      expect(fenetre.__monde).toBeUndefined();
    }
  });
});

describe('chargerImagesTerre', () => {
  it('sert la Terre réelle de la NASA depuis le module, en WebP', () => {
    expect(TEXTURES_TERRE.jour).toMatch(/\/musee\/monde\/textures\/terre-jour\.webp$/);
    expect(TEXTURES_TERRE.masques).toMatch(/terre-masques\.webp$/);
  });
  it('décode hors du fil principal, retourné comme three l’attend, sans prémultiplier l’alpha', async () => {
    const options = [];
    class Chargeur {
      setOptions(o) {
        options.push(o);
        return this;
      }
      async loadAsync(url) {
        return { width: 2048, height: 1024, url };
      }
    }
    const t = await chargerImagesTerre({ jour: 'j.webp', masques: 'm.webp' }, Chargeur);
    expect(options[0]).toEqual({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    expect(t.jour.image.url).toBe('j.webp');
    expect(t.jour.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(t.masques.colorSpace).toBe(THREE.NoColorSpace);
    expect(t.jour.flipY).toBe(false);
    expect(t.retourne).toBe(false);
    // chargerTexturesMonde choisit ce chemin pour une image ordinaire
    expect(await chargerTexturesMonde(null, TEXTURES_TERRE)).toBeNull();
  });
});

describe('chargerTexturesMonde', () => {
  it('ne charge rien sans rendu ou sans entrée complète', async () => {
    expect(await chargerTexturesMonde(null, { jour: 'a', masques: 'b' })).toBeNull();
    expect(await chargerTexturesMonde({}, { jour: 'a' })).toBeNull();
  });
  it('charge les textures KTX2 de l’atelier, en sRGB pour les couleurs', async () => {
    const charges = [];
    class KTX2Loader {
      setTranscoderPath() {
        return this;
      }
      setWorkerLimit() {
        return this;
      }
      detectSupport() {
        return this;
      }
      async loadAsync(u) {
        charges.push(u);
        return new THREE.Texture();
      }
    }
    const t = await chargerTexturesMonde({}, { jour: 'j.ktx2', masques: 'm.ktx2', ciel: 'c.ktx2', cicatrices: true }, async () => ({ KTX2Loader }));
    expect(charges).toEqual(['j.ktx2', 'm.ktx2', 'c.ktx2']);
    expect(t.jour.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(t.ciel.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(t.retourne).toBe(true);
    expect(t.cicatrices).toBe(true);
    // convention de l'atelier : A = eau, G = nuages, lumières déjà nettoyées
    expect(t.alphaEau).toBe(true);
    expect(t.nuages).toBe(true);
    expect(t.seuilLumieres[0]).toBeLessThan(0.1);
    const sansCiel = await chargerTexturesMonde({}, { jour: 'j.ktx2', masques: 'm.ktx2' }, async () => ({ KTX2Loader }));
    expect(sansCiel.ciel).toBeNull();
  });
  it('le module les passe au ciel quand le manifeste a une clé monde', async () => {
    const ctx = fauxCtx();
    ctx.renderer = { getPixelRatio: () => 2 };
    ctx.manifeste = Promise.resolve({ monde: { jour: 'j.ktx2', masques: 'm.ktx2' } });
    class KTX2Loader {
      setTranscoderPath() {
        return this;
      }
      setWorkerLimit() {
        return this;
      }
      detectSupport() {
        return this;
      }
      async loadAsync() {
        return new THREE.Texture();
      }
    }
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5, importer: async () => ({ KTX2Loader }) });
    m.monter(ctx);
    expect(m.etat.ciel.etoiles.material.uniforms.uPixel.value).toBe(2);
    ctx.renderer.initTexture = vi.fn();
    ctx.camera.position.set(0, 1.62, -60);
    m.surImage(0.016, ctx);
    await attendre();
    await attendre();
    // une texture au GPU par image, puis la Terre les prend
    expect(m.etat.ciel.terre.material.uniforms.uAvecTextures.value).toBe(0);
    m.surImage(0.016, ctx);
    m.surImage(0.016, ctx);
    expect(ctx.renderer.initTexture).toHaveBeenCalledTimes(2);
    expect(m.etat.ciel.terre.material.uniforms.uAvecTextures.value).toBe(0);
    m.surImage(0.016, ctx);
    expect(m.etat.ciel.terre.material.uniforms.uAvecTextures.value).toBe(1);
    m.demonter();
  });
});

describe('lien direct vers la baie', () => {
  it('?monde=baie : une fois prêt, le visiteur est assis au milieu de la baie et le Soleil se lève 8 s plus tard', async () => {
    const fenetre = { location: { search: '?monde=baie' }, matchMedia: () => ({ matches: false }) };
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre, doc: document, alea: () => 0.5 });
    const ctx = fauxCtx();
    m.monter(ctx);
    m.surImage(0.016, ctx);
    expect(ctx.assise.prendre).not.toHaveBeenCalled();
    for (let i = 0; i < 7; i++) m.surImage(0.016, ctx);
    expect(ctx.assise.prendre).toHaveBeenCalledTimes(1);
    const o = ctx.assise.prendre.mock.calls[0][0];
    expect(o.position.x).toBeCloseTo(0);
    expect(o.position.z).toBeLessThan(-80);
    expect(m.etat.orbite.avantLever()).toBeCloseTo(8, 0);
    expect(m.etat.sousTitre.element.textContent).toContain('c’est bien elle');
    for (let i = 0; i < 3; i++) m.surImage(0.016, ctx);
    expect(ctx.assise.prendre).toHaveBeenCalledTimes(1);
    m.demonter();
  });
});

describe('entrée en scène sans image figée', () => {
  it('envoie les textures, puis pose les objets une fois la compilation finie', async () => {
    const ctx = fauxCtx();
    const enCours = [];
    ctx.compiler = vi.fn(() => new Promise((ok) => enCours.push(ok)));
    ctx.envoyer = vi.fn();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    expect(ctx.compiler).toHaveBeenCalledWith(m.etat.ciel.groupe);
    // rien n'est en scène tant que la compilation n'est pas finie
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeUndefined();
    expect(ctx.racines.baie.children).toHaveLength(0);
    for (const ok of enCours) ok();
    await attendre();
    await attendre();
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeDefined();
    // le mobilier : fabriqué un objet par image, compilé, puis tracé hors champ à l'image suivante et posé
    ctx.renderer = { render: vi.fn(), setScissor: vi.fn(), setScissorTest: vi.fn(), getScissorTest: () => false, getScissor: (v) => v.set(0, 0, 800, 600) };
    for (let i = 0; i < 6; i++) m.surImage(0.016, ctx);
    expect(ctx.compiler).toHaveBeenCalledTimes(7);
    expect(ctx.racines.baie.getObjectByName('monde:mur')).toBeUndefined();
    for (const ok of enCours) ok();
    await attendre();
    await attendre();
    m.surImage(0.016, ctx);
    expect(ctx.renderer.render).toHaveBeenCalledTimes(1);
    expect(ctx.renderer.setScissor).toHaveBeenLastCalledWith(expect.objectContaining({ z: 800, w: 600 }));
    expect(ctx.racines.baie.getObjectByName('monde:mur')).toBeDefined();
    expect(ctx.racines.galerie.getObjectByName('monde:bancs')).toBeDefined();
    // le ciel a fini sa chauffe pendant la fabrication : prêt dès que le dernier objet est posé
    let tenu = false;
    void m.pret.then(() => (tenu = true));
    await attendre();
    expect(tenu).toBe(true);
    m.surImage(0.016, ctx);
    // tracé raté : la pose a lieu quand même
    m.etat.aChauffer.push([ctx.racines.baie, new THREE.Group()]);
    ctx.renderer.render = vi.fn(() => {
      throw new Error('contexte perdu');
    });
    m.surImage(0.016, ctx);
    expect(ctx.racines.baie.children.length).toBe(6);
    m.demonter();
  });

  it('un objet retiré pendant la compilation n’entre pas en scène, même si elle échoue', async () => {
    const ctx = fauxCtx();
    ctx.compiler = vi.fn(() => Promise.reject(new Error('compilation impossible')));
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    m.demonter();
    await attendre();
    await attendre();
    expect(ctx.scene.getObjectByName('monde:ciel')).toBeUndefined();
    expect(ctx.racines.baie.children).toHaveLength(0);
  });

  it('chaufferHorsChamp trace tout, même hors du champ, sur un pixel, puis rend tout comme avant', () => {
    const renderer = { render: vi.fn(), setScissor: vi.fn(), setScissorTest: vi.fn(), getScissorTest: () => true, getScissor: (v) => v.set(1, 2, 3, 4) };
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b0f18, 0.028);
    const o = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    let vue = null;
    renderer.render = vi.fn((temp) => {
      vue = { fog: temp.fog, culled: o.frustumCulled, parent: o.parent === temp };
    });
    expect(chaufferHorsChamp(renderer, scene, new THREE.PerspectiveCamera(), [o])).toBe(true);
    expect(vue).toEqual({ fog: scene.fog, culled: false, parent: true });
    expect(renderer.setScissor).toHaveBeenNthCalledWith(1, 0, 0, 1, 1);
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(true);
    expect(o.frustumCulled).toBe(true);
    expect(o.parent).toBeNull();
    expect(chaufferHorsChamp(null, scene, null, [o])).toBe(false);
    expect(chaufferHorsChamp(renderer, scene, null, [])).toBe(false);
  });

  it('envoyerTextures ne fait rien sans file du moteur, et n’envoie chaque texture qu’une fois', async () => {
    const t = new THREE.Texture();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial({ map: t, emissiveMap: t })));
    expect(envoyerTextures({}, g)).toBe(0);
    const envoyer = vi.fn();
    expect(envoyerTextures({ envoyer }, g)).toBe(1);
    expect(envoyer).toHaveBeenCalledTimes(1);
    const ajouter = vi.fn();
    expect(await poser({}, g, ajouter)).toBe(true);
    expect(ajouter).toHaveBeenCalledTimes(1);
  });
});

describe('retours de Gaspard : voix, manette, carnet', () => {
  it('le conservateur ne parle qu’une fois par banc et par visite', () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    const banc = ctx.interactions.liste.get('monde:banc:baie-2');
    banc.action();
    expect(m.etat.sousTitre.element.hidden).toBe(false);
    ctx.assise.rendre();
    banc.action();
    expect(m.etat.sousTitre.element.hidden).toBe(true);
    ctx.assise.rendre();
    // un autre banc : une autre phrase
    ctx.interactions.liste.get('monde:banc:baie-1').action();
    expect(m.etat.sousTitre.element.hidden).toBe(false);
    m.demonter();
  });

  it('assis sur un banc, aucune action propre : le moteur ajoute « Se lever » à la manette', () => {
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    ctx.interactions.liste.get('monde:banc:galerie-1').action();
    expect(ctx.assise.prendre.mock.calls[0][0].actions).toBeUndefined();
    m.demonter();
  });

  it('à la borne, la manette parcourt les choix et choisit, en ids et libellés courts', async () => {
    for (const a of ACTIONS_BORNE) {
      expect(a.id).toMatch(/^[a-z0-9-]{1,20}$/);
      expect(a.libelle.length).toBeLessThanOrEqual(24);
    }
    expect(ACTIONS_BORNE.length).toBeLessThanOrEqual(8);
    const ctx = fauxCtx();
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    const p = await m.ouvrirBorne();
    // les actions passent par assise.prendre : le moteur compose la manette et y ajoute « Se lever »
    const c = ctx.assise.prendre.mock.calls.at(-1)[0];
    expect(c.actions).toBe(ACTIONS_BORNE);
    expect(document.activeElement.textContent).toBe('Les océans');
    expect(c.surAction('choisir')).toBe(true);
    expect(p.parcours.rang).toBe(1);
    expect(c.surAction('inconnue')).toBe(false);
    c.surAction('retour');
    expect(p.parcours.rang).toBe(0);
    // le bouton A choisit aussi
    expect(c.surAction('a')).toBe(true);
    expect(p.parcours.rang).toBe(1);
    p.fermer();
    expect(c.surAction('choix-suivant')).toBe(false);
    m.demonter();
  });

  it('un souvenir déposé débloque le succès « souvenir-depose » du carnet', async () => {
    const ctx = fauxCtx();
    const debloquer = vi.fn();
    const importer = vi.fn(async () => ({ succes: { debloquer } }));
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre: window, doc: document, alea: () => 0.5, importer });
    m.monter(ctx);
    const p = await m.ouvrirBorne();
    [...p.element.querySelectorAll('button')].find((b) => b.textContent === 'Les océans').click();
    [...p.element.querySelectorAll('button')].find((b) => b.textContent === 'Écrire mon souvenir').click();
    await p.envoi;
    await attendre();
    await attendre();
    expect(importer).toHaveBeenCalledWith('/succes.js');
    expect(debloquer).toHaveBeenCalledWith('souvenir-depose');
    m.demonter();
  });
});

describe('le mur vivant', () => {
  it('dans la baie, le mur relit l’exposition chaque minute et ne se redessine que si elle change', async () => {
    const ctx = fauxCtx();
    let souvenirs = [{ id: 'a', titre: 'A' }];
    const envoyer = vi.fn(async (url) => {
      if (url === '/api/souvenirs-futur') return reponse({ souvenirs });
      return reponse({}, url === '/api/voix');
    });
    const m = creerModuleMonde({ feuille: null, envoyer, fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    for (let i = 0; i < 6; i++) m.surImage(0.016, ctx);
    await attendre();
    const afficher = vi.spyOn(m.etat.mur, 'afficher');
    const lectures = () => envoyer.mock.calls.filter(([u]) => u === '/api/souvenirs-futur').length;
    const avant = lectures();
    // hors de la baie : rien
    m.surImage(61, ctx);
    expect(lectures()).toBe(avant);
    ctx.camera.position.set(0, 1.62, -80);
    m.surImage(30, ctx);
    expect(lectures()).toBe(avant);
    m.surImage(31, ctx);
    expect(lectures()).toBe(avant + 1);
    await attendre();
    // même liste : pas de nouveau dessin
    expect(afficher).not.toHaveBeenCalled();
    souvenirs = [{ id: 'b', titre: 'B' }, ...souvenirs];
    m.surImage(61, ctx);
    await attendre();
    expect(afficher).toHaveBeenCalledTimes(1);
    expect(m.etat.mur.souvenirs[0].id).toBe('b');
    m.demonter();
  });
});

describe('essais combinés pour les tournages', () => {
  it('lireEssais sépare les mots par des virgules', () => {
    expect([...lireEssais('baie, jour,,aurore')]).toEqual(['baie', 'jour', 'aurore']);
    expect(lireEssais(null).size).toBe(0);
  });
  it('?monde=baie,jour : assis dans la baie, l’Afrique en plein jour, sans recaler le lever', () => {
    const fenetre = { location: { search: '?monde=baie,jour' }, matchMedia: () => ({ matches: false }) };
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre, doc: document, alea: () => 0.5 });
    const ctx = fauxCtx();
    m.monter(ctx);
    expect(m.etat.orbite.etat.theta).toBeCloseTo(PHASES.jour.theta);
    for (let i = 0; i < 7; i++) m.surImage(0.016, ctx);
    expect(ctx.assise.prendre).toHaveBeenCalledTimes(1);
    expect(m.etat.orbite.etat.theta).toBeGreaterThan(PHASES.jour.theta);
    expect(m.etat.orbite.etat.theta).toBeLessThan(PHASES.jour.theta + 0.01);
    m.demonter();
  });
  it('?monde=nuit : l’Europe la nuit', () => {
    const fenetre = { location: { search: '?monde=nuit' }, matchMedia: () => ({ matches: false }) };
    const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre, doc: document, alea: () => 0.5 });
    m.monter(fauxCtx());
    expect(m.etat.orbite.etat.rotation).toBeCloseTo(PHASES.nuit.rotation);
    expect(m.etat.orbite.etat.visible).toBe(0);
    m.demonter();
  });
});

describe('la Voie lactée de l’atelier', () => {
  class KTX2Loader {
    setTranscoderPath() {
      return this;
    }
    setWorkerLimit() {
      return this;
    }
    detectSupport() {
      return this;
    }
    async loadAsync(u) {
      if (u.includes('casse')) throw new Error('404');
      const t = new THREE.Texture();
      t.userData.url = u;
      return t;
    }
  }
  const importer = async () => ({ KTX2Loader });

  it('chargerCiel charge le panorama KTX2 en sRGB, et rend null sans rendu, sans adresse ou en cas d’échec', async () => {
    const t = await chargerCiel({}, CIEL_ATELIER, importer);
    expect(t.userData.url).toBe(CIEL_ATELIER);
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(await chargerCiel(null, CIEL_ATELIER, importer)).toBeNull();
    expect(await chargerCiel({}, null, importer)).toBeNull();
    expect(await chargerCiel({}, 'casse.ktx2', importer)).toBeNull();
  });

  it('le module demande la Voie lactée sur ordinateur, pas sur téléphone', async () => {
    for (const [grossier, attendu] of [
      [false, CIEL_ATELIER],
      [true, null],
    ]) {
      const demandes = [];
      const fenetre = { location: { search: '' }, matchMedia: (q) => ({ matches: q === '(pointer: coarse)' ? grossier : q === '(pointer: fine)' ? !grossier : false }) };
      const m = creerModuleMonde({ feuille: null, envoyer: fauxFetch(), fenetre, doc: document, alea: () => 0.5, importer: async (u) => (demandes.push(u), { KTX2Loader }) });
      const ctx = fauxCtx();
      ctx.renderer = { getPixelRatio: () => 1 };
      ctx.manifeste = Promise.resolve(null);
      m.monter(ctx);
      await attendre();
      await attendre();
      expect(demandes.includes('three/addons/loaders/KTX2Loader.js')).toBe(Boolean(attendu));
      m.demonter();
    }
  });
});

describe('un seul sous-titre', () => {
  it('quand la file de voix du moteur prend la réplique, elle l’affiche ; sinon notre sous-titre', async () => {
    const ctx = fauxCtx();
    let reponse = {};
    ctx.sons = { actif: true, dire: vi.fn(() => Object.assign(Promise.resolve(reponse), { pause: vi.fn() })) };
    // les répliques de la baie avec leur voix, comme les sert /api/voix
    const voix = { sons: ['revelation', 'feux', 'cotes'].map((k) => ({ id: `monde-baie-${k}`, declencheur: { type: 'assise', cle: 'baie' }, texte: k, url: `${k}.mp3` })) };
    const base = fauxFetch();
    const envoyer = vi.fn(async (url, o) => (url === '/api/voix' ? reponse_(voix) : base(url, o)));
    const reponse_ = (corps) => ({ ok: true, status: 200, json: async () => corps });
    const m = creerModuleMonde({ feuille: null, envoyer, fenetre: window, doc: document, alea: () => 0.5 });
    m.monter(ctx);
    await attendre();
    await attendre();
    ctx.interactions.liste.get('monde:banc:baie-1').action();
    await attendre();
    expect(ctx.sons.dire).toHaveBeenCalledTimes(1);
    expect(m.etat.sousTitre.element.hidden).toBe(true);
    ctx.assise.rendre();
    // la file refuse (réglage « aucune voix ») : notre sous-titre prend le relais
    reponse = null;
    ctx.interactions.liste.get('monde:banc:baie-2').action();
    await attendre();
    expect(m.etat.sousTitre.element.hidden).toBe(false);
    ctx.assise.rendre();
    // son coupé : notre sous-titre tout de suite
    ctx.sons.actif = false;
    ctx.interactions.liste.get('monde:banc:baie-3').action();
    expect(m.etat.sousTitre.element.hidden).toBe(false);
    m.demonter();
  });
});
