// Le jeu : assemble le moteur, le musée, la lampe, les contrôles et le réveil des œuvres.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { monterCartel, monterCompteur } from './cartel.js';
import { aVue, deplacer } from './collisions.js';
import {
  activerGyroscope,
  avancer,
  balancement,
  brancherClavier,
  brancherTactile,
  champDeVision,
  creerEtat,
  lireCamera,
  orienterCamera,
  tourner,
} from './controles.js';
import { construireMusee } from './hall.js';
import { brancherJetons, chargerFiches, fusionnerFiches, oeuvreDeAncre, placeDevant } from './liens.js';
import { creerMoteur } from './moteur.js';
import { creerReveil, emettreReveil, signalerReveil } from './reveil.js';
import { allumage, creerFaisceau, creerPoussiere, creerTorche } from './torche.js';

export const HAUTEUR_YEUX = 1.62;
export const RAYON = 0.32;
// fond et brouillard : --nuit-800 de la direction artistique
const NUIT = 0x0b0f18;

// la lampe est tenue dans la main droite, un peu sous le regard
const MAIN = new THREE.Vector3(0.16, -0.2, -0.05);

export function lancerJeu({
  canvas,
  doc = globalThis.document,
  fenetre = globalThis.window,
  params = new URLSearchParams(fenetre.location?.search ?? ''),
  importerJetons = undefined,
} = {}) {
  const moteur = creerMoteur({ canvas, params, fenetre });
  const { scene, camera } = moteur;
  const FOV_BASE = camera.fov;
  const { tactile } = moteur;
  const calme = Boolean(fenetre.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  scene.background = new THREE.Color(NUIT);
  scene.fog = new THREE.FogExp2(NUIT, 0.028);

  const torche = creerTorche();
  const monde = construireMusee({ torche, doc });
  scene.add(monde.racine);
  const faisceau = creerFaisceau(torche);
  const poussiere = creerPoussiere(torche, { nombre: tactile ? 600 : 1400 });
  scene.add(faisceau, poussiere);

  const etat = creerEtat({ yaw: monde.depart.yaw });
  const pos = { x: monde.depart.x, z: monde.depart.z };
  camera.position.set(pos.x, HAUTEUR_YEUX, pos.z);
  orienterCamera(camera, etat);

  // ---- réveil des œuvres
  const parId = new Map(monde.oeuvres.map((o) => [o.oeuvre.id, o.oeuvre]));
  const reveil = creerReveil({
    surReveil: (id) => {
      emettreReveil(doc, parId.get(id), reveil.trouvees);
      void signalerReveil(id, fenetre.fetch?.bind(fenetre));
      if (tactile && fenetre.navigator?.userActivation?.hasBeenActive) fenetre.navigator.vibrate?.(60);
    },
  });
  const cartel = doc.querySelector('#cartel');
  if (cartel) monterCartel(cartel, { cible: doc });
  const nombre = doc.querySelector('#compteur-nombre');
  const libelle = doc.querySelector('#compteur');
  if (nombre && libelle) monterCompteur(nombre, libelle, monde.oeuvres.length, { cible: doc });
  // les fiches du musée (textes à jour) et les jetons de la machine à souvenirs
  const exposees = monde.oeuvres.map((o) => o.oeuvre);
  const fiches = chargerFiches(fenetre.fetch?.bind(fenetre)).then((f) => fusionnerFiches(exposees, f));
  void brancherJetons(doc, importerJetons);
  // lien entrant /musee/#oeuvre-<id> : le visiteur arrive face à l'œuvre
  const allerA = (ancre) => {
    const o = oeuvreDeAncre(ancre, exposees);
    if (!o) return false;
    const p = placeDevant(o);
    Object.assign(pos, { x: p.x, z: p.z });
    Object.assign(etat, { yaw: p.yaw, pitch: p.pitch, vx: 0, vz: 0 });
    return true;
  };
  allerA(fenetre.location?.hash);
  fenetre.addEventListener('hashchange', () => allerA(fenetre.location?.hash));

  // ---- contrôles
  const action = (a) => {
    if (a === 'lampe') torche.basculer();
  };
  brancherClavier(etat, fenetre, { surAction: action });
  let souris = null;
  if (!tactile) {
    souris = new PointerLockControls(camera, canvas);
    souris.pointerSpeed = 0.8;
    // le verrou a pu être demandé au clic « Entrer », avant la création des contrôles
    if (doc.pointerLockElement === canvas) souris.isLocked = true;
    canvas.addEventListener('click', () => {
      if (!souris.isLocked) void souris.lock();
    });
    const aide = doc.querySelector('#aide');
    // PointerLockControls émet lock et unlock avant de changer isLocked : on suit l'événement, pas l'état
    souris.addEventListener('lock', () => aide?.classList.remove('visible'));
    souris.addEventListener('unlock', () => aide?.classList.add('visible'));
    aide?.classList.toggle('visible', !souris.isLocked);
  } else {
    const joy = doc.querySelector('#joystick');
    const bouton = joy?.querySelector('span');
    brancherTactile(etat, canvas, {
      largeur: () => fenetre.innerWidth,
      surJoystick: (o, p) => {
        if (!joy) return;
        joy.classList.toggle('actif', Boolean(o));
        if (!o) return;
        joy.style.transform = `translate(${o.x - 60}px, ${o.y - 60}px)`;
        const dx = Math.max(-44, Math.min(44, p.x - o.x));
        const dy = Math.max(-44, Math.min(44, p.y - o.y));
        bouton.style.transform = `translate(${dx}px, ${dy}px)`;
      },
    });
    // bouton « Courir » : tenu, il fait courir (en plus du joystick poussé au bord)
    const courir = doc.querySelector('#courir');
    if (courir) {
      courir.hidden = false;
      const tenir = (v) => (e) => {
        etat.courirTactile = v;
        courir.setAttribute('aria-pressed', String(v));
        e.preventDefault?.();
      };
      courir.addEventListener('pointerdown', tenir(true));
      for (const fin of ['pointerup', 'pointercancel', 'pointerleave']) courir.addEventListener(fin, tenir(false));
    }
    const gyro = doc.querySelector('#gyro');
    if (gyro && fenetre.DeviceOrientationEvent) {
      gyro.hidden = false;
      // une vraie bascule : un second clic détache l'écoute au lieu d'en ajouter une
      let detacher = null;
      gyro.addEventListener('click', async () => {
        if (detacher) {
          detacher();
          detacher = null;
        } else {
          const r = await activerGyroscope(etat, fenetre);
          detacher = typeof r === 'function' ? r : null;
        }
        gyro.setAttribute('aria-pressed', String(Boolean(detacher)));
      });
    }
  }
  // téléphone-manette : inclinaison = regard, bouton B = lampe
  const manette = { x: 0, y: 0 };
  fenetre.addEventListener('manette', (e) => {
    const d = e.detail;
    if (d.type === 'inclinaison') Object.assign(manette, { x: d.x, y: d.y });
    else if (d.type === 'joystick') etat.joystick = { x: d.x, y: d.y };
    else if (d.type === 'bouton' && d.id === 'b' && d.appui) torche.basculer();
  });

  // ---- boucle
  const regard = new THREE.Vector3();
  const main = new THREE.Vector3();
  const avantLocal = new THREE.Vector3(0, 0, -1);
  const voile = doc.querySelector('#voile');
  let images = 0;
  let pret = false;
  let tAllume = null;
  torche.facteur = 0;
  let seconde = -1;
  moteur.demarrer((dt, t) => {
    if (tAllume !== null) torche.facteur = allumage(t - tAllume, calme);
    if (Math.floor(t) !== seconde) {
      // l'horloge du hall donne l'heure du visiteur
      seconde = Math.floor(t);
      const d = new Date();
      monde.horloge?.maj(d.getHours(), d.getMinutes());
    }
    if (souris?.isLocked) lireCamera(camera, etat);
    if (manette.x || manette.y) tourner(etat, manette.x * 900 * dt, manette.y * 600 * dt);
    const { dx, dz } = avancer(etat, dt);
    // champ de vision un peu plus large à la course (sauf mouvement réduit)
    const fov = champDeVision(FOV_BASE, etat, calme);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    deplacer(pos, dx, dz, RAYON, monde.boites);
    camera.position.set(pos.x, HAUTEUR_YEUX + (calme ? 0 : balancement(etat)), pos.z);
    orienterCamera(camera, etat);
    camera.updateMatrixWorld();
    camera.getWorldDirection(regard);
    main.copy(MAIN).applyMatrix4(camera.matrixWorld);
    torche.suivre(main, regard, dt, calme ? 0 : undefined);
    torche.uniforms.uTemps.value = t;
    faisceau.position.copy(main);
    faisceau.quaternion.setFromUnitVectors(avantLocal, torche.dir);
    poussiere.visible = !moteur.palierActif('sansPoussiere');
    poussiere.material.uniforms.uCentre.value.copy(camera.position);
    for (const oe of monde.oeuvres) {
      const e = torche.eclairage(oe.centre, oe.rayon);
      const vu = e > 0 && aVue(main, oe.centre, monde.murs);
      oe.maj(reveil.maj(oe.oeuvre.id, vu ? e : 0, dt), dt, calme ? 0 : t);
    }
    images++;
    if (!pret && images > 3 && !moteur.garde.occupe() && moteur.file.longueur === 0) {
      pret = true;
      tAllume = t + 0.4;
      moteur.pret();
      voile?.classList.add('leve');
    }
  });
  // pour la mise au point et les captures : placer le visiteur
  const teleporter = (x, z, yaw = etat.yaw, pitch = 0) => {
    Object.assign(pos, { x, z });
    Object.assign(etat, { yaw, pitch, vx: 0, vz: 0 });
  };
  return { moteur, monde, etat, torche, reveil, teleporter, allerA, fiches };
}
