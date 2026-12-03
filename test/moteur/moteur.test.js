// @vitest-environment happy-dom
// Tests de www/musee/moteur/moteur.js : faux renderer (aucun WebGL), fausse fenêtre et boucle d’images
// pilotée à la main avec des horodatages croissants.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { creerMoteur, creerPasseAA, lireGpu } from '../../www/musee/moteur/moteur.js';

const GL = { SYNC_GPU_COMMANDS_COMPLETE: 0x9117, SYNC_STATUS: 0x9114, SIGNALED: 0x9119, UNSIGNALED: 0x9118, RENDERER: 0x1f01 };
const DEBUG = 0x9246;
const IRIS = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0)';

function fauxGl({ gpu = IRIS, debug = true, fence = true } = {}) {
  const gl = {
    ...GL,
    enRetard: false,
    barrieres: 0,
    getExtension: (nom) => (debug && nom === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: DEBUG } : null),
    getParameter: (p) => (p === DEBUG ? gpu : p === GL.RENDERER ? 'WebKit WebGL' : null),
    flush() {},
  };
  if (fence) {
    gl.fenceSync = vi.fn(() => ({ barriere: ++gl.barrieres }));
    gl.getSyncParameter = vi.fn(() => (gl.enRetard ? GL.UNSIGNALED : GL.SIGNALED));
    gl.deleteSync = vi.fn();
  }
  return gl;
}

function fauxRenderer(gl = fauxGl()) {
  const r = {
    gl,
    debug: {},
    dpr: 1,
    largeur: 0,
    hauteur: 0,
    ratios: [],
    rendus: [],
    boucle: null,
    autoClear: true,
    // pas de compilation parallèle : la garde laisse tout visible
    extensions: { get: () => null },
    properties: { get: () => ({}) },
    info: { autoReset: true, render: { calls: 12, triangles: 3456 }, programs: [{}, {}, {}], reset: vi.fn() },
    setPixelRatio(v) {
      r.dpr = v;
      r.ratios.push(v);
    },
    setSize(l, h) {
      r.largeur = l;
      r.hauteur = h;
    },
    getContext: () => gl,
    compile: () => new Set(),
    render: vi.fn((objet, camera) => {
      r.rendus.push({ objet, camera, autoClear: r.autoClear });
    }),
    setAnimationLoop: vi.fn((f) => {
      r.boucle = f;
    }),
    getDrawingBufferSize: (v) => v.set(Math.floor(r.largeur * r.dpr), Math.floor(r.hauteur * r.dpr)),
    copyFramebufferToTexture: vi.fn(),
  };
  return r;
}

function fausseFenetre({ largeur = 1280, hauteur = 720, dpr = 1, tactile = false, memoire = 8, coeurs = 8, memoireJs = true, presse = true } = {}) {
  const ecouteurs = {};
  const ecouteursDoc = {};
  const f = {
    innerWidth: largeur,
    innerHeight: hauteur,
    devicePixelRatio: dpr,
    matchMedia: (q) => ({ matches: tactile ? q === '(pointer: coarse)' : q === '(pointer: fine)' }),
    addEventListener: (type, fn) => {
      (ecouteurs[type] ??= []).push(fn);
    },
    emettre: (type) => {
      for (const fn of ecouteurs[type] ?? []) fn({ type });
    },
    navigator: { deviceMemory: memoire, hardwareConcurrency: coeurs, clipboard: presse ? { writeText: vi.fn(async () => {}) } : undefined },
    document: {
      hidden: false,
      createElement: (tag) => document.createElement(tag),
      body: document.body,
      addEventListener: (type, fn) => {
        (ecouteursDoc[type] ??= []).push(fn);
      },
    },
    intervalles: [],
    setInterval: vi.fn((fn, ms) => f.intervalles.push({ fn, ms })),
    performance: memoireJs ? { memory: { usedJSHeapSize: 50 * 1048576 } } : {},
  };
  f.visibilite = (cache) => {
    f.document.hidden = cache;
    for (const fn of ecouteursDoc.visibilitychange ?? []) fn();
  };
  return f;
}

// monte un moteur et rend une boucle pilotable : images(n, ecart) appelle la fonction d’image n fois
function monter({ params = '', fenetre = fausseFenetre(), gl = fauxGl(), demarrer = true } = {}) {
  const renderer = fauxRenderer(gl);
  const fabrique = vi.fn(() => renderer);
  const m = creerMoteur({ canvas: { canvas: true }, params: new URLSearchParams(params), fenetre, fabriqueRenderer: fabrique });
  const parImage = vi.fn();
  if (demarrer) m.demarrer(parImage);
  let now = 1000;
  const images = (n, ecart = 1000 / 60) => {
    for (let i = 0; i < n; i++) {
      now += ecart;
      renderer.boucle(now);
    }
  };
  const secondes = (s, fps) => images(Math.round(s * fps), 1000 / fps);
  return { m, renderer, fenetre, gl, fabrique, parImage, images, secondes };
}

describe('lireGpu', () => {
  it('lit le nom démasqué du GPU, ou à défaut le nom générique', () => {
    expect(lireGpu(fauxGl({ gpu: 'NVIDIA GeForce RTX 4070' }))).toBe('NVIDIA GeForce RTX 4070');
    expect(lireGpu(fauxGl({ debug: false }))).toBe('WebKit WebGL');
  });

  it('rend une chaîne vide si le pilote ne dit rien ou si le contexte lève', () => {
    expect(lireGpu({ getExtension: () => null, getParameter: () => null, RENDERER: 1 })).toBe('');
    expect(
      lireGpu({
        getExtension: () => {
          throw new Error('contexte perdu');
        },
      }),
    ).toBe('');
  });
});

describe('creerMoteur : création', () => {
  it('crée le renderer selon la machine et règle le rendu', () => {
    const { m, renderer, fabrique, fenetre } = monter({ demarrer: false });
    expect(fabrique).toHaveBeenCalledWith({ canvas: { canvas: true }, antialias: true, powerPreference: 'high-performance' });
    expect(renderer.debug.checkShaderErrors).toBe(false);
    expect(renderer.toneMapping).toBe(THREE.AgXToneMapping);
    expect(renderer.toneMappingExposure).toBeGreaterThan(1);
    // compteurs remis à zéro à la main, avant le rendu de la scène
    expect(renderer.info.autoReset).toBe(false);
    expect(renderer.ratios).toEqual([1]);
    expect([renderer.largeur, renderer.hauteur]).toEqual([1280, 720]);
    expect(m.renderer).toBe(renderer);
    expect(m.scene).toBeInstanceOf(THREE.Scene);
    expect(m.camera.aspect).toBeCloseTo(1280 / 720);
    expect(m.niveau).toBe('moyen');
    expect(m.tactile).toBe(false);
    expect(fenetre.__perf).toBe(m.perf);
    expect(m.perf.niveau).toBe('moyen');
    // rien ne tourne avant demarrer()
    expect(renderer.setAnimationLoop).not.toHaveBeenCalled();
  });

  it('sur écran tactile : sans antialiasing matériel, niveau eco', () => {
    const { m, fabrique } = monter({ fenetre: fausseFenetre({ tactile: true }) });
    expect(fabrique.mock.calls[0][0].antialias).toBe(false);
    expect(m.tactile).toBe(true);
    expect(m.niveau).toBe('eco');
  });

  it('reconnaît une carte dédiée, et accepte un niveau forcé par ?qualite', () => {
    expect(monter({ gl: fauxGl({ gpu: 'NVIDIA GeForce RTX 4070' }) }).m.niveau).toBe('haut');
    expect(monter({ params: 'qualite=eco' }).m.niveau).toBe('eco');
  });

  it('?verifshaders active la vérification des programmes', () => {
    expect(monter({ params: 'verifshaders' }).renderer.debug.checkShaderErrors).toBe(true);
  });

  it('plafonne la largeur de rendu à 1 920 px en niveau moyen', () => {
    // écran 1 280 px à DPR 2 : 2 560 px réels, ramenés sous 1 920 px
    const a = monter({ fenetre: fausseFenetre({ dpr: 2 }) });
    const [d] = a.renderer.ratios;
    expect(d).toBeLessThan(2);
    expect(d).toBeGreaterThan(1);
    expect(1280 * d).toBeLessThanOrEqual(1920);
    // fenêtre plus large que 1 920 px : moins d’un pixel rendu par pixel d’écran
    const b = monter({ fenetre: fausseFenetre({ largeur: 2560, hauteur: 1440 }) });
    expect(2560 * b.renderer.ratios[0]).toBeLessThanOrEqual(1920);
    // en niveau haut, l’écran est rendu en entier
    const c = monter({ gl: fauxGl({ gpu: 'NVIDIA GeForce RTX 4070' }), fenetre: fausseFenetre({ dpr: 2 }) });
    expect(c.renderer.ratios).toEqual([2]);
  });

  it('?dpr force la densité de pixels', () => {
    const { renderer } = monter({ params: 'dpr=0.75' });
    expect(renderer.ratios).toEqual([0.75]);
  });

  it('?budget règle le budget de la file de travaux', () => {
    expect(monter({ params: 'budget=5' }).m.file.info().budgetMs).toBe(5);
    expect(monter().m.file.info().budgetMs).toBe(3);
  });

  it('se contente d’une fenêtre minimale (ni navigateur, ni document, ni matchMedia)', () => {
    const renderer = fauxRenderer();
    const fenetre = { innerWidth: 800, innerHeight: 600, addEventListener: () => {} };
    const m = creerMoteur({ fenetre, fabriqueRenderer: () => renderer });
    expect(m.niveau).toBe('moyen');
    expect(m.tactile).toBe(false);
    expect(renderer.ratios).toEqual([1]);
    m.demarrer(() => {});
    renderer.boucle(16);
    const resume = m.perf.resume();
    expect(resume).toContain('écran 800x600 DPR 1 ');
    expect(resume).toContain('JS ?');
  });
});

describe('creerMoteur : boucle et mesure', () => {
  it('rend la scène à chaque image et passe dt et le temps à la fonction d’image', () => {
    const { m, renderer, parImage, images } = monter();
    expect(renderer.setAnimationLoop).toHaveBeenCalledTimes(1);
    images(3);
    expect(renderer.render).toHaveBeenCalledTimes(3);
    expect(renderer.render).toHaveBeenCalledWith(m.scene, m.camera);
    expect(renderer.info.reset).toHaveBeenCalledTimes(3);
    expect(parImage).toHaveBeenCalledTimes(3);
    const [dt, t] = parImage.mock.calls[2];
    expect(dt).toBeCloseTo(1 / 60, 4);
    expect(t).toBeCloseTo((1000 + 3000 / 60) / 1000);
    expect(m.perf.premiereImageMs).toBeGreaterThanOrEqual(0);
  });

  it('borne dt à 0,1 s après une longue pause', () => {
    const { parImage, images } = monter();
    images(1);
    images(1, 2000);
    expect(parImage.mock.calls[1][0]).toBe(0.1);
  });

  it('mesure les images par seconde chaque seconde, et garde l’historique', () => {
    const { m, secondes } = monter();
    secondes(1, 60);
    expect(m.perf.fps).toBe(60);
    secondes(1, 30);
    expect(m.perf.fps).toBe(30);
    expect(m.perf.hist).toEqual([60, 30]);
  });

  // dt est borné à 0,1 s pour l’animation ; la mesure des images par seconde ne doit pas l’être :
  // à 5 i/s, chaque image ne compterait que 0,1 s et le résumé afficherait 10 i/s
  it('mesure aussi les cadences sous 10 images par seconde', () => {
    const { m, secondes } = monter();
    secondes(4, 5);
    expect(m.perf.fps).toBe(5);
  });

  it('ne garde que les 600 dernières secondes', () => {
    const { m, images } = monter();
    while (m.perf.hist.length < 600) images(1, 50);
    // la première seconde compte l’image de départ : 21 i/s, puis 20
    expect(m.perf.hist[0]).toBe(21);
    const avant = m.perf.hist.slice();
    images(1, 50);
    while (m.perf.hist[0] === 21) images(1, 50);
    // une seconde de plus : la plus ancienne sort
    expect(m.perf.hist).toHaveLength(600);
    expect(m.perf.hist.slice(0, 599)).toEqual(avant.slice(1));
  });

  it('démarre une seule fois, s’arrête, et met la boucle en pause quand l’onglet est caché', () => {
    const { m, renderer, fenetre, parImage, images } = monter();
    m.demarrer(parImage);
    expect(renderer.setAnimationLoop).toHaveBeenCalledTimes(1);
    images(2);
    fenetre.visibilite(true);
    expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(renderer.boucle).toBeNull();
    fenetre.visibilite(false);
    expect(renderer.setAnimationLoop).toHaveBeenCalledTimes(3);
    expect(typeof renderer.boucle).toBe('function');
    // au retour, la pause ne compte pas comme une image lente
    images(1, 30000);
    expect(parImage.mock.calls.at(-1)[0]).toBeCloseTo(0.0167, 4);
    m.arreter();
    expect(renderer.boucle).toBeNull();
  });

  it('?garde=0 rend sans la garde de compilation', () => {
    const avec = monter();
    const sans = monter({ params: 'garde=0' });
    const a = vi.spyOn(avec.m.garde, 'avantRendu');
    const s = vi.spyOn(sans.m.garde, 'avantRendu');
    avec.images(2);
    sans.images(2);
    expect(a).toHaveBeenCalledTimes(2);
    expect(s).not.toHaveBeenCalled();
  });
});

describe('creerMoteur : retard du GPU', () => {
  it('pose une barrière à chaque image et réduit la file quand le GPU est en retard', () => {
    const { m, gl, images } = monter();
    const executer = vi.spyOn(m.file, 'executer');
    images(1);
    expect(gl.fenceSync).toHaveBeenCalledWith(GL.SYNC_GPU_COMMANDS_COMPLETE, 0);
    expect(executer).toHaveBeenLastCalledWith(undefined);
    images(1);
    // l’ancienne barrière est libérée avant d’en poser une nouvelle
    expect(gl.deleteSync).toHaveBeenCalledWith({ barriere: 1 });
    gl.enRetard = true;
    images(2);
    expect(gl.getSyncParameter).toHaveBeenCalledWith({ barriere: 3 }, GL.SYNC_STATUS);
    // budget nul : un seul travail quand le GPU est en retard
    expect(executer).toHaveBeenLastCalledWith(0);
    // 2 images en retard sur 4
    expect(m.perf.resume()).toContain('GPU en retard 50 %');
  });

  it('survit à un contexte perdu et aux navigateurs sans fenceSync', () => {
    const g1 = fauxGl();
    g1.getSyncParameter.mockImplementation(() => {
      throw new Error('contexte perdu');
    });
    const a = monter({ gl: g1 });
    a.images(3);
    expect(a.m.perf.resume()).toContain('GPU en retard 0 %');

    const g2 = fauxGl();
    g2.fenceSync.mockImplementation(() => {
      throw new Error('contexte perdu');
    });
    const b = monter({ gl: g2 });
    b.images(3);
    expect(g2.getSyncParameter).not.toHaveBeenCalled();

    const c = monter({ gl: fauxGl({ fence: false }) });
    expect(() => c.images(3)).not.toThrow();
    expect(c.renderer.render).toHaveBeenCalledTimes(3);
  });
});

describe('creerMoteur : régulation', () => {
  it('ne régule rien avant pret(), puis baisse la résolution quand les images ralentissent', () => {
    const { m, renderer, secondes } = monter({ fenetre: fausseFenetre({ dpr: 2 }) });
    const [d0] = renderer.ratios;
    secondes(5, 25);
    expect(renderer.ratios).toEqual([d0]);
    expect(m.perf.pretMs).toBeNull();
    m.pret();
    expect(m.perf.pretMs).toBeGreaterThanOrEqual(0);
    secondes(4, 25);
    // 25 i/s, très sous le seuil : une baisse franche de la densité
    expect(renderer.ratios).toHaveLength(2);
    expect(renderer.ratios[1]).toBeLessThan(d0 * 0.9);
    expect(renderer.ratios[1]).toBe(m.perf.info().resolution.dpr);
    expect(m.perf.info().resolution.changements).toBe(1);
  });

  it('applique les paliers de dernier recours en niveau moyen, jusqu’à la cadence 30', () => {
    const { m, renderer, secondes } = monter({ fenetre: fausseFenetre({ dpr: 2 }) });
    m.pret();
    secondes(90, 20);
    // la résolution est descendue à son minimum avant le premier palier
    const res = m.perf.info().resolution;
    expect(res.dpr).toBeCloseTo(res.min, 2);
    expect(renderer.ratios.at(-1)).toBe(res.dpr);
    const journal = m.perf.info().paliers;
    expect(journal.map((p) => p.palier)).toEqual([1, 2, 3, 4]);
    expect(m.palierActif('sansPoussiere')).toBe(true);
    const resume = m.perf.resume();
    expect(resume).toContain('palier 4');
    expect(resume).toContain('cadence 30');
  });

  it('ne passe pas de palier hors du niveau moyen', () => {
    const { m, secondes } = monter({ fenetre: fausseFenetre({ tactile: true }) });
    m.pret();
    secondes(40, 15);
    expect(m.perf.info().paliers).toEqual([]);
    expect(m.palierActif('sansPoussiere')).toBe(false);
  });

  it('?dpr fige la résolution', () => {
    const { m, renderer, secondes } = monter({ params: 'dpr=1', fenetre: fausseFenetre({ dpr: 2 }) });
    m.pret();
    secondes(20, 20);
    expect(renderer.ratios).toEqual([1]);
    expect(m.perf.hist.length).toBeGreaterThanOrEqual(19);
  });

  it('au redimensionnement : nouvelle caméra, nouvelle taille, et la largeur de rendu reste plafonnée', () => {
    const { m, renderer, fenetre } = monter();
    fenetre.innerWidth = 2400;
    fenetre.innerHeight = 1200;
    fenetre.emettre('resize');
    expect(m.camera.aspect).toBe(2);
    expect([renderer.largeur, renderer.hauteur]).toEqual([2400, 1200]);
    // 1 920 / 2 400 px
    expect(renderer.ratios).toEqual([1, 0.8]);
    // plus petit à nouveau : pas de nouveau changement de densité
    fenetre.innerWidth = 1000;
    fenetre.emettre('resize');
    expect(renderer.ratios).toEqual([1, 0.8]);
  });

  it('?palier=4 : cadence 30, une image d’écran sur deux sert seulement à la file', () => {
    const { m, renderer, parImage, images } = monter({ params: 'palier=4' });
    expect(m.palierActif('sansPoussiere')).toBe(true);
    const executer = vi.spyOn(m.file, 'executer');
    images(60);
    expect(renderer.render).toHaveBeenCalledTimes(30);
    expect(parImage).toHaveBeenCalledTimes(30);
    expect(executer).toHaveBeenCalledTimes(60);
    expect(parImage.mock.calls[5][0]).toBeCloseTo(1 / 30, 3);
    images(2);
    expect(m.perf.fps).toBe(30);
    expect(m.perf.resume()).toContain('cadence 30');
  });

  it('?palier=2 plafonne la largeur de rendu à 1 280 px', () => {
    // 1 280 px à DPR 2 : 2 560 px réels, ramenés à 1 280
    const { m, renderer } = monter({ params: 'palier=2', fenetre: fausseFenetre({ dpr: 2 }) });
    expect(renderer.ratios).toEqual([1]);
    expect(m.perf.info().paliers.map((p) => p.palier)).toEqual([1, 2]);
    expect(m.palierActif('sansPoussiere')).toBe(false);
  });
});

describe('creerMoteur : passe FXAA', () => {
  it('s’ajoute quand le rendu est moins dense que l’écran', () => {
    const { m, renderer, images } = monter({ fenetre: fausseFenetre({ dpr: 2 }) });
    images(1);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    const [scene, passe] = renderer.rendus;
    expect(scene.objet).toBe(m.scene);
    expect(passe.camera).toBeInstanceOf(THREE.OrthographicCamera);
    // la passe ne s’efface pas avant de dessiner, et rend autoClear tel qu’elle l’a trouvé
    expect(passe.autoClear).toBe(false);
    expect(renderer.autoClear).toBe(true);
    const copie = renderer.copyFramebufferToTexture.mock.calls[0][0];
    expect(copie).toBeInstanceOf(THREE.FramebufferTexture);
    expect([copie.image.width, copie.image.height]).toEqual([Math.floor(1280 * renderer.dpr), Math.floor(720 * renderer.dpr)]);
    expect(passe.objet.material.uniforms.uNet.value).toBe(0.3);
    expect(m.perf.resume()).toContain('FXAA + netteté');
    // la même passe sert aux images suivantes
    images(1);
    expect(renderer.rendus[3].objet).toBe(passe.objet);
  });

  it('n’est pas là à pleine densité, ni avec ?fxaa=0, ni en niveau eco', () => {
    const plein = monter();
    plein.images(1);
    expect(plein.renderer.render).toHaveBeenCalledTimes(1);
    expect(plein.m.perf.resume()).not.toContain('FXAA');
    const sans = monter({ params: 'fxaa=0', fenetre: fausseFenetre({ dpr: 2 }) });
    sans.images(1);
    expect(sans.renderer.render).toHaveBeenCalledTimes(1);
    const eco = monter({ fenetre: fausseFenetre({ dpr: 3, tactile: true }) });
    eco.images(1);
    expect(eco.renderer.render).toHaveBeenCalledTimes(1);
  });

  it('sans MSAA sur le canevas, la passe s’ajoute même à pleine densité', () => {
    // un écran tactile n’a pas de MSAA ; ?qualite=moyen garde le FXAA permis
    const { m, renderer, fabrique, images } = monter({ params: 'qualite=moyen', fenetre: fausseFenetre({ tactile: true }) });
    expect(fabrique.mock.calls[0][0].antialias).toBe(false);
    expect(renderer.ratios).toEqual([1]);
    images(1);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(m.perf.resume()).not.toContain('MSAA');
  });

  it('avec MSAA à pleine densité, pas de passe FXAA', () => {
    const { m, fabrique, images, renderer } = monter();
    expect(fabrique.mock.calls[0][0].antialias).toBe(true);
    images(1);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(m.perf.resume()).toContain('MSAA');
  });

  it('?nettete règle la netteté', () => {
    const { renderer, images } = monter({ params: 'nettete=0.6', fenetre: fausseFenetre({ dpr: 2 }) });
    images(1);
    expect(renderer.rendus[1].objet.material.uniforms.uNet.value).toBe(0.6);
  });

  it('creerPasseAA refait sa texture quand la taille du rendu change', () => {
    const renderer = fauxRenderer();
    renderer.setSize(400, 300);
    const passe = creerPasseAA(renderer, 0.5);
    passe.rendre();
    const t1 = renderer.copyFramebufferToTexture.mock.calls[0][0];
    expect([t1.image.width, t1.image.height]).toEqual([400, 300]);
    const quad = renderer.rendus[0].objet;
    expect(quad.material.uniforms.uNet.value).toBe(0.5);
    expect(quad.material.uniforms.uTexel.value.toArray()).toEqual([1 / 400, 1 / 300]);
    expect(quad.frustumCulled).toBe(false);
    expect(quad.material.toneMapped).toBe(false);
    expect(t1.minFilter).toBe(THREE.LinearFilter);
    // même taille : même texture
    passe.rendre();
    expect(renderer.copyFramebufferToTexture.mock.calls[1][0]).toBe(t1);
    // nouvelle densité : nouvelle texture, l’ancienne est libérée
    const libere = vi.fn();
    t1.addEventListener('dispose', libere);
    renderer.setPixelRatio(0.5);
    passe.rendre();
    const t2 = renderer.copyFramebufferToTexture.mock.calls[2][0];
    expect(t2).not.toBe(t1);
    expect(libere).toHaveBeenCalled();
    expect([t2.image.width, t2.image.height]).toEqual([200, 150]);
    expect(quad.material.uniforms.uTexel.value.toArray()).toEqual([1 / 200, 1 / 150]);
  });

  it('creerPasseAA a une netteté de 0,3 par défaut', () => {
    const renderer = fauxRenderer();
    renderer.setSize(10, 10);
    creerPasseAA(renderer).rendre();
    expect(renderer.rendus[0].objet.material.uniforms.uNet.value).toBe(0.3);
  });
});

describe('creerMoteur : perf.resume et perf.info', () => {
  it('résume la machine, le rendu et la fluidité sur une ligne', () => {
    const { m, images } = monter({ fenetre: fausseFenetre({ largeur: 1600, hauteur: 900, dpr: 1.25 }) });
    images(3);
    const r = m.perf.resume();
    expect(r).toContain(`GPU ${IRIS}`);
    expect(r).toContain('écran 1600x900 DPR 1.25');
    const d = m.perf.info().resolution.dpr;
    expect(r).toContain(`rendu ${Math.floor(1600 * d)}x${Math.floor(900 * d)}, DPR ${d.toFixed(2)}`);
    expect(r).toContain('niveau moyen | palier 0 | cadence 60');
    expect(r).toContain('chargement');
    expect(r).toContain('appels 12, triangles 3456');
    expect(r).toContain('JS 50 Mo');
  });

  it('après pret() : compte les images lentes depuis ce moment', () => {
    const { m, images } = monter();
    images(5, 200);
    m.pret();
    images(1, 16);
    images(1, 60);
    images(1, 150);
    const r = m.perf.resume();
    expect(r).toMatch(/depuis prêt \d+ s : > 34 ms 2, > 100 ms 1, pire 150 ms/);
    expect(m.perf.info().lentes).toEqual({ n: 3, plus34: 2, plus100: 1, pire: 150 });
  });

  it('info() rassemble niveau, résolution, paliers, chargement, garde et compteurs', () => {
    const { m, images } = monter();
    images(2);
    const i = m.perf.info();
    expect(i.niveau).toMatchObject({ niveau: 'moyen', gpu: IRIS });
    expect(i.resolution).toMatchObject({ dpr: 1, changements: 0 });
    expect(i.resolution.tChange).toBeUndefined();
    expect(i.paliers).toEqual([]);
    expect(i.chargement).toMatchObject({ budgetMs: 3, enAttente: 0 });
    expect(i.garde).toMatchObject({ parallele: false, compilations: 0 });
    expect(i.programmes).toBe(3);
    expect(i.appels).toBe(12);
    expect(i.triangles).toBe(3456);
  });

  it('info() rend null pour les programmes si le renderer ne les compte pas', () => {
    const { m, renderer } = monter();
    delete renderer.info.programs;
    expect(m.perf.info().programmes).toBeNull();
  });

  it('exécute les travaux de la file à chaque image', async () => {
    const { m, images } = monter();
    const fait = m.file.ajouter('structure', () => 'mur');
    expect(m.file.longueur).toBe(1);
    images(1);
    await expect(fait).resolves.toBe('mur');
    expect(m.perf.info().chargement.faits).toBe(1);
  });
});

describe('creerMoteur : ?perf=1', () => {
  it('affiche la ligne de résumé à l’écran, mise à jour chaque seconde, copiée au clic', async () => {
    const { m, fenetre, images } = monter({ params: 'perf=1' });
    const d = document.querySelector('#resume-perf');
    expect(d).not.toBeNull();
    expect(d.title).toBe('Clic : copier');
    expect(fenetre.setInterval).toHaveBeenCalledWith(expect.any(Function), 1000);
    images(2);
    fenetre.intervalles[0].fn();
    expect(d.textContent).toBe(m.perf.resume());
    // onglet caché : rien n’est recalculé
    d.textContent = 'gelé';
    fenetre.document.hidden = true;
    fenetre.intervalles[0].fn();
    expect(d.textContent).toBe('gelé');
    d.onclick();
    expect(fenetre.navigator.clipboard.writeText).toHaveBeenCalledWith(m.perf.resume());
    d.remove();
  });

  it('ignore un refus du presse-papiers et l’absence de presse-papiers', async () => {
    const f1 = fausseFenetre();
    f1.navigator.clipboard.writeText.mockImplementation(async () => {
      throw new Error('refusé');
    });
    monter({ params: 'perf=1', fenetre: f1 });
    const d1 = document.querySelector('#resume-perf');
    await expect(d1.onclick()).resolves.toBeUndefined();
    d1.remove();
    monter({ params: 'perf=1', fenetre: fausseFenetre({ presse: false }) });
    const d2 = document.querySelector('#resume-perf');
    expect(d2.onclick()).toBeUndefined();
    d2.remove();
  });

  it('n’affiche rien sans ?perf=1', () => {
    monter({ params: 'perf=0' });
    expect(document.querySelector('#resume-perf')).toBeNull();
  });
});

describe('rendu à la demande', () => {
  it('au repos, une image sur deux, et ces secondes ne comptent ni pour la mesure ni pour la régulation', () => {
    const { m, parImage, images } = monter();
    m.pret();
    // aucun mouvement depuis longtemps
    m.signalerMouvement(-1e9);
    const avant = parImage.mock.calls.length;
    const hist = m.perf.hist.length;
    images(120);
    const rendues = parImage.mock.calls.length - avant;
    expect(rendues).toBeLessThanOrEqual(62);
    expect(rendues).toBeGreaterThanOrEqual(58);
    expect(m.perf.repos).toBeGreaterThan(0);
    expect(m.perf.hist.length).toBe(hist);
    expect(m.perf.resume()).toContain('au repos');
    // un mouvement : toutes les images à nouveau
    m.signalerMouvement(1e12);
    const a2 = parImage.mock.calls.length;
    images(60);
    expect(parImage.mock.calls.length - a2).toBe(60);
  });

  it('?demande=0 rend toujours toutes les images', () => {
    const { m, parImage, images } = monter({ params: 'demande=0' });
    m.pret();
    m.signalerMouvement(-1e9);
    const avant = parImage.mock.calls.length;
    images(60);
    expect(parImage.mock.calls.length - avant).toBe(60);
  });
});