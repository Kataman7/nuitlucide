// Contrôles à la première personne. Un seul état (lacet, tangage, intention de marche) que nourrissent le clavier,
// la souris (pointer lock), le tactile (joystick à gauche, glisser à droite), le gyroscope et la manette.
import * as THREE from 'three';

// event.code est la position physique : ZQSD en AZERTY et WASD en QWERTY donnent les mêmes codes
export const TOUCHES = {
  KeyW: 'avant',
  ArrowUp: 'avant',
  KeyS: 'arriere',
  ArrowDown: 'arriere',
  KeyA: 'gauche',
  ArrowLeft: 'gauche',
  KeyD: 'droite',
  ArrowRight: 'droite',
  ShiftLeft: 'courir',
  ShiftRight: 'courir',
};
// repli par caractère si le code est inconnu (dispositions exotiques)
const CARACTERES = { z: 'avant', w: 'avant', s: 'arriere', q: 'gauche', a: 'gauche', d: 'droite' };

// vitesses en m/s : une marche de visite, et la course (Maj, joystick poussé au bord, bouton « Courir ») deux fois plus vite
export const MARCHE = 2.6;
export const COURSE = 5.2;
export const TANGAGE_MAX = 1.45;
// joystick poussé au-delà de ce rayon : on court
export const BORD_JOYSTICK = 0.92;
// élargissement du champ de vision à pleine course (degrés)
export const FOV_COURSE = 7;

export function actionDe(evenement) {
  return TOUCHES[evenement.code] ?? CARACTERES[String(evenement.key ?? '').toLowerCase()] ?? null;
}

export function creerEtat({ yaw = 0, pitch = 0 } = {}) {
  return { actions: new Set(), yaw, pitch, vx: 0, vz: 0, joystick: { x: 0, y: 0 }, pas: 0, courirTactile: false, elan: 0 };
}

// intention de marche dans le repère du regard : x à droite, z en avant, longueur ≤ 1
export function intention(etat) {
  const a = etat.actions;
  const jl = Math.hypot(etat.joystick.x, etat.joystick.y);
  let x = (a.has('droite') ? 1 : 0) - (a.has('gauche') ? 1 : 0) + etat.joystick.x;
  let z = (a.has('avant') ? 1 : 0) - (a.has('arriere') ? 1 : 0) - etat.joystick.y;
  const l = Math.hypot(x, z);
  if (l > 1) {
    x /= l;
    z /= l;
  }
  return { x, z, courir: a.has('courir') || Boolean(etat.courirTactile) || jl >= BORD_JOYSTICK };
}

// vitesse lissée : on accélère en douceur, on ralentit un peu plus vite, sans glissade ; rend le déplacement de l'image.
// etat.elan (0 à 1) suit la course réelle : il sert à élargir le champ de vision.
export function avancer(etat, dt, { acceleration = 6, freinage = 9 } = {}) {
  const { x, z, courir } = intention(etat);
  const v = courir ? COURSE : MARCHE;
  const s = Math.sin(etat.yaw);
  const c = Math.cos(etat.yaw);
  // avant = -z du monde quand yaw = 0
  const cibleX = (x * c - z * s) * v;
  const cibleZ = (-x * s - z * c) * v;
  const plusVite = cibleX * cibleX + cibleZ * cibleZ > etat.vx * etat.vx + etat.vz * etat.vz;
  const k = 1 - Math.exp(-(plusVite ? acceleration : freinage) * dt);
  etat.vx += (cibleX - etat.vx) * k;
  etat.vz += (cibleZ - etat.vz) * k;
  if (Math.abs(etat.vx) < 1e-4) etat.vx = 0;
  if (Math.abs(etat.vz) < 1e-4) etat.vz = 0;
  const vitesse = Math.hypot(etat.vx, etat.vz);
  const cibleElan = Math.min(1, Math.max(0, (vitesse - MARCHE) / (COURSE - MARCHE)));
  etat.elan += (cibleElan - etat.elan) * (1 - Math.exp(-4 * dt));
  const dx = etat.vx * dt;
  const dz = etat.vz * dt;
  etat.pas += Math.hypot(dx, dz);
  return { dx, dz };
}

// champ de vision : un léger élargissement à la course, jamais avec prefers-reduced-motion
export function champDeVision(base, etat, calme = false) {
  return calme ? base : base + FOV_COURSE * etat.elan;
}

export function tourner(etat, dx, dy, sensibilite = 0.0022) {
  etat.yaw -= dx * sensibilite;
  etat.pitch = Math.max(-TANGAGE_MAX, Math.min(TANGAGE_MAX, etat.pitch - dy * sensibilite));
}

// manette du téléphone (v2) : le stick droit donne une vitesse de rotation. Zone morte, courbe douce (précise au
// centre) et lissage : les à-coups du réseau ne se voient pas.
export const REGARD_MANETTE = { mort: 0.1, lacet: 2.2, tangage: 1.4, lissage: 10 };

export function courbeStick(v, mort = REGARD_MANETTE.mort) {
  const a = Math.abs(v);
  if (!(a > mort)) return 0;
  const t = Math.min(1, (a - mort) / (1 - mort));
  return Math.sign(v) * t * t;
}

// tourne le regard d'après le stick ; rend vrai si le regard a bougé (rendu à pleine cadence)
export function regarderManette(etat, stick, lisse, dt, r = REGARD_MANETTE) {
  const k = 1 - Math.exp(-r.lissage * dt);
  lisse.x += (courbeStick(stick.x, r.mort) - lisse.x) * k;
  lisse.y += (courbeStick(stick.y, r.mort) - lisse.y) * k;
  if (Math.abs(lisse.x) < 1e-4 && Math.abs(lisse.y) < 1e-4) {
    lisse.x = 0;
    lisse.y = 0;
    return false;
  }
  etat.yaw -= lisse.x * r.lacet * dt;
  etat.pitch = Math.max(-TANGAGE_MAX, Math.min(TANGAGE_MAX, etat.pitch - lisse.y * r.tangage * dt));
  return true;
}

// un bouton de la manette → l'action du jeu (« b » : la lampe des anciennes pages du téléphone)
export function actionBouton(id) {
  if (id === 'lampe' || id === 'b') return 'lampe';
  if (id === 'a') return 'interagir';
  if (id === 'courir' || id === 'son' || id === 'menu') return id;
  const signe = /^signe-([1-4])$/.exec(id ?? '');
  return signe ? `signe-${signe[1]}` : null;
}

// balancement de la tête : quelques centimètres, nul à l'arrêt
export function balancement(etat, amplitude = 0.022) {
  const v = Math.hypot(etat.vx, etat.vz) / COURSE;
  return Math.sin(etat.pas * 6.2) * amplitude * Math.min(1, v * 1.6);
}

// joystick virtuel : vecteur dans le disque unité, avec une zone morte
export function vecteurJoystick(ox, oy, x, y, rayon = 56, mort = 0.12) {
  let vx = (x - ox) / rayon;
  let vy = (y - oy) / rayon;
  const l = Math.hypot(vx, vy);
  if (l < mort) return { x: 0, y: 0 };
  if (l > 1) {
    vx /= l;
    vy /= l;
  }
  return { x: vx, y: vy };
}

// orientation du téléphone (degrés) → quaternion de la caméra (repère three, écran tenu face à soi)
const _euler = new THREE.Euler();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const _z = new THREE.Vector3(0, 0, 1);
const D = Math.PI / 180;
export function quaternionAppareil(alpha, beta, gamma, orientationEcran = 0, q = new THREE.Quaternion()) {
  _euler.set(beta * D, alpha * D, -gamma * D, 'YXZ');
  q.setFromEuler(_euler);
  q.multiply(_q1);
  q.multiply(_q0.setFromAxisAngle(_z, -orientationEcran * D));
  return q;
}

const angleCourt = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// le gyroscope ajoute ses variations au regard (compatible avec le glisser) ; rend une fonction (alpha, beta, gamma, orient)
export function suiviGyroscope(etat) {
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let prec = null;
  return (alpha, beta, gamma, orient = 0) => {
    if (alpha === null || beta === null || gamma === null) return;
    quaternionAppareil(alpha, beta, gamma, orient, q);
    e.setFromQuaternion(q, 'YXZ');
    if (prec) {
      etat.yaw += angleCourt(e.y - prec.y);
      etat.pitch = Math.max(-TANGAGE_MAX, Math.min(TANGAGE_MAX, etat.pitch + angleCourt(e.x - prec.x)));
    }
    prec = { x: e.x, y: e.y };
  };
}

// ------------------------------------------------------------------ branchements DOM
export function brancherClavier(etat, cible = globalThis.window, { surAction = () => {} } = {}) {
  const bas = (e) => {
    if (e.code === 'KeyF' || e.code === 'KeyE') {
      // touche tenue : une seule action, pas une lampe qui clignote
      if (!e.repeat) surAction(e.code === 'KeyF' ? 'lampe' : 'interagir');
      return;
    }
    const a = actionDe(e);
    if (!a) return;
    etat.actions.add(a);
    e.preventDefault?.();
  };
  const haut = (e) => {
    const a = actionDe(e);
    if (a) etat.actions.delete(a);
  };
  const vider = () => etat.actions.clear();
  cible.addEventListener('keydown', bas);
  cible.addEventListener('keyup', haut);
  cible.addEventListener('blur', vider);
  return () => {
    cible.removeEventListener('keydown', bas);
    cible.removeEventListener('keyup', haut);
    cible.removeEventListener('blur', vider);
  };
}

// tactile : moitié gauche = joystick, moitié droite = regard. surJoystick(origine, point) dessine le joystick.
// sensibilite : un nombre, ou une fonction relue à chaque geste (réglages) ; inverser() retourne l'axe vertical
export function brancherTactile(etat, element, { largeur = () => globalThis.innerWidth, surJoystick = () => {}, sensibilite = 0.0045, inverser = () => false } = {}) {
  const doigts = new Map();
  const debut = (e) => {
    if (e.pointerType === 'mouse') return;
    const role = e.clientX < largeur() / 2 && ![...doigts.values()].some((d) => d.role === 'joystick') ? 'joystick' : 'regard';
    doigts.set(e.pointerId, { role, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY });
    if (role === 'joystick') surJoystick({ x: e.clientX, y: e.clientY }, { x: e.clientX, y: e.clientY });
    e.preventDefault?.();
  };
  const bouge = (e) => {
    const d = doigts.get(e.pointerId);
    if (!d) return;
    if (d.role === 'joystick') {
      etat.joystick = vecteurJoystick(d.ox, d.oy, e.clientX, e.clientY);
      surJoystick({ x: d.ox, y: d.oy }, { x: e.clientX, y: e.clientY });
    } else {
      tourner(etat, e.clientX - d.x, (e.clientY - d.y) * (inverser() ? -1 : 1), typeof sensibilite === 'function' ? sensibilite() : sensibilite);
    }
    d.x = e.clientX;
    d.y = e.clientY;
    e.preventDefault?.();
  };
  const fin = (e) => {
    const d = doigts.get(e.pointerId);
    if (!d) return;
    doigts.delete(e.pointerId);
    if (d.role === 'joystick') {
      etat.joystick = { x: 0, y: 0 };
      surJoystick(null, null);
    }
  };
  element.addEventListener('pointerdown', debut);
  element.addEventListener('pointermove', bouge);
  element.addEventListener('pointerup', fin);
  element.addEventListener('pointercancel', fin);
  return () => {
    element.removeEventListener('pointerdown', debut);
    element.removeEventListener('pointermove', bouge);
    element.removeEventListener('pointerup', fin);
    element.removeEventListener('pointercancel', fin);
  };
}

// gyroscope : demande l'autorisation sur iOS (à appeler dans un geste), puis suit l'orientation
export async function activerGyroscope(etat, fenetre = globalThis.window) {
  const DOE = fenetre.DeviceOrientationEvent;
  if (!DOE) return false;
  if (typeof DOE.requestPermission === 'function') {
    const r = await DOE.requestPermission().catch(() => 'denied');
    if (r !== 'granted') return false;
  }
  const suivre = suiviGyroscope(etat);
  const orient = () => fenetre.screen?.orientation?.angle ?? fenetre.orientation ?? 0;
  const ecoute = (e) => suivre(e.alpha, e.beta, e.gamma, orient());
  fenetre.addEventListener('deviceorientation', ecoute);
  return () => fenetre.removeEventListener('deviceorientation', ecoute);
}

// applique l'état à la caméra
export function orienterCamera(camera, etat) {
  camera.rotation.order = 'YXZ';
  camera.rotation.set(etat.pitch, etat.yaw, 0);
}

// relit l'orientation de la caméra (après PointerLockControls) dans l'état
export function lireCamera(camera, etat) {
  _euler.setFromQuaternion(camera.quaternion, 'YXZ');
  etat.yaw = _euler.y;
  etat.pitch = _euler.x;
}
