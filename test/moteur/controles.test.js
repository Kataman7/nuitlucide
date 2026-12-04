// @vitest-environment happy-dom
// Tests de www/musee/moteur/controles.js : touches, intention de marche, vitesse lissée, regard,
// joystick tactile, gyroscope (avec et sans autorisation iOS) et lien avec la caméra three.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  actionBouton,
  courbeStick,
  regarderManette,
  COURSE,
  MARCHE,
  TANGAGE_MAX,
  actionDe,
  activerGyroscope,
  avancer,
  balancement,
  brancherClavier,
  brancherTactile,
  creerEtat,
  intention,
  lireCamera,
  orienterCamera,
  quaternionAppareil,
  suiviGyroscope,
  tourner,
  vecteurJoystick,
} from '../../www/musee/moteur/controles.js';

const DEG = Math.PI / 180;

// une cible d'événements qui garde ses écouteurs pour les appeler à la main avec de simples objets
function fausseCible(extra = {}) {
  const ecouteurs = new Map();
  return {
    ecouteurs,
    addEventListener: vi.fn((type, f) => ecouteurs.set(type, f)),
    removeEventListener: vi.fn((type, f) => {
      if (ecouteurs.get(type) === f) ecouteurs.delete(type);
    }),
    emettre: (type, e) => ecouteurs.get(type)?.(e),
    ...extra,
  };
}

const direction = (q) => new THREE.Vector3(0, 0, -1).applyQuaternion(q);
const haut = (q) => new THREE.Vector3(0, 1, 0).applyQuaternion(q);
function procheDe(v, x, y, z) {
  expect(v.x).toBeCloseTo(x, 9);
  expect(v.y).toBeCloseTo(y, 9);
  expect(v.z).toBeCloseTo(z, 9);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('touches', () => {
  it('lit la position physique : ZQSD en AZERTY et WASD en QWERTY donnent les mêmes codes', () => {
    expect(actionDe({ code: 'KeyW', key: 'z' })).toBe('avant');
    expect(actionDe({ code: 'KeyA', key: 'q' })).toBe('gauche');
    expect(actionDe({ code: 'KeyS', key: 's' })).toBe('arriere');
    expect(actionDe({ code: 'KeyD', key: 'd' })).toBe('droite');
  });

  it('comprend les flèches et les deux touches Maj', () => {
    expect(actionDe({ code: 'ArrowUp' })).toBe('avant');
    expect(actionDe({ code: 'ArrowDown' })).toBe('arriere');
    expect(actionDe({ code: 'ArrowLeft' })).toBe('gauche');
    expect(actionDe({ code: 'ArrowRight' })).toBe('droite');
    expect(actionDe({ code: 'ShiftLeft' })).toBe('courir');
    expect(actionDe({ code: 'ShiftRight' })).toBe('courir');
  });

  it('se rabat sur le caractère quand le code est inconnu, majuscules comprises', () => {
    expect(actionDe({ code: '', key: 'Z' })).toBe('avant');
    expect(actionDe({ code: 'Unidentified', key: 'q' })).toBe('gauche');
    expect(actionDe({ key: 'w' })).toBe('avant');
    expect(actionDe({ key: 'a' })).toBe('gauche');
  });

  it('rend null pour une touche sans rôle', () => {
    expect(actionDe({ code: 'KeyX', key: 'x' })).toBeNull();
    expect(actionDe({})).toBeNull();
  });
});

describe('état et intention de marche', () => {
  it('part immobile, regard donné ou droit devant', () => {
    expect(creerEtat()).toEqual({ actions: new Set(), yaw: 0, pitch: 0, vx: 0, vz: 0, joystick: { x: 0, y: 0 }, pas: 0, courirTactile: false, elan: 0 });
    expect(creerEtat({ yaw: 1, pitch: -0.5 })).toMatchObject({ yaw: 1, pitch: -0.5 });
  });

  it('ne veut rien sans touche', () => {
    expect(intention(creerEtat())).toEqual({ x: 0, z: 0, courir: false });
  });

  it('avance, recule et court', () => {
    const etat = creerEtat();
    etat.actions.add('avant');
    expect(intention(etat)).toEqual({ x: 0, z: 1, courir: false });
    etat.actions.add('courir');
    expect(intention(etat).courir).toBe(true);
    etat.actions.clear();
    etat.actions.add('arriere');
    etat.actions.add('gauche');
    const i = intention(etat);
    expect(i.x).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(i.z).toBeCloseTo(-Math.SQRT1_2, 12);
  });

  it('ramène la diagonale à une longueur de 1', () => {
    const etat = creerEtat();
    etat.actions.add('avant');
    etat.actions.add('droite');
    const { x, z } = intention(etat);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 12);
    expect(x).toBeCloseTo(z, 12);
  });

  it('additionne le joystick (y vers le bas de l’écran = recul)', () => {
    const etat = creerEtat();
    etat.joystick = { x: 0.3, y: -0.4 };
    expect(intention(etat)).toEqual({ x: 0.3, z: 0.4, courir: false });
    etat.actions.add('avant');
    const { x, z } = intention(etat);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 12);
  });
});

describe('vitesse lissée', () => {
  it('accélère en douceur vers la vitesse de marche, droit devant (−z)', () => {
    const etat = creerEtat();
    etat.actions.add('avant');
    const premier = avancer(etat, 1 / 60);
    expect(premier.dx).toBe(0);
    expect(premier.dz).toBeLessThan(0);
    expect(-etat.vz).toBeLessThan(MARCHE / 4);
    for (let i = 0; i < 240; i++) avancer(etat, 1 / 60);
    expect(etat.vz).toBeCloseTo(-MARCHE, 6);
    expect(etat.vx).toBe(0);
  });

  it('court plus vite avec Maj', () => {
    const etat = creerEtat();
    etat.actions.add('avant');
    etat.actions.add('courir');
    for (let i = 0; i < 240; i++) avancer(etat, 1 / 60);
    expect(etat.vz).toBeCloseTo(-COURSE, 6);
  });

  it('tourne la marche avec le regard : un quart de tour à gauche mène vers −x', () => {
    const etat = creerEtat({ yaw: Math.PI / 2 });
    etat.actions.add('avant');
    const { dx, dz } = avancer(etat, 1);
    expect(dx).toBeLessThan(-1.8);
    expect(Math.abs(dz)).toBeLessThan(1e-3);
  });

  it('va à droite vers +x quand le regard est droit', () => {
    const etat = creerEtat();
    etat.actions.add('droite');
    expect(avancer(etat, 1).dx).toBeGreaterThan(1.8);
  });

  it('suit une réactivité donnée', () => {
    const lent = creerEtat();
    const vif = creerEtat();
    lent.actions.add('avant');
    vif.actions.add('avant');
    avancer(lent, 0.1, { acceleration: 2 });
    avancer(vif, 0.1, { acceleration: 30 });
    expect(-lent.vz).toBeLessThan(-vif.vz);
  });

  it('s’arrête sans glissade : une vitesse infime tombe à zéro', () => {
    const etat = creerEtat();
    etat.vx = 5e-5;
    etat.vz = -5e-5;
    expect(avancer(etat, 0)).toEqual({ dx: 0, dz: 0 });
    expect(etat.vx).toBe(0);
    expect(etat.vz).toBe(0);
  });

  it('compte la distance parcourue pour le balancement', () => {
    const etat = creerEtat();
    etat.actions.add('avant');
    let total = 0;
    for (let i = 0; i < 30; i++) {
      const { dx, dz } = avancer(etat, 1 / 30);
      total += Math.hypot(dx, dz);
    }
    expect(etat.pas).toBeCloseTo(total, 12);
    expect(etat.pas).toBeGreaterThan(0.5);
  });
});

describe('regard et balancement', () => {
  it('tourne à la souris : vers la droite diminue le lacet', () => {
    const etat = creerEtat();
    tourner(etat, 100, 50);
    expect(etat.yaw).toBeCloseTo(-0.22, 12);
    expect(etat.pitch).toBeCloseTo(-0.11, 12);
    tourner(etat, -10, 0, 0.1);
    expect(etat.yaw).toBeCloseTo(0.78, 12);
  });

  it('bloque le tangage avant la verticale', () => {
    const etat = creerEtat();
    tourner(etat, 0, -1e6);
    expect(etat.pitch).toBe(TANGAGE_MAX);
    tourner(etat, 0, 1e6);
    expect(etat.pitch).toBe(-TANGAGE_MAX);
  });

  it('ne balance pas la tête à l’arrêt', () => {
    const etat = creerEtat();
    etat.pas = 0.37;
    expect(Math.abs(balancement(etat))).toBe(0);
  });

  it('balance de toute l’amplitude en courant, un peu moins en marchant', () => {
    const etat = creerEtat();
    etat.pas = Math.PI / 2 / 6.2; // sommet de la sinusoïde
    etat.vz = -COURSE;
    expect(balancement(etat)).toBeCloseTo(0.022, 12);
    expect(balancement(etat, 0.05)).toBeCloseTo(0.05, 12);
    etat.vz = -MARCHE;
    expect(balancement(etat)).toBeCloseTo(0.022 * (MARCHE / COURSE) * 1.6, 12);
  });
});

describe('joystick virtuel', () => {
  it('ignore les petits mouvements de la zone morte', () => {
    expect(vecteurJoystick(100, 100, 103, 104)).toEqual({ x: 0, y: 0 });
  });

  it('rend un vecteur proportionnel dans le disque', () => {
    expect(vecteurJoystick(100, 100, 128, 100)).toEqual({ x: 0.5, y: 0 });
    expect(vecteurJoystick(100, 100, 100, 72)).toEqual({ x: 0, y: -0.5 });
  });

  it('borne le vecteur au disque unité', () => {
    const v = vecteurJoystick(0, 0, 300, 400);
    expect(v.x).toBeCloseTo(0.6, 12);
    expect(v.y).toBeCloseTo(0.8, 12);
  });

  it('accepte un rayon et une zone morte personnalisés', () => {
    expect(vecteurJoystick(0, 0, 10, 0, 100, 0.2)).toEqual({ x: 0, y: 0 });
    expect(vecteurJoystick(0, 0, 50, 0, 100, 0.2)).toEqual({ x: 0.5, y: 0 });
  });
});

describe('orientation du téléphone', () => {
  it('regarde vers le sol quand le téléphone est posé à plat', () => {
    procheDe(direction(quaternionAppareil(0, 0, 0)), 0, -1, 0);
  });

  it('regarde droit devant quand le téléphone est tenu debout', () => {
    const q = quaternionAppareil(0, 90, 0);
    procheDe(direction(q), 0, 0, -1);
    procheDe(haut(q), 0, 1, 0);
  });

  it('suit la boussole (alpha)', () => {
    procheDe(direction(quaternionAppareil(90, 90, 0)), -1, 0, 0);
  });

  it('compense l’écran en paysage sans changer la direction du regard', () => {
    const q = quaternionAppareil(0, 90, 0, 90);
    procheDe(direction(q), 0, 0, -1);
    procheDe(haut(q), 1, 0, 0);
  });

  it('remplit le quaternion donné et le rend', () => {
    const q = new THREE.Quaternion();
    expect(quaternionAppareil(10, 20, 30, 0, q)).toBe(q);
    expect(q.length()).toBeCloseTo(1, 12);
  });
});

describe('suivi du gyroscope', () => {
  it('ne bouge rien à la première mesure, puis ajoute les variations', () => {
    const etat = creerEtat({ yaw: 0.5, pitch: 0.1 });
    const suivre = suiviGyroscope(etat);
    suivre(0, 90, 0);
    expect(etat).toMatchObject({ yaw: 0.5, pitch: 0.1 });
    suivre(10, 90, 0);
    expect(etat.yaw).toBeCloseTo(0.5 + 10 * DEG, 9);
    expect(etat.pitch).toBeCloseTo(0.1, 9);
    suivre(10, 100, 0);
    expect(etat.pitch).toBeCloseTo(0.1 + 10 * DEG, 9);
  });

  it('prend le chemin court au passage de 360° à 0°', () => {
    const etat = creerEtat();
    const suivre = suiviGyroscope(etat);
    suivre(359, 90, 0);
    suivre(1, 90, 0);
    expect(etat.yaw).toBeCloseTo(2 * DEG, 9);
  });

  it('bloque le tangage avant la verticale', () => {
    const etat = creerEtat({ pitch: 1.4 });
    const suivre = suiviGyroscope(etat);
    suivre(0, 90, 0);
    suivre(0, 120, 0);
    expect(etat.pitch).toBe(TANGAGE_MAX);
  });

  it('ignore une mesure incomplète', () => {
    const etat = creerEtat();
    const suivre = suiviGyroscope(etat);
    suivre(0, 90, 0);
    suivre(null, 90, 0);
    suivre(40, null, 0);
    suivre(40, 90, null);
    expect(etat.yaw).toBe(0);
    // la référence n'a pas bougé : la mesure suivante se compare à la dernière complète
    suivre(5, 90, 0);
    expect(etat.yaw).toBeCloseTo(5 * DEG, 9);
  });
});

describe('clavier', () => {
  it('écoute la fenêtre par défaut et empêche le défilement des flèches', () => {
    const etat = creerEtat();
    const detacher = brancherClavier(etat);
    const e = new KeyboardEvent('keydown', { code: 'ArrowUp', key: 'ArrowUp', cancelable: true });
    window.dispatchEvent(e);
    expect(etat.actions.has('avant')).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowUp', key: 'ArrowUp' }));
    expect(etat.actions.size).toBe(0);
    detacher();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', key: 'ArrowUp' }));
    expect(etat.actions.size).toBe(0);
  });

  it('ajoute et retire les actions, et vide tout à la perte du focus', () => {
    const etat = creerEtat();
    const cible = fausseCible();
    brancherClavier(etat, cible);
    const empeche = vi.fn();
    cible.emettre('keydown', { code: 'KeyW', key: 'z', preventDefault: empeche });
    cible.emettre('keydown', { code: 'ShiftLeft', key: 'Shift' });
    expect([...etat.actions]).toEqual(['avant', 'courir']);
    expect(empeche).toHaveBeenCalledTimes(1);
    cible.emettre('keyup', { code: 'ShiftLeft', key: 'Shift' });
    expect([...etat.actions]).toEqual(['avant']);
    cible.emettre('blur', {});
    expect(etat.actions.size).toBe(0);
  });

  it('laisse passer les touches sans rôle', () => {
    const etat = creerEtat();
    const cible = fausseCible();
    brancherClavier(etat, cible);
    const empeche = vi.fn();
    cible.emettre('keydown', { code: 'Tab', key: 'Tab', preventDefault: empeche });
    cible.emettre('keyup', { code: 'Tab', key: 'Tab' });
    expect(etat.actions.size).toBe(0);
    expect(empeche).not.toHaveBeenCalled();
  });

  it('transmet F (lampe) et E (interagir) sans les compter comme des déplacements', () => {
    const etat = creerEtat();
    const cible = fausseCible();
    const surAction = vi.fn();
    brancherClavier(etat, cible, { surAction });
    cible.emettre('keydown', { code: 'KeyF', key: 'f' });
    cible.emettre('keydown', { code: 'KeyE', key: 'e' });
    expect(surAction.mock.calls).toEqual([['lampe'], ['interagir']]);
    expect(etat.actions.size).toBe(0);
  });

  it('ne plante pas sur F sans écouteur d’action', () => {
    const etat = creerEtat();
    const cible = fausseCible();
    brancherClavier(etat, cible);
    expect(() => cible.emettre('keydown', { code: 'KeyF' })).not.toThrow();
  });

  it('se détache proprement', () => {
    const cible = fausseCible();
    const detacher = brancherClavier(creerEtat(), cible);
    expect(cible.ecouteurs.size).toBe(3);
    detacher();
    expect(cible.ecouteurs.size).toBe(0);
    expect(cible.removeEventListener).toHaveBeenCalledTimes(3);
  });
});

describe('tactile', () => {
  function brancher(options = {}) {
    const etat = creerEtat();
    const element = fausseCible();
    const surJoystick = vi.fn();
    const detacher = brancherTactile(etat, element, { largeur: () => 800, surJoystick, ...options });
    const doigt = (type, pointerId, clientX, clientY, pointerType = 'touch') => {
      const e = { pointerId, clientX, clientY, pointerType, preventDefault: vi.fn() };
      element.emettre(type, e);
      return e;
    };
    return { etat, element, surJoystick, detacher, doigt };
  }

  it('ignore la souris', () => {
    const { etat, surJoystick, doigt } = brancher();
    const e = doigt('pointerdown', 1, 100, 100, 'mouse');
    doigt('pointermove', 1, 200, 100, 'mouse');
    expect(surJoystick).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(etat.joystick).toEqual({ x: 0, y: 0 });
  });

  it('fait de la moitié gauche un joystick', () => {
    const { etat, surJoystick, doigt } = brancher();
    const e = doigt('pointerdown', 1, 100, 500);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(surJoystick).toHaveBeenLastCalledWith({ x: 100, y: 500 }, { x: 100, y: 500 });
    const m = doigt('pointermove', 1, 128, 500);
    expect(m.preventDefault).toHaveBeenCalled();
    expect(etat.joystick).toEqual({ x: 0.5, y: 0 });
    expect(surJoystick).toHaveBeenLastCalledWith({ x: 100, y: 500 }, { x: 128, y: 500 });
    // le vecteur se mesure toujours depuis l'origine du doigt
    doigt('pointermove', 1, 100, 472);
    expect(etat.joystick).toEqual({ x: 0, y: -0.5 });
    doigt('pointerup', 1, 100, 472);
    expect(etat.joystick).toEqual({ x: 0, y: 0 });
    expect(surJoystick).toHaveBeenLastCalledWith(null, null);
  });

  it('lit la sensibilité et l’inversion des réglages à chaque geste', () => {
    let k = 0.01;
    const { etat, doigt } = brancher({ sensibilite: () => k, inverser: () => true });
    doigt('pointerdown', 2, 600, 300);
    doigt('pointermove', 2, 650, 280);
    expect(etat.yaw).toBeCloseTo(-0.5, 12);
    expect(etat.pitch).toBeCloseTo(-0.2, 12);
    k = 0.02;
    doigt('pointermove', 2, 660, 280);
    expect(etat.yaw).toBeCloseTo(-0.7, 12);
  });

  it('fait de la moitié droite le regard, mouvement par mouvement', () => {
    const { etat, surJoystick, doigt } = brancher({ sensibilite: 0.01 });
    doigt('pointerdown', 2, 600, 300);
    doigt('pointermove', 2, 650, 280);
    expect(etat.yaw).toBeCloseTo(-0.5, 12);
    expect(etat.pitch).toBeCloseTo(0.2, 12);
    doigt('pointermove', 2, 660, 280);
    expect(etat.yaw).toBeCloseTo(-0.6, 12);
    doigt('pointercancel', 2, 660, 280);
    doigt('pointermove', 2, 900, 280);
    expect(etat.yaw).toBeCloseTo(-0.6, 12);
    expect(surJoystick).not.toHaveBeenCalled();
    expect(etat.joystick).toEqual({ x: 0, y: 0 });
  });

  it('n’accepte qu’un joystick à la fois : un second doigt à gauche regarde', () => {
    const { etat, surJoystick, doigt } = brancher();
    doigt('pointerdown', 1, 100, 500);
    doigt('pointerdown', 3, 50, 50);
    expect(surJoystick).toHaveBeenCalledTimes(1);
    doigt('pointermove', 3, 60, 50);
    expect(etat.yaw).toBeCloseTo(-10 * 0.0045, 12);
    expect(etat.joystick).toEqual({ x: 0, y: 0 });
    // le regard qui se lève ne remet pas le joystick à zéro
    doigt('pointermove', 1, 128, 500);
    doigt('pointerup', 3, 60, 50);
    expect(etat.joystick).toEqual({ x: 0.5, y: 0 });
  });

  it('ignore les doigts inconnus', () => {
    const { etat, surJoystick, doigt } = brancher();
    doigt('pointermove', 9, 300, 300);
    doigt('pointerup', 9, 300, 300);
    expect(etat).toMatchObject({ yaw: 0, pitch: 0, joystick: { x: 0, y: 0 } });
    expect(surJoystick).not.toHaveBeenCalled();
  });

  it('prend par défaut la largeur de la fenêtre', () => {
    const etat = creerEtat();
    const element = fausseCible();
    brancherTactile(etat, element);
    // 1 024 px de large dans happy-dom : x = 500 est à gauche
    element.emettre('pointerdown', { pointerId: 1, clientX: 500, clientY: 100, pointerType: 'touch' });
    element.emettre('pointermove', { pointerId: 1, clientX: 528, clientY: 100, pointerType: 'touch' });
    expect(etat.joystick).toEqual({ x: 0.5, y: 0 });
    element.emettre('pointerup', { pointerId: 1 });
    expect(etat.joystick).toEqual({ x: 0, y: 0 });
  });

  it('se détache proprement', () => {
    const { element, detacher } = brancher();
    expect([...element.ecouteurs.keys()]).toEqual(['pointerdown', 'pointermove', 'pointerup', 'pointercancel']);
    detacher();
    expect(element.ecouteurs.size).toBe(0);
  });
});

describe('activation du gyroscope', () => {
  function fausseFenetre({ requestPermission, ...extra } = {}) {
    const DOE = function DeviceOrientationEvent() {};
    if (requestPermission) DOE.requestPermission = requestPermission;
    return fausseCible({ DeviceOrientationEvent: DOE, ...extra });
  }

  it('renonce sans capteur d’orientation', async () => {
    const fenetre = fausseCible();
    expect(await activerGyroscope(creerEtat(), fenetre)).toBe(false);
    expect(fenetre.addEventListener).not.toHaveBeenCalled();
  });

  it('suit l’orientation sans demander d’autorisation hors iOS, puis se détache', async () => {
    const etat = creerEtat();
    const fenetre = fausseFenetre({ screen: { orientation: { angle: 0 } } });
    const detacher = await activerGyroscope(etat, fenetre);
    expect(typeof detacher).toBe('function');
    fenetre.emettre('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    fenetre.emettre('deviceorientation', { alpha: 30, beta: 90, gamma: 0 });
    expect(etat.yaw).toBeCloseTo(30 * DEG, 9);
    detacher();
    expect(fenetre.ecouteurs.has('deviceorientation')).toBe(false);
  });

  it('demande l’autorisation sur iOS et suit l’orientation si elle est donnée', async () => {
    const requestPermission = vi.fn(async () => 'granted');
    const etat = creerEtat();
    const fenetre = fausseFenetre({ requestPermission });
    const detacher = await activerGyroscope(etat, fenetre);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(typeof detacher).toBe('function');
    fenetre.emettre('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    fenetre.emettre('deviceorientation', { alpha: -20, beta: 90, gamma: 0 });
    expect(etat.yaw).toBeCloseTo(-20 * DEG, 9);
  });

  it('renonce si iOS refuse', async () => {
    const fenetre = fausseFenetre({ requestPermission: async () => 'denied' });
    expect(await activerGyroscope(creerEtat(), fenetre)).toBe(false);
    expect(fenetre.addEventListener).not.toHaveBeenCalled();
  });

  it('renonce si la demande d’autorisation échoue (hors d’un geste)', async () => {
    const fenetre = fausseFenetre({ requestPermission: () => Promise.reject(new Error('NotAllowedError')) });
    expect(await activerGyroscope(creerEtat(), fenetre)).toBe(false);
  });

  it('lit l’angle de l’écran, puis window.orientation, puis 0', async () => {
    const lus = [];
    // propriété espionnée : on note chaque lecture
    const espionner = (objet, nom, valeur) =>
      Object.defineProperty(objet, nom, {
        get() {
          lus.push(nom);
          return valeur;
        },
      });
    const avecEcran = espionner(fausseFenetre({ screen: { orientation: espionner({}, 'angle', 90) } }), 'orientation', -90);
    await activerGyroscope(creerEtat(), avecEcran);
    avecEcran.emettre('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    expect(lus).toEqual(['angle']);

    lus.length = 0;
    const ancienne = espionner(fausseFenetre(), 'orientation', -90);
    await activerGyroscope(creerEtat(), ancienne);
    ancienne.emettre('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    expect(lus).toEqual(['orientation']);

    const etat = creerEtat();
    const nue = fausseFenetre();
    await activerGyroscope(etat, nue);
    nue.emettre('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    nue.emettre('deviceorientation', { alpha: 15, beta: 90, gamma: 0 });
    expect(etat.yaw).toBeCloseTo(15 * DEG, 9);
  });

  it('prend la fenêtre courante par défaut', async () => {
    const DOE = function DeviceOrientationEvent() {};
    vi.stubGlobal('DeviceOrientationEvent', DOE);
    try {
      const etat = creerEtat();
      const detacher = await activerGyroscope(etat);
      expect(typeof detacher).toBe('function');
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 0, beta: 90, gamma: 0 }));
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 12, beta: 90, gamma: 0 }));
      expect(etat.yaw).toBeCloseTo(12 * DEG, 9);
      detacher();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('caméra', () => {
  it('applique lacet et tangage dans l’ordre YXZ, sans roulis', () => {
    const camera = new THREE.PerspectiveCamera();
    orienterCamera(camera, { yaw: 0.5, pitch: -0.2 });
    expect(camera.rotation.order).toBe('YXZ');
    expect(camera.rotation.x).toBeCloseTo(-0.2, 12);
    expect(camera.rotation.y).toBeCloseTo(0.5, 12);
    expect(camera.rotation.z).toBe(0);
  });

  it('relit l’orientation de la caméra dans l’état (aller-retour)', () => {
    const camera = new THREE.PerspectiveCamera();
    orienterCamera(camera, { yaw: 2.4, pitch: 0.7 });
    const etat = creerEtat();
    lireCamera(camera, etat);
    expect(etat.yaw).toBeCloseTo(2.4, 9);
    expect(etat.pitch).toBeCloseTo(0.7, 9);
  });

  it('relit une caméra tournée par quelqu’un d’autre', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.quaternion.setFromEuler(new THREE.Euler(-0.3, -1.1, 0, 'YXZ'));
    const etat = creerEtat();
    lireCamera(camera, etat);
    expect(etat.yaw).toBeCloseTo(-1.1, 9);
    expect(etat.pitch).toBeCloseTo(-0.3, 9);
  });
});

describe('la manette v2 du téléphone', () => {
  it('courbe le stick : zone morte, douceur au centre, plein au bord', () => {
    expect(courbeStick(0.05)).toBe(0);
    expect(courbeStick(Number.NaN)).toBe(0);
    expect(courbeStick(1)).toBe(1);
    expect(courbeStick(-1)).toBe(-1);
    expect(courbeStick(0.55)).toBeCloseTo(0.25, 12);
    expect(courbeStick(3)).toBe(1);
  });

  it('tourne le regard en douceur et s’arrête net une fois le stick lâché', () => {
    const etat = { yaw: 0, pitch: 0 };
    const lisse = { x: 0, y: 0 };
    expect(regarderManette(etat, { x: 0, y: 0 }, lisse, 1 / 60)).toBe(false);
    for (let i = 0; i < 60; i++) regarderManette(etat, { x: 1, y: -1 }, lisse, 1 / 60);
    expect(etat.yaw).toBeLessThan(-1.5);
    expect(etat.pitch).toBeGreaterThan(0.9);
    // le tangage reste borné
    for (let i = 0; i < 600; i++) regarderManette(etat, { x: 0, y: -1 }, lisse, 1 / 60);
    expect(etat.pitch).toBeLessThanOrEqual(1.45);
    for (let i = 0; i < 120; i++) regarderManette(etat, { x: 0, y: 0 }, lisse, 1 / 60);
    expect(lisse).toEqual({ x: 0, y: 0 });
  });

  it('traduit les boutons en actions du jeu', () => {
    expect(actionBouton('lampe')).toBe('lampe');
    expect(actionBouton('b')).toBe('lampe');
    expect(actionBouton('a')).toBe('interagir');
    expect(actionBouton('courir')).toBe('courir');
    expect(actionBouton('son')).toBe('son');
    expect(actionBouton('menu')).toBe('menu');
    expect(actionBouton('signe-4')).toBe('signe-4');
    expect(actionBouton('signe-5')).toBeNull();
    expect(actionBouton(undefined)).toBeNull();
  });
});
