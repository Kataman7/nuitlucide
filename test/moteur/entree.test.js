// @vitest-environment happy-dom
// Tests de www/musee/moteur/entree.js : l'entrée du musée ne charge rien avant le clic, verrouille la souris
// dans le geste, se replie sans WebGL et se remet d'un chargement raté. Le chargement de la 3D est simulé.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// le vrai jeu (three, WebGL) est remplacé : on vérifie seulement qu'il est chargé à la demande
vi.mock('../../www/musee/moteur/jeu.js', () => ({ lancerJeu: vi.fn(() => 'jeu lancé') }));

let sansWebGL;
let monterEntree;

beforeAll(async () => {
  // pas de démarrage automatique à l'import : chaque test monte sa propre entrée
  globalThis.__sansDemarrage = true;
  ({ sansWebGL, monterEntree } = await import('../../www/musee/moteur/entree.js'));
});

afterEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
  vi.restoreAllMocks();
});

const flush = () => new Promise((r) => setTimeout(r, 0));

// la page d'entrée, avec un document qui fabrique des canevas avec ou sans WebGL 2
function page({ webgl = true, bouton = true, scene = true, message = true } = {}) {
  document.body.innerHTML = [
    bouton ? '<button id="entrer" type="button">Entrer</button><button id="entrer-sans-son" type="button">Sans le son</button>' : '',
    scene ? '<canvas id="scene"></canvas>' : '',
    message ? '<p id="message"></p>' : '',
  ].join('');
  const canvas = document.querySelector('#scene');
  if (canvas) canvas.requestPointerLock = vi.fn(() => Promise.resolve());
  const doc = {
    body: document.body,
    querySelector: (s) => document.querySelector(s),
    createElement: (t) => (t === 'canvas' ? { getContext: (type) => (webgl && type === 'webgl2' ? {} : null) } : document.createElement(t)),
  };
  return { doc, canvas, bouton: document.querySelector('#entrer'), message: document.querySelector('#message') };
}

const media = (requetes) => ({ matchMedia: (q) => ({ matches: requetes.includes(q) }) });
// fenêtres neuves à chaque test : l'entrée y range le jeu lancé (fenetre.__musee)
let souris;
let ecranTactile;
beforeEach(() => {
  souris = media(['(pointer: fine)']);
  ecranTactile = media(['(pointer: coarse)']);
});

function jeuSimule(resultat = { arreter: () => {} }) {
  const lancerJeu = vi.fn(() => resultat);
  const charger = vi.fn(async () => ({ lancerJeu }));
  return { lancerJeu, charger, resultat };
}

describe('détection de WebGL', () => {
  const docAvec = (canevas) => ({ createElement: () => canevas });

  it('voit WebGL 2 quand le canevas le fournit', () => {
    expect(sansWebGL(docAvec({ getContext: (t) => (t === 'webgl2' ? {} : null) }))).toBe(false);
  });

  it('se replie sans WebGL 2, même avec WebGL 1', () => {
    expect(sansWebGL(docAvec({ getContext: (t) => (t === 'webgl' ? {} : null) }))).toBe(true);
    expect(sansWebGL(docAvec({ getContext: () => null }))).toBe(true);
  });

  it('se replie quand le canevas n’a pas de getContext', () => {
    expect(sansWebGL(docAvec({}))).toBe(true);
  });

  it('interroge le document courant par défaut (happy-dom n’a pas de WebGL)', () => {
    expect(sansWebGL()).toBe(true);
  });
});

describe('montage de l’entrée', () => {
  it('ne monte rien sans bouton ou sans scène', () => {
    expect(monterEntree({ doc: page({ bouton: false }).doc, fenetre: souris })).toBeNull();
    expect(monterEntree({ doc: page({ scene: false }).doc, fenetre: souris })).toBeNull();
  });

  it('marque la page tactile pour un pointeur grossier seul', () => {
    const { doc } = page();
    monterEntree({ doc, fenetre: ecranTactile });
    expect(document.body.classList.contains('tactile')).toBe(true);
  });

  it('ne marque pas tactile une souris, un écran mixte ou un navigateur sans matchMedia', () => {
    for (const fenetre of [souris, media(['(pointer: coarse)', '(pointer: fine)']), {}]) {
      document.body.classList.add('tactile');
      const { doc } = page();
      monterEntree({ doc, fenetre });
      expect(document.body.classList.contains('tactile')).toBe(false);
    }
  });

  it('ne charge rien avant le clic', () => {
    const { doc } = page();
    const { charger } = jeuSimule();
    monterEntree({ doc, fenetre: souris, charger });
    expect(charger).not.toHaveBeenCalled();
    expect(document.body.classList.contains('en-visite')).toBe(false);
  });

  it('se monte sur la page courante par défaut', () => {
    page();
    const entree = monterEntree();
    expect(typeof entree.entrer).toBe('function');
  });
});

describe('entrer dans le musée', () => {
  it('verrouille la souris dans le geste, puis charge et lance le jeu', async () => {
    const { doc, canvas } = page();
    const { charger, lancerJeu, resultat } = jeuSimule();
    const entree = monterEntree({ doc, fenetre: souris, charger });
    const promesse = entree.entrer();
    expect(document.body.classList.contains('en-visite')).toBe(true);
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
    expect(canvas.requestPointerLock.mock.invocationCallOrder[0]).toBeLessThan(charger.mock.invocationCallOrder[0]);
    expect(await promesse).toBe(resultat);
    expect(lancerJeu).toHaveBeenCalledWith({ canvas, doc, fenetre: souris, audio: null });
    // le jeu lancé reste joignable depuis la fenêtre
    expect(souris.__musee).toBe(resultat);
  });

  it('« Entrer avec le son » crée le contexte audio dans le clic ; « sans le son », aucun', async () => {
    const { doc, canvas } = page();
    const { charger, lancerJeu } = jeuSimule();
    class FauxContexte {
      resume = vi.fn(() => Promise.resolve());
    }
    const fenetre = { ...souris, AudioContext: FauxContexte };
    monterEntree({ doc, fenetre, charger });
    document.querySelector('#entrer').click();
    await new Promise((r) => setTimeout(r, 0));
    const { audio } = lancerJeu.mock.calls[0][0];
    expect(audio).toBeInstanceOf(FauxContexte);
    expect(audio.resume).toHaveBeenCalled();
    // un contexte qui refuse de naître : on entre quand même, sans le son
    const casse = page();
    const autre = jeuSimule();
    monterEntree({ doc: casse.doc, fenetre: { ...souris, AudioContext: class {
      constructor() {
        throw new Error('refus');
      }
    } }, charger: autre.charger });
    document.querySelector('#entrer').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(autre.lancerJeu.mock.calls[0][0].audio).toBeNull();
    // sans le son
    const sans = page();
    const troisieme = jeuSimule();
    monterEntree({ doc: sans.doc, fenetre: { ...souris, AudioContext: FauxContexte }, charger: troisieme.charger });
    document.querySelector('#entrer-sans-son').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(troisieme.lancerJeu.mock.calls[0][0]).toMatchObject({ canvas: sans.canvas, audio: null });
    expect(canvas).toBeDefined();
  });

  it('charge jeu.js à la demande par défaut', async () => {
    const { doc, canvas } = page();
    const { lancerJeu } = await import('../../www/musee/moteur/jeu.js');
    lancerJeu.mockClear();
    const entree = monterEntree({ doc, fenetre: souris });
    expect(lancerJeu).not.toHaveBeenCalled();
    expect(await entree.entrer()).toBe('jeu lancé');
    expect(souris.__musee).toBe('jeu lancé');
    expect(lancerJeu).toHaveBeenCalledWith({ canvas, doc, fenetre: souris, audio: null });
  });

  it('ne lance le jeu qu’une fois, même sur plusieurs clics', async () => {
    const { doc } = page();
    const { charger, lancerJeu } = jeuSimule();
    const entree = monterEntree({ doc, fenetre: souris, charger });
    const premiere = entree.entrer();
    expect(entree.entrer()).toBe(premiere);
    await premiere;
    expect(entree.entrer()).toBe(premiere);
    expect(charger).toHaveBeenCalledTimes(1);
    expect(lancerJeu).toHaveBeenCalledTimes(1);
  });

  it('ne demande pas le verrou de la souris sur écran tactile', async () => {
    const { doc, canvas } = page();
    const { charger } = jeuSimule();
    await monterEntree({ doc, fenetre: ecranTactile, charger }).entrer();
    expect(canvas.requestPointerLock).not.toHaveBeenCalled();
    expect(charger).toHaveBeenCalledTimes(1);
  });

  it('continue si le verrou est refusé, qu’il échoue tout de suite ou plus tard', async () => {
    const { charger } = jeuSimule();
    const refus = page();
    refus.canvas.requestPointerLock = vi.fn(() => Promise.reject(new Error('refusé')));
    await monterEntree({ doc: refus.doc, fenetre: souris, charger }).entrer();

    const exception = page();
    exception.canvas.requestPointerLock = vi.fn(() => {
      throw new Error('pas dans un geste');
    });
    await monterEntree({ doc: exception.doc, fenetre: souris, charger }).entrer();

    // anciens navigateurs : pas de promesse, ou pas de verrou du tout
    const ancien = page();
    ancien.canvas.requestPointerLock = vi.fn(() => undefined);
    await monterEntree({ doc: ancien.doc, fenetre: souris, charger }).entrer();
    const sansVerrou = page();
    sansVerrou.canvas.requestPointerLock = undefined;
    await monterEntree({ doc: sansVerrou.doc, fenetre: souris, charger }).entrer();

    expect(charger).toHaveBeenCalledTimes(4);
    await flush();
  });

  it('propose la visite sans 3D quand WebGL manque, sans rien charger', async () => {
    const { doc, canvas, message } = page({ webgl: false });
    const { charger } = jeuSimule();
    const entree = monterEntree({ doc, fenetre: souris, charger });
    expect(await entree.entrer()).toBeNull();
    expect(message.textContent).toBe('Ton navigateur ne peut pas afficher la 3D. La visite sans 3D raconte les mêmes souvenirs.');
    expect(document.body.classList.contains('en-visite')).toBe(false);
    expect(canvas.requestPointerLock).not.toHaveBeenCalled();
    expect(charger).not.toHaveBeenCalled();
  });

  it('se replie sans WebGL même sans zone de message', async () => {
    const { doc } = page({ webgl: false, message: false });
    expect(await monterEntree({ doc, fenetre: souris, charger: vi.fn() }).entrer()).toBeNull();
  });
});

describe('chargement raté', () => {
  it('quitte la visite, prévient et laisse réessayer', async () => {
    const { doc, message } = page();
    const panne = new Error('réseau coupé');
    const { lancerJeu, resultat } = jeuSimule();
    const charger = vi.fn().mockRejectedValueOnce(panne).mockResolvedValueOnce({ lancerJeu });
    const entree = monterEntree({ doc, fenetre: souris, charger });
    await expect(entree.entrer()).rejects.toBe(panne);
    expect(document.body.classList.contains('en-visite')).toBe(false);
    expect(message.textContent).toBe('Le musée n’a pas pu s’ouvrir. La visite sans 3D reste disponible.');
    expect(souris).not.toHaveProperty('__musee');
    // deuxième essai : on recharge pour de bon
    expect(await entree.entrer()).toBe(resultat);
    expect(charger).toHaveBeenCalledTimes(2);
    expect(document.body.classList.contains('en-visite')).toBe(true);
  });

  it('traite comme une panne un module sans lancerJeu ou un lancement qui échoue', async () => {
    const vide = page();
    await expect(monterEntree({ doc: vide.doc, fenetre: souris, charger: async () => ({}) }).entrer()).rejects.toThrow(TypeError);
    expect(vide.message.textContent).toMatch(/n’a pas pu s’ouvrir/);

    const casse = page();
    const charger = async () => ({
      lancerJeu: () => {
        throw new Error('shader');
      },
    });
    await expect(monterEntree({ doc: casse.doc, fenetre: souris, charger }).entrer()).rejects.toThrow('shader');
    expect(document.body.classList.contains('en-visite')).toBe(false);
  });

  it('échoue proprement même sans zone de message', async () => {
    const { doc } = page({ message: false });
    const entree = monterEntree({ doc, fenetre: souris, charger: () => Promise.reject(new Error('404')) });
    await expect(entree.entrer()).rejects.toThrow('404');
  });
});

describe('bouton Entrer', () => {
  it('lance la visite au clic', async () => {
    const { doc, bouton } = page();
    const { charger, lancerJeu } = jeuSimule();
    monterEntree({ doc, fenetre: souris, charger });
    bouton.click();
    await flush();
    expect(charger).toHaveBeenCalledTimes(1);
    expect(lancerJeu).toHaveBeenCalledTimes(1);
  });

  it('avale l’erreur d’un chargement raté (le message suffit)', async () => {
    const { doc, bouton, message } = page();
    const charger = vi.fn(() => Promise.reject(new Error('hors ligne')));
    monterEntree({ doc, fenetre: souris, charger });
    bouton.click();
    await flush();
    expect(charger).toHaveBeenCalledTimes(1);
    expect(message.textContent).toMatch(/n’a pas pu s’ouvrir/);
  });
});

describe('démarrage automatique', () => {
  it('monte l’entrée tout seul quand la page a un bouton #entrer', async () => {
    page();
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(pointer: coarse)' }));
    vi.resetModules();
    delete globalThis.__sansDemarrage;
    try {
      await import('../../www/musee/moteur/entree.js');
    } finally {
      globalThis.__sansDemarrage = true;
    }
    // seul monterEntree() touche à la classe tactile : il a bien tourné à l'import
    expect(document.body.classList.contains('tactile')).toBe(true);
    expect(document.body.classList.contains('en-visite')).toBe(false);
  });

  it('ne démarre pas quand la page le demande', async () => {
    page();
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(pointer: coarse)' }));
    vi.resetModules();
    await import('../../www/musee/moteur/entree.js');
    expect(document.body.classList.contains('tactile')).toBe(false);
  });
});
