// @vitest-environment happy-dom
// Tests de www/musee/moteur/jeu.js : le vrai moteur, le vrai musée et les vrais contrôles, avec un faux renderer
// (aucun WebGL) injecté dans creerMoteur, une fausse fenêtre et des images pilotées à la main.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ici = vi.hoisted(() => ({ renderer: null }));
vi.mock('../../www/musee/moteur/moteur.js', async (importOriginal) => {
  const vrai = await importOriginal();
  return { ...vrai, creerMoteur: (o) => vrai.creerMoteur({ ...o, fabriqueRenderer: () => ici.renderer }) };
});

const { contexteManette, HAUTEUR_YEUX, RAYON, lancerJeu } = await import('../../www/musee/moteur/jeu.js');
const { OEUVRES, PLAN } = await import('../../www/musee/moteur/hall.js');

function fauxRenderer() {
  const r = {
    debug: {},
    info: { render: { calls: 0, triangles: 0 }, programs: [], reset() {} },
    extensions: { get: () => null },
    properties: { get: () => ({}) },
    boucle: null,
    autoClear: true,
    setPixelRatio() {},
    setSize() {},
    getContext: () => ({ getExtension: () => null, getParameter: () => '', RENDERER: 0x1f01 }),
    compile: () => new Set(),
    render: vi.fn(),
    setAnimationLoop(f) {
      r.boucle = f;
    },
    getDrawingBufferSize: (v) => v.set(1280, 720),
    copyFramebufferToTexture() {},
  };
  return r;
}

function fausseFenetre({ tactile = false, calme = false, gyroscope = false, search = '' } = {}) {
  const cible = new EventTarget();
  const f = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    location: { search },
    matchMedia: (q) => ({
      matches: (q === '(pointer: coarse)' && tactile) || (q === '(pointer: fine)' && !tactile) || (q.includes('reduce') && calme),
    }),
    addEventListener: (...a) => cible.addEventListener(...a),
    removeEventListener: (...a) => cible.removeEventListener(...a),
    dispatchEvent: (e) => cible.dispatchEvent(e),
    navigator: { vibrate: vi.fn(), userActivation: { hasBeenActive: true } },
    document: { hidden: false, addEventListener() {} },
    fetch: vi.fn(async () => ({ ok: true, json: async () => ({ total: 1 }) })),
  };
  if (gyroscope) f.DeviceOrientationEvent = class {};
  return f;
}

function preparerPage() {
  document.body.innerHTML = `
    <canvas id="scene"></canvas>
    <div id="voile"></div>
    <p id="aide" class="visible"></p>
    <aside id="cartel"><h2 data-cartel="titre"></h2><p data-cartel="annee"></p><p data-cartel="resume"></p></aside>
    <p><strong id="compteur-nombre"></strong> <span id="compteur"></span></p>
    <div id="joystick"><span></span></div>
    <button id="borne" hidden></button>
    <button id="son" aria-pressed="false"></button>
    <p id="sous-titre" hidden></p>
    <button id="gyro" hidden aria-pressed="false"></button>`;
  const canvas = document.querySelector('#scene');
  canvas.requestPointerLock = vi.fn();
  return canvas;
}

// lance le jeu et rend une boucle pilotable
function lancer({ fenetre = fausseFenetre(), params, sansPage = false, importerModule = async () => ({ default: null }) } = {}) {
  ici.renderer = fauxRenderer();
  const canvas = sansPage ? document.createElement('canvas') : preparerPage();
  const jeu = lancerJeu({ canvas, doc: document, fenetre, importerJetons: jetonsFactices, importerModule, ...(params === undefined ? {} : { params: new URLSearchParams(params) }) });
  let now = 1000;
  const images = (n, ecart = 1000 / 60) => {
    for (let i = 0; i < n; i++) {
      now += ecart;
      ici.renderer.boucle(now);
    }
  };
  return { jeu, canvas, fenetre, images, renderer: ici.renderer };
}

// élément qui tient le verrou du pointeur, comme le navigateur le donnerait
const verrou = (el) => Object.defineProperty(document, 'pointerLockElement', { value: el, configurable: true, writable: true });
const clavier = (fenetre, type, code) => fenetre.dispatchEvent(new KeyboardEvent(type, { code }));
const manette = (fenetre, detail) => fenetre.dispatchEvent(new CustomEvent('manette', { detail }));

afterEach(() => {
  vi.useRealTimers();
  delete document.pointerLockElement;
  document.body.innerHTML = '';
});

// module des jetons de la machine, servi par le site : remplacé ici par un module factice
const jetonsFactices = async () => ({ ecouterReveils: () => () => {} });

describe('lancerJeu : assemblage', () => {
  it('monte la nuit, le musée, le faisceau et la poussière, et place le visiteur au départ', () => {
    const { jeu } = lancer();
    const { scene, camera } = jeu.moteur;
    expect(scene.background).toBeInstanceOf(THREE.Color);
    expect(scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect(scene.background.getHex()).toBe(scene.fog.color.getHex());
    expect(jeu.monde.racine.parent).toBe(scene);
    expect(scene.getObjectByName('faisceau')).toBeDefined();
    expect(scene.getObjectByName('poussiere').geometry.getAttribute('position').count).toBe(1400);
    expect(camera.position.toArray()).toEqual([PLAN.depart.x, HAUTEUR_YEUX, PLAN.depart.z]);
    expect(jeu.etat.yaw).toBe(PLAN.depart.yaw);
    // la lampe attend la fin du chargement pour s’allumer
    expect(jeu.torche.facteur).toBe(0);
    expect(RAYON).toBeGreaterThan(0);
  });

  it('lit les réglages dans l’adresse de la fenêtre par défaut', () => {
    const { jeu, images } = lancer({ fenetre: fausseFenetre({ search: '?palier=3' }) });
    images(1);
    expect(jeu.moteur.palierActif('sansPoussiere')).toBe(true);
    expect(jeu.moteur.scene.getObjectByName('poussiere').visible).toBe(false);
  });

  it('utilise par défaut le document et la fenêtre du navigateur', () => {
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    const jeu = lancerJeu({ canvas, importerJetons: jetonsFactices });
    expect(jeu.moteur.scene.children).toContain(jeu.monde.racine);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    expect(jeu.torche.allumee).toBe(false);
  });

  it('se passe des éléments facultatifs de la page et d’une adresse', () => {
    const fenetre = fausseFenetre();
    delete fenetre.location;
    const { jeu, images } = lancer({ fenetre, sansPage: true });
    expect(() => images(5)).not.toThrow();
    expect(jeu.moteur.perf.pretMs).not.toBeNull();
  });
});

describe('lancerJeu : boucle', () => {
  it('lève le voile après quelques images, puis allume la lampe en vacillant', () => {
    const { jeu, images } = lancer({ params: '' });
    const voile = document.querySelector('#voile');
    images(3);
    expect(voile.classList.contains('leve')).toBe(false);
    expect(jeu.moteur.perf.pretMs).toBeNull();
    images(1);
    expect(voile.classList.contains('leve')).toBe(true);
    expect(jeu.moteur.perf.pretMs).not.toBeNull();
    // 0,4 s de noir, puis des hésitations, puis la pleine lumière
    const facteurs = [];
    for (let i = 0; i < 120; i++) {
      images(1);
      facteurs.push(jeu.torche.facteur);
    }
    expect(facteurs.slice(0, 20).every((k) => k === 0)).toBe(true);
    expect(facteurs.at(-1)).toBe(1);
    const baisses = facteurs.filter((k, i) => i > 0 && k < facteurs[i - 1]);
    expect(baisses.length).toBeGreaterThanOrEqual(2);
  });

  it('réveille l’œuvre éclairée : événement, cartel, compteur et signalement au serveur', async () => {
    const { jeu, fenetre, images } = lancer();
    const ocean = OEUVRES.find((o) => o.id === 'tuile-mer-2034');
    const recus = [];
    document.addEventListener('souvenir-reveille', (e) => recus.push(e.detail));
    // le départ fait face à la première œuvre
    images(60 * 4);
    expect(recus.map((d) => d.id)).toEqual([ocean.id]);
    expect(recus[0]).toMatchObject({ titre: ocean.titre, trouvees: 1 });
    expect(jeu.reveil.trouvees).toBe(1);
    expect(document.querySelector('[data-cartel="titre"]').textContent).toBe(ocean.titre);
    expect(document.querySelector('#compteur-nombre').textContent).toBe('1');
    // le total suit le musée complet, une fois /api/musee lu (ici le repli : le hall et la salle de l’Espace)
    await jeu.fiches;
    expect(document.querySelector('#compteur').textContent).toContain(`${OEUVRES.length}`);
    await vi.waitFor(() =>
      expect(fenetre.fetch).toHaveBeenCalledWith('/api/souvenirs', expect.objectContaining({ method: 'POST', body: JSON.stringify({ id: ocean.id }) })),
    );
    // sur ordinateur : pas de vibration
    expect(fenetre.navigator.vibrate).not.toHaveBeenCalled();
    // l’œuvre réveillée s’anime
    const oe = jeu.monde.oeuvres.find((o) => o.oeuvre.id === ocean.id);
    expect(oe.uEveil.value).toBeGreaterThan(0.5);
  });

  it('ne réveille pas une œuvre cachée derrière un mur', () => {
    const { jeu, images } = lancer();
    // dans le hall, contre le mur sud, face à la salle de l’Espace : le mur coupe la vue
    const webb = OEUVRES.find((o) => o.id === 'ciel-autre-terre-2045');
    jeu.teleporter(webb.x, PLAN.porte.z + 1.2, 0);
    images(60 * 4);
    expect(jeu.reveil.etat(webb.id).eveillee).toBe(false);
  });

  it('met l’horloge du hall à l’heure du visiteur, une fois par seconde', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 3, 22, 15));
    const { jeu, images } = lancer();
    const maj = vi.spyOn(jeu.monde.horloge, 'maj');
    images(30);
    expect(maj).toHaveBeenCalledTimes(1);
    expect(maj).toHaveBeenCalledWith(22, 15);
    images(60);
    expect(maj).toHaveBeenCalledTimes(2);
  });

  it('teleporter() place le visiteur et l’arrête', () => {
    const { jeu, fenetre, images } = lancer();
    clavier(fenetre, 'keydown', 'KeyW');
    images(20);
    expect(jeu.etat.vz).not.toBe(0);
    clavier(fenetre, 'keyup', 'KeyW');
    jeu.teleporter(3, -2, 1.2);
    expect(jeu.etat).toMatchObject({ yaw: 1.2, pitch: 0, vx: 0, vz: 0 });
    images(1);
    const { camera } = jeu.moteur;
    expect(camera.position.x).toBeCloseTo(3, 1);
    expect(camera.position.z).toBeCloseTo(-2, 1);
    expect(camera.rotation.y).toBeCloseTo(1.2);
    // le regard est gardé si on ne le donne pas
    jeu.teleporter(0, 0);
    expect(jeu.etat.yaw).toBe(1.2);
  });
});

describe('lancerJeu : clavier, manette et souris', () => {
  let ctx;
  beforeEach(() => {
    ctx = lancer();
  });

  it('avance avec Z/W, sans traverser les murs', () => {
    const { jeu, fenetre, images } = ctx;
    images(4);
    const z0 = jeu.moteur.camera.position.z;
    clavier(fenetre, 'keydown', 'KeyW');
    images(30);
    expect(jeu.moteur.camera.position.z).toBeLessThan(z0 - 0.3);
    // contre le mur nord, on reste dans la salle
    jeu.teleporter(0, 8, Math.PI);
    images(120);
    expect(jeu.moteur.camera.position.z).toBeLessThan(PLAN.salles[0].z1 - PLAN.epaisseur / 2 - RAYON + 0.01);
    clavier(fenetre, 'keyup', 'KeyW');
  });

  it('F et le bouton B de la manette basculent la lampe', () => {
    const { jeu, fenetre } = ctx;
    expect(jeu.torche.allumee).toBe(true);
    clavier(fenetre, 'keydown', 'KeyF');
    expect(jeu.torche.allumee).toBe(false);
    manette(fenetre, { type: 'bouton', id: 'b', appui: true });
    expect(jeu.torche.allumee).toBe(true);
    // relâché, autre bouton, autre touche d’action : rien
    manette(fenetre, { type: 'bouton', id: 'b', appui: false });
    manette(fenetre, { type: 'bouton', id: 'a', appui: true });
    clavier(fenetre, 'keydown', 'KeyE');
    expect(jeu.torche.allumee).toBe(true);
  });

  it('la manette tourne le regard par son stick droit, lissé, et fait marcher par son joystick', () => {
    const { jeu, fenetre, images } = ctx;
    images(2);
    // dans la zone morte : rien
    manette(fenetre, { type: 'inclinaison', x: 0.05, y: 0 });
    images(10);
    expect(jeu.etat.yaw).toBe(0);
    manette(fenetre, { type: 'inclinaison', x: 1, y: 0 });
    images(30);
    expect(jeu.etat.yaw).toBeLessThan(-0.5);
    manette(fenetre, { type: 'inclinaison', x: 0, y: 0 });
    // le regard ralentit en douceur, puis s'arrête
    images(60);
    const yaw = jeu.etat.yaw;
    images(5);
    expect(jeu.etat.yaw).toBe(yaw);
    manette(fenetre, { type: 'joystick', x: 0, y: -1 });
    expect(jeu.etat.joystick).toEqual({ x: 0, y: -1 });
    // une sensibilité doublée tourne deux fois plus vite
    manette(fenetre, { type: 'sensibilite', sens: 2 });
    manette(fenetre, { type: 'inclinaison', x: 1, y: 0 });
    const avant = jeu.etat.yaw;
    images(60);
    expect(avant - jeu.etat.yaw).toBeGreaterThan(2.5);
    manette(fenetre, { type: 'inclinaison', x: 0, y: 0 });
  });

  it('les boutons de la manette v2 : lampe, courir tenu, son, menu et signes', () => {
    const { jeu, fenetre, images } = ctx;
    images(2);
    manette(fenetre, { type: 'bouton', id: 'lampe', appui: true });
    expect(jeu.torche.allumee).toBe(false);
    manette(fenetre, { type: 'bouton', id: 'lampe', appui: false });
    expect(jeu.torche.allumee).toBe(false);
    manette(fenetre, { type: 'bouton', id: 'courir', appui: true });
    expect(jeu.etat.courirTactile).toBe(true);
    manette(fenetre, { type: 'bouton', id: 'courir', appui: false });
    expect(jeu.etat.courirTactile).toBe(false);
    manette(fenetre, { type: 'bouton', id: 'son', appui: true });
    expect(jeu.modules.sons.actif).toBe(false);
    // menu : retour au hall, ou l'on se relève
    jeu.teleporter(0, -20);
    manette(fenetre, { type: 'bouton', id: 'menu', appui: true });
    images(1);
    expect(jeu.moteur.camera.position.z).toBeCloseTo(7.2, 6);
    jeu.modules.assise.prendre({ position: { x: 1, y: 1.2, z: 1 } });
    manette(fenetre, { type: 'bouton', id: 'menu', appui: true });
    expect(jeu.modules.assise.assis).toBe(false);
    // les signes vont aux modules (le gestionnaire les distribue) ; un bouton inconnu ne fait rien
    const signe = vi.spyOn(jeu.modules, 'signe');
    manette(fenetre, { type: 'bouton', id: 'signe-3', appui: true });
    manette(fenetre, { type: 'bouton', id: 'inconnu', appui: true });
    expect(signe).toHaveBeenCalledWith(3);
    expect(signe).toHaveBeenCalledOnce();
  });

  it('souris : un clic demande le verrou du pointeur ; verrouillée, elle tourne le regard', () => {
    const { jeu, canvas, images } = ctx;
    canvas.dispatchEvent(new MouseEvent('click'));
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
    // le navigateur accorde le verrou
    verrou(canvas);
    document.dispatchEvent(new Event('pointerlockchange'));
    canvas.dispatchEvent(new MouseEvent('click'));
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
    // la souris tourne la caméra, l’état du jeu suit
    const avant = jeu.etat.yaw;
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 200, movementY: 0 }));
    images(1);
    expect(jeu.etat.yaw).toBeLessThan(avant);
  });

  // PointerLockControls émet « lock » avant de passer isLocked à vrai (et « unlock » avant de le passer à faux) :
  // l’aide lue sur isLocked pendant l’événement est donc à contretemps
  it('souris : l’aide se cache quand le pointeur est verrouillé et revient quand il est relâché', () => {
    const { canvas } = ctx;
    const aide = document.querySelector('#aide');
    expect(aide.classList.contains('visible')).toBe(true);
    verrou(canvas);
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(aide.classList.contains('visible')).toBe(false);
    verrou(null);
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(aide.classList.contains('visible')).toBe(true);
  });
});

describe('lancerJeu : variantes', () => {
  it('reprend le verrou du pointeur demandé au clic « Entrer »', () => {
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    verrou(canvas);
    lancerJeu({ canvas, doc: document, fenetre: fausseFenetre(), params: new URLSearchParams(), importerJetons: jetonsFactices });
    expect(document.querySelector('#aide').classList.contains('visible')).toBe(false);
  });

  it('mouvement réduit : pas de balancement de la tête, allumage sans vacillement', () => {
    const { jeu, fenetre, images } = lancer({ fenetre: fausseFenetre({ calme: true }) });
    clavier(fenetre, 'keydown', 'KeyW');
    const hauteurs = [];
    const facteurs = [];
    for (let i = 0; i < 90; i++) {
      images(1);
      hauteurs.push(jeu.moteur.camera.position.y);
      facteurs.push(jeu.torche.facteur);
    }
    expect(new Set(hauteurs)).toEqual(new Set([HAUTEUR_YEUX]));
    expect(facteurs.at(-1)).toBe(1);
    expect(facteurs.every((k, i) => i === 0 || k >= facteurs[i - 1])).toBe(true);
  });

  it('en marchant sans mouvement réduit, la tête se balance de quelques centimètres', () => {
    const { jeu, fenetre, images } = lancer();
    clavier(fenetre, 'keydown', 'ShiftLeft');
    clavier(fenetre, 'keydown', 'KeyW');
    const hauteurs = [];
    for (let i = 0; i < 60; i++) {
      images(1);
      hauteurs.push(jeu.moteur.camera.position.y);
    }
    const ecart = Math.max(...hauteurs) - Math.min(...hauteurs);
    expect(ecart).toBeGreaterThan(0.005);
    expect(ecart).toBeLessThan(0.1);
  });

  it('tactile : moins de poussière, joystick dessiné sous le doigt, vibration au réveil', () => {
    const { jeu, canvas, fenetre, images } = lancer({ fenetre: fausseFenetre({ tactile: true }) });
    expect(jeu.moteur.tactile).toBe(true);
    expect(jeu.moteur.scene.getObjectByName('poussiere').geometry.getAttribute('position').count).toBe(600);
    const joy = document.querySelector('#joystick');
    const pointeur = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y }));
    pointeur('pointerdown', 100, 500);
    expect(joy.classList.contains('actif')).toBe(true);
    expect(joy.style.transform).toBe('translate(40px, 440px)');
    pointeur('pointermove', 300, 400);
    // le bouton reste dans son cercle
    expect(joy.querySelector('span').style.transform).toBe('translate(44px, -44px)');
    pointeur('pointerup', 300, 400);
    expect(joy.classList.contains('actif')).toBe(false);
    images(60 * 4);
    expect(fenetre.navigator.vibrate).toHaveBeenCalledWith(60);
  });

  it('tactile sans joystick dans la page : le doigt fait marcher quand même', () => {
    const { jeu, canvas } = lancer({ fenetre: fausseFenetre({ tactile: true }), sansPage: true });
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 500 }));
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 400 }));
    expect(jeu.etat.joystick.y).toBeLessThan(0);
  });

  it('propose le gyroscope quand l’appareil en a un', async () => {
    const { jeu, fenetre } = lancer({ fenetre: fausseFenetre({ tactile: true, gyroscope: true }) });
    const gyro = document.querySelector('#gyro');
    expect(gyro.hidden).toBe(false);
    gyro.dispatchEvent(new MouseEvent('click'));
    await vi.waitFor(() => expect(gyro.getAttribute('aria-pressed')).toBe('true'));
    const tourner = (alpha) => fenetre.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha, beta: 90, gamma: 0 }));
    tourner(10);
    const yaw = jeu.etat.yaw;
    tourner(20);
    expect(jeu.etat.yaw - yaw).toBeCloseTo(THREE.MathUtils.degToRad(10), 3);
  });

  // chaque clic sur le bouton appelle activerGyroscope, qui ajoute un écouteur de plus :
  // au second clic, chaque mouvement du téléphone tourne le regard deux fois
  it('un second clic sur le bouton du gyroscope ne double pas la rotation', async () => {
    const { jeu, fenetre } = lancer({ fenetre: fausseFenetre({ tactile: true, gyroscope: true }) });
    const gyro = document.querySelector('#gyro');
    gyro.dispatchEvent(new MouseEvent('click'));
    await vi.waitFor(() => expect(gyro.getAttribute('aria-pressed')).toBe('true'));
    gyro.dispatchEvent(new MouseEvent('click'));
    await new Promise((ok) => setTimeout(ok, 0));
    const tourner = (alpha) => fenetre.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha, beta: 90, gamma: 0 }));
    tourner(10);
    const yaw = jeu.etat.yaw;
    tourner(20);
    expect(Math.abs(jeu.etat.yaw - yaw)).toBeLessThanOrEqual(THREE.MathUtils.degToRad(10) + 1e-6);
  });

  it('cache le bouton du gyroscope sans capteur', () => {
    lancer({ fenetre: fausseFenetre({ tactile: true }) });
    expect(document.querySelector('#gyro').hidden).toBe(true);
  });
});

describe('lancerJeu : modules', () => {
  const attendre = () => new Promise((r) => setTimeout(r, 0));

  it('monte un module dès le hall, montre son invite, assoit le visiteur et le relève avec Échap', async () => {
    const surImage = vi.fn();
    const module = {
      nom: 'monde',
      zones: ['hall'],
      monter(c) {
        c.interactions.ajouter({
          id: 'banc',
          position: { x: 0, z: 7.2 },
          rayon: 2,
          libelle: 's’asseoir',
          action: () => c.assise.prendre({ position: { x: 1, y: 1.2, z: 6 }, regard: { yaw: 0, pitch: 0 } }),
        });
      },
      surImage,
    };
    const importerModule = vi.fn(async (url) => (url.includes('monde') ? { default: () => module } : { default: null }));
    const { jeu, fenetre, images } = lancer({ importerModule });
    images(6);
    await attendre();
    await attendre();
    images(2);
    expect(importerModule).toHaveBeenCalledWith('/musee/monde/monde.js');
    expect(surImage).toHaveBeenCalled();
    expect(document.querySelector('.calque-modules')).not.toBeNull();
    const bouton = document.querySelector('#borne');
    expect(bouton.hidden).toBe(false);
    expect(bouton.textContent).toBe('E : s’asseoir');
    clavier(fenetre, 'keydown', 'KeyE');
    expect(jeu.modules.assise.assis).toBe(true);
    images(2);
    expect(jeu.moteur.camera.position.y).toBeCloseTo(1.2, 6);
    expect(bouton.hidden).toBe(true);
    // assis, on ne marche pas
    clavier(fenetre, 'keydown', 'KeyW');
    images(20);
    clavier(fenetre, 'keyup', 'KeyW');
    expect(jeu.moteur.camera.position.z).toBeCloseTo(6, 6);
    clavier(fenetre, 'keydown', 'Escape');
    expect(jeu.modules.assise.assis).toBe(false);
    // la salle de jeu n'est pas vue : elle n'est pas chargée
    expect(importerModule).not.toHaveBeenCalledWith('/musee/casino/casino.js');
    expect(typeof jeu.brancher).toBe('function');
    // le bouton (téléphone) et le A de la manette passent aussi par l'invite
    images(2);
    bouton.click();
    expect(jeu.modules.assise.assis).toBe(true);
    clavier(fenetre, 'keydown', 'Escape');
    manette(fenetre, { type: 'bouton', id: 'a', appui: true });
    expect(jeu.modules.assise.assis).toBe(true);
  });

  it('?multi=1 charge le module multijoueur, qui voit les œuvres, réveille et éclaire avec les autres lampes', async () => {
    let ctxMulti = null;
    const importerModule = vi.fn(async (url) => (url.includes('multi') ? { default: { nom: 'multi', monter: (c) => (ctxMulti = c) } } : { default: null }));
    const { jeu, images } = lancer({ importerModule, params: 'multi=1' });
    images(6);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(importerModule).toHaveBeenCalledWith('/musee/multi/module.js');
    expect(ctxMulti.oeuvres().length).toBe(jeu.monde.oeuvres.length);
    const id = jeu.monde.oeuvres[0].oeuvre.id;
    expect(ctxMulti.reveiller(id)).toBeDefined();
    expect(ctxMulti.torchesAutres.definir([{ x: 0, y: 1.4, z: 0, dx: 0, dy: 0, dz: -1 }])).toBe(1);
    // le ciel d'un module entre dans la scène (le faux renderer n'envoie pas de textures : tout de suite)
    const ciel = new THREE.Group();
    ctxMulti.environnement.ciel(ciel);
    expect(ciel.parent).toBe(jeu.moteur.scene);
    expect(jeu.torche.uniforms.uAutresN.value).toBe(1);
  });

  it('?modules=0 ne branche aucun module, et un module absent est écarté sans bruit', async () => {
    const importerModule = vi.fn(async () => ({ default: null }));
    const sans = lancer({ importerModule, params: 'modules=0' });
    sans.images(8);
    await attendre();
    expect(importerModule).not.toHaveBeenCalled();
    const avec = lancer({ importerModule });
    avec.images(8);
    await attendre();
    await attendre();
    expect(avec.jeu.erreursModules.map((e) => e.nom).sort()).toEqual(['interface', 'monde']);
  });
});

describe('lancerJeu : le guide propose', () => {
  it('le guide (manette) propose une œuvre : Entrée y mène, Échap refuse, menu aussi', async () => {
    const { jeu, fenetre, images } = lancer();
    images(4);
    await jeu.fiches;
    manette(fenetre, { type: 'aller', oeuvre: 'tuile-mer-2034' });
    const bandeau = document.querySelector('.guidage');
    expect(bandeau.hidden).toBe(false);
    clavier(fenetre, 'keydown', 'Escape');
    expect(bandeau.hidden).toBe(true);
    jeu.teleporter(0, -20);
    manette(fenetre, { type: 'aller', oeuvre: 'tuile-mer-2034' });
    clavier(fenetre, 'keydown', 'Enter');
    images(1);
    expect(jeu.moteur.camera.position.z).toBeGreaterThan(2.2);
    // A de la manette accepte, menu refuse
    manette(fenetre, { type: 'aller', oeuvre: 'tuile-mer-2034' });
    manette(fenetre, { type: 'bouton', id: 'menu', appui: true });
    expect(bandeau.hidden).toBe(true);
    manette(fenetre, { type: 'aller', oeuvre: 'tuile-mer-2034' });
    manette(fenetre, { type: 'bouton', id: 'a', appui: true });
    expect(bandeau.hidden).toBe(true);
    expect(jeu.guidage.ouverte).toBe(false);
  });

  it('/musee/?visite=CODE propose la première étape de la visite', async () => {
    const fenetre = fausseFenetre({ search: '?visite=ab2cde' });
    fenetre.fetch = vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/api/visites/') ? { titre: 'Visite de nuit', etapes: [{ id: 'tuile-mer-2034', titre: 'La tuile' }] } : { total: 1 }),
    }));
    const { jeu } = lancer({ fenetre });
    await jeu.fiches;
    await new Promise((r) => setTimeout(r, 0));
    expect(fenetre.fetch).toHaveBeenCalledWith('/api/visites/AB2CDE');
    expect(jeu.guidage.proposition).toMatchObject({ id: 'tuile-mer-2034', source: 'visite' });
  });
});

describe('lancerJeu : le son', () => {
  const attendre = () => new Promise((r) => setTimeout(r, 0));
  const VOIX = {
    version: 1,
    sons: [
      { id: 'accueil', declencheur: { type: 'evenement', cle: 'entree-avec-son' }, texte: 'Approche.', url: '/a/accueil.mp3', duree: 1, volume: 1 },
      { id: 'amb-hall', declencheur: { type: 'ambiance', cle: 'hall' }, texte: null, url: '/a/amb.mp3', duree: 42, volume: 0.25, boucle: true },
      { id: 'lampe', declencheur: { type: 'effet', cle: 'lampe-eteindre' }, texte: null, url: '/a/lampe.mp3', duree: 0.5, volume: 0.5 },
    ],
  };
  function fauxAudio() {
    const param = () => ({ value: 1, setTargetAtTime(v) {
      this.value = v;
    } });
    const joues = [];
    return {
      joues,
      currentTime: 0,
      destination: {},
      listener: {},
      createGain: () => ({ connect() {}, gain: param() }),
      createPanner: () => ({ connect() {}, positionX: param(), positionY: param(), positionZ: param() }),
      createBufferSource: () => {
        const s = { connect() {}, start: vi.fn(), stop() {}, loop: false };
        joues.push(s);
        return s;
      },
      decodeAudioData: async () => ({}),
    };
  }
  const fenetreSon = () => {
    const f = fausseFenetre();
    f.fetch = vi.fn(async (url) => ({ ok: true, json: async () => (String(url) === '/api/voix' ? VOIX : { total: 1 }), arrayBuffer: async () => new ArrayBuffer(4) }));
    return f;
  };

  it('avec le son : accueil sous-titré, ambiance du hall, bruit de la lampe ; le bouton coupe', async () => {
    const fenetre = fenetreSon();
    const audio = fauxAudio();
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    const jeu = lancerJeu({ canvas, doc: document, fenetre, importerJetons: jetonsFactices, importerModule: async () => ({ default: null }), audio });
    await attendre();
    let now = 1000;
    for (let i = 0; i < 4; i++) ici.renderer.boucle((now += 16));
    await attendre();
    const sousTitre = document.querySelector('#sous-titre');
    expect(sousTitre.textContent).toBe('Approche.');
    const bouton = document.querySelector('#son');
    expect(bouton.textContent).toBe('Couper le son');
    clavier(fenetre, 'keydown', 'KeyF');
    await attendre();
    expect(audio.joues.length).toBeGreaterThanOrEqual(2);
    // une voix de module passe par la file du musée ; le réglage « Voix : aucune » la refuse
    const croupier = jeu.modules.sons.dire('/croupier.mp3', { priorite: 'croupier' });
    expect(typeof croupier.pause).toBe('function');
    croupier.pause();
    jeu.reglages.definir('voix', 'aucune');
    await expect(jeu.modules.sons.dire('/croupier.mp3')).resolves.toBeNull();
    jeu.reglages.definir('volume', 0.5);
    bouton.click();
    expect(bouton.textContent).toBe('Activer le son');
    expect(jeu.modules.sons.actif).toBe(false);
    manette(fenetre, { type: 'bouton', id: 'son', appui: true });
    expect(bouton.textContent).toBe('Couper le son');
    // marcher fait passer le temps du son sans rien casser
    clavier(fenetre, 'keydown', 'KeyW');
    for (let i = 0; i < 90; i++) ici.renderer.boucle((now += 16));
    clavier(fenetre, 'keyup', 'KeyW');
  });

  it('sans le son : rien ne joue, puis le bouton l’active (ce clic est le geste)', async () => {
    const fenetre = fenetreSon();
    const audio = fauxAudio();
    fenetre.AudioContext = function () {
      return audio;
    };
    const { jeu } = lancer({ fenetre });
    await attendre();
    const bouton = document.querySelector('#son');
    expect(bouton.textContent).toBe('Activer le son');
    expect(jeu.modules.sons.actif).toBe(false);
    bouton.click();
    await attendre();
    await attendre();
    expect(bouton.textContent).toBe('Couper le son');
  });
});

describe('lancerJeu : le final de 16 h 39', () => {
  it('la vingtième luciole lance le final : horloge à 16:39, musée allumé, plaque puis retour au clavier', () => {
    const { jeu, fenetre, images } = lancer();
    images(4);
    document.dispatchEvent(new CustomEvent('luciole-trouvee', { detail: { trouvees: 19, total: 20 } }));
    expect(jeu.final.actif).toBe(false);
    document.dispatchEvent(new CustomEvent('luciole-trouvee', { detail: { trouvees: 20, total: 20 } }));
    expect(jeu.final.actif).toBe(true);
    images(240);
    expect(jeu.torche.zero.value).toBe(1);
    clavier(fenetre, 'keydown', 'Enter');
    expect(jeu.final.etape).toBe('retour');
    clavier(fenetre, 'keydown', 'KeyE');
    expect(jeu.final.etape).toBe('fini');
  });

  it('?final=1 le joue dès que le musée est jouable', () => {
    const { jeu, images } = lancer({ params: 'final=1' });
    images(6);
    expect(jeu.final.actif).toBe(true);
  });
});

describe('lancerJeu : le ciel d’un module', () => {
  it('ses textures partent au GPU par la file, ses programmes sont compilés, puis il entre en scène', async () => {
    let ctxModule = null;
    ici.renderer = fauxRenderer();
    ici.renderer.initTexture = vi.fn();
    const canvas = preparerPage();
    const jeu = lancerJeu({
      canvas,
      doc: document,
      fenetre: fausseFenetre(),
      importerJetons: jetonsFactices,
      importerModule: async (url) => ({ default: url.includes('monde') ? { nom: 'monde', zones: ['hall'], monter: (c) => (ctxModule = c) } : null }),
    });
    let now = 1000;
    const images = (n) => {
      for (let i = 0; i < n; i++) ici.renderer.boucle((now += 16));
    };
    images(2);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    const texture = new THREE.Texture();
    const ciel = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: texture }));
    const fait = ctxModule.environnement.ciel(ciel);
    expect(ciel.parent).toBeNull();
    for (let i = 0; i < 20 && !ciel.parent; i++) {
      images(1);
      await new Promise((r) => setTimeout(r, 0));
    }
    await fait;
    expect(ici.renderer.initTexture).toHaveBeenCalledWith(texture);
    expect(ciel.parent).toBe(jeu.moteur.scene);
  });
});

describe('lancerJeu : le carnet de visite', () => {
  it('débloque les succès de la 3D : luciole, réveils, salle entière, tout le musée, vingt Nuits', async () => {
    const debloques = [];
    const importerSucces = vi.fn(async () => ({ succes: { debloquer: (id) => debloques.push(id) } }));
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    const jeu = lancerJeu({ canvas, doc: document, fenetre: fausseFenetre(), importerJetons: jetonsFactices, importerModule: async () => ({ default: null }), importerSucces });
    let now = 1000;
    for (let i = 0; i < 4; i++) ici.renderer.boucle((now += 16));
    document.dispatchEvent(new CustomEvent('luciole-trouvee', { detail: { trouvees: 1, total: 20 } }));
    // tout le hall réveillé
    for (const oe of jeu.monde.oeuvres) jeu.reveil.maj(oe.oeuvre.id, 1, 10);
    document.dispatchEvent(new CustomEvent('luciole-trouvee', { detail: { trouvees: 20, total: 20 } }));
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(debloques).toContain('premiere-luciole');
    expect(debloques).toContain('premier-reveil');
    expect(debloques).toContain('vingt-nuits');
  });

  it('sans /succes.js, rien ne casse', async () => {
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    lancerJeu({ canvas, doc: document, fenetre: fausseFenetre(), importerJetons: jetonsFactices, importerModule: async () => ({ default: null }), importerSucces: async () => Promise.reject(new Error('404')) });
    expect(() => document.dispatchEvent(new CustomEvent('luciole-trouvee', { detail: { trouvees: 1, total: 20 } }))).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});

describe('lancerJeu : les visites thématiques', () => {
  it('/musee/?parcours=<id> mène d’œuvre en salle, avec la phrase du gardien', async () => {
    const fenetre = fausseFenetre({ search: '?parcours=jury' });
    const visites = [{ id: 'jury', titre: 'La visite du jury', etapes: [{ oeuvre: 'tuile-mer-2034', transition: 'La mer.' }, { salle: 'espace', transition: 'L’espace.' }] }];
    fenetre.fetch = vi.fn(async (url) => ({ ok: true, json: async () => (String(url) === '/api/musee' ? { salles: [], oeuvres: [], editions: [], visites } : { total: 1 }) }));
    const { jeu, fenetre: f, images } = lancer({ fenetre });
    await jeu.fiches;
    images(2);
    expect(jeu.guidage.proposition).toMatchObject({ id: 'tuile-mer-2034', transition: 'La mer.' });
    clavier(f, 'keydown', 'Enter');
    expect(jeu.guidage.proposition).toMatchObject({ salle: 'espace' });
    clavier(f, 'keydown', 'Enter');
    images(1);
    const finale = jeu.salles.plan.places.find((s) => s.id === 'espace');
    expect(jeu.moteur.camera.position.z).toBeLessThan(finale.z1);
    expect(jeu.moteur.camera.position.z).toBeGreaterThan(finale.z0);
  });
});

describe('la manette contextuelle', () => {
  it('propose ce qu’il faut selon la situation', () => {
    expect(contexteManette({ guidage: { ouverte: true } })).toMatchObject({ mode: 'question', actions: [{ id: 'a' }, { id: 'menu' }] });
    expect(contexteManette({ guidage: { ouverte: false }, final: { etape: 'retour' } })).toMatchObject({ mode: 'final' });
    expect(contexteManette({ guidage: {}, final: { etape: 'fini' }, assis: true })).toMatchObject({ mode: 'assis', actions: [{ id: 'menu' }] });
    expect(contexteManette({ borne: { titre: 'Parler au guide' } })).toMatchObject({ mode: 'libre', titre: 'Parler au guide', actions: [{ libelle: 'Ouvrir' }] });
    expect(contexteManette({ module: { mode: 'casino-machine', titre: 'Machine', actions: [] }, assis: true })).toMatchObject({ mode: 'casino-machine' });
    expect(contexteManette({ invite: { libelle: 's’asseoir' } })).toMatchObject({ titre: 's’asseoir', actions: [{ libelle: 'Y aller' }] });
    expect(contexteManette({})).toEqual({ mode: 'libre', titre: '', actions: [] });
    expect(contexteManette({ assis: true, actionsAssis: [{ id: 'miser', libelle: 'Miser' }] }).actions.map((x) => x.id)).toEqual(['miser', 'menu']);
  });

  it('le jeu l’annonce à chaque changement, pas à chaque image', () => {
    const recus = [];
    document.addEventListener('manette-contexte', (e) => recus.push(e.detail.mode));
    const { jeu, fenetre, images } = lancer();
    images(5);
    expect(recus).toEqual(['libre']);
    jeu.modules.assise.prendre({ position: { x: 0, y: 1.2, z: 5 } });
    images(5);
    expect(recus).toEqual(['libre', 'assis']);
    // la manette d'un module passe avant, et ses boutons lui reviennent, appui et relâché
    const actions = [];
    jeu.modules.manette.contexte({ mode: 'casino-machine', titre: 'Machine', actions: [{ id: 'levier', libelle: 'Tirer', style: 'principal' }], surAction: (id, appui) => actions.push([id, appui]) });
    images(2);
    expect(recus.at(-1)).toBe('casino-machine');
    manette(fenetre, { type: 'bouton', id: 'levier', appui: true });
    manette(fenetre, { type: 'bouton', id: 'levier', appui: false });
    expect(actions).toEqual([
      ['levier', true],
      ['levier', false],
    ]);
    // au lever, retour au mode libre
    jeu.modules.assise.rendre();
    images(2);
    expect(recus.at(-1)).toBe('libre');
  });
});

describe('lancerJeu : assis, la manette parle au module', () => {
  it('A et les boutons du module vont au module assis ; menu relève toujours', () => {
    const { jeu, fenetre, images } = lancer();
    images(4);
    const recus = [];
    jeu.modules.assise.prendre({ position: { x: 0, y: 1.2, z: 5 }, actions: [{ id: 'miser', libelle: 'Miser' }], surAction: (id) => recus.push(id) > 0 });
    manette(fenetre, { type: 'bouton', id: 'a', appui: true });
    manette(fenetre, { type: 'bouton', id: 'miser', appui: true });
    manette(fenetre, { type: 'bouton', id: 'miser', appui: false });
    expect(recus).toEqual(['a', 'miser']);
    const allumee = jeu.torche.allumee;
    manette(fenetre, { type: 'bouton', id: 'lampe', appui: true });
    expect(recus).toEqual(['a', 'miser', 'lampe']);
    expect(jeu.torche.allumee).toBe(allumee);
    manette(fenetre, { type: 'bouton', id: 'menu', appui: true });
    expect(jeu.modules.assise.assis).toBe(false);
    // debout, un id inconnu ne fait rien
    manette(fenetre, { type: 'bouton', id: 'miser', appui: true });
    expect(recus).toHaveLength(3);
  });
});

describe('lancerJeu : l’interface et ses réglages', () => {
  it('branche l’interface, lui donne réglages, voyage, plan et reprise ; applique les réglages au regard', async () => {
    let ctxI = null;
    const importerModule = vi.fn(async (url) => ({ default: url.includes('interface') ? { nom: 'interface', monter: (c) => (ctxI = c) } : null }));
    const { jeu, fenetre, images } = lancer({ importerModule });
    images(3);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(importerModule).toHaveBeenCalledWith('/musee/interface/interface.js');
    expect(ctxI.reglages).toBe(jeu.reglages);
    await jeu.fiches;
    expect(ctxI.planActuel()).toBe(jeu.salles.plan);
    jeu.modules.assise.prendre({ position: { x: 0, y: 1.2, z: 5 } });
    expect(ctxI.aller({ x: 1, z: -2, yaw: 0.5 })).toBe(true);
    expect(jeu.modules.assise.assis).toBe(false);
    images(1);
    expect(jeu.moteur.camera.position.x).toBeCloseTo(1, 6);
    expect(jeu.etat.yaw).toBeCloseTo(0.5, 6);
    ctxI.aller({ x: 0, z: 0 });
    // reprise de visite : des œuvres comptées, sans événement
    const evenements = [];
    document.addEventListener('souvenir-reveille', () => evenements.push(1));
    expect(ctxI.reveil.restaurer(['a', 'b', 3])).toBe(2);
    expect(ctxI.reveil.trouvees).toBe(2);
    expect(ctxI.reveil.etat('a').reveils).toBe(1);
    expect(evenements).toEqual([]);
    // le curseur du téléphone règle la sensibilité de la manette ; l'inversion retourne l'axe vertical
    manette(fenetre, { type: 'sensibilite', sens: 2 });
    expect(jeu.reglages.valeurs['regard.manette']).toBe(2);
    jeu.reglages.definir('regard.inverser', true);
    jeu.etat.pitch = 0;
    manette(fenetre, { type: 'inclinaison', x: 0, y: -1 });
    images(20);
    manette(fenetre, { type: 'inclinaison', x: 0, y: 0 });
    expect(jeu.etat.pitch).toBeLessThan(0);
    // Échap qui relève le visiteur est marqué comme utilisé
    jeu.modules.assise.prendre({ position: { x: 0, y: 1.2, z: 5 } });
    const echap = new KeyboardEvent('keydown', { code: 'Escape', cancelable: true });
    fenetre.dispatchEvent(echap);
    expect(echap.defaultPrevented).toBe(true);
    const libre = new KeyboardEvent('keydown', { code: 'Escape', cancelable: true });
    fenetre.dispatchEvent(libre);
    expect(libre.defaultPrevented).toBe(false);
  });
});

describe('lancerJeu : regard imposé, souris verrouillée', () => {
  it('un téléport ou une assise garde son regard malgré la souris verrouillée', () => {
    ici.renderer = fauxRenderer();
    const canvas = preparerPage();
    verrou(canvas);
    const jeu = lancerJeu({ canvas, doc: document, fenetre: fausseFenetre(), params: new URLSearchParams(), importerJetons: jetonsFactices, importerModule: async () => ({ default: null }) });
    let now = 1000;
    const images = (n) => {
      for (let i = 0; i < n; i++) ici.renderer.boucle((now += 16));
    };
    images(3);
    jeu.teleporter(0, 2, 1.2, 0);
    images(5);
    expect(jeu.etat.yaw).toBeCloseTo(1.2, 6);
    jeu.modules.assise.prendre({ position: { x: 0, y: 1.2, z: 3 }, regard: { yaw: -0.7, pitch: -0.3 } });
    images(5);
    expect(jeu.etat.yaw).toBeCloseTo(-0.7, 6);
    expect(jeu.etat.pitch).toBeCloseTo(-0.3, 6);
  });
});

describe('lancerJeu : l’ancre d’une salle', () => {
  it('/musee/#salle-<id> pose le visiteur à l’entrée de la salle, regard vers l’intérieur', async () => {
    const fenetre = fausseFenetre();
    fenetre.location.hash = '#salle-espace';
    const { jeu, images } = lancer({ fenetre });
    await jeu.fiches;
    images(1);
    const espace = jeu.salles.plan.places.find((s) => s.id === 'espace');
    const { x, z } = jeu.moteur.camera.position;
    expect(x).toBeGreaterThanOrEqual(espace.x0);
    expect(x).toBeLessThanOrEqual(espace.x1);
    expect(Math.hypot(x - espace.porte.x, z - espace.porte.z)).toBeCloseTo(1.5, 6);
    expect(jeu.allerA('#salle-inconnue')).toBe(false);
  });
});
