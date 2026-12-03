// Le croupier : un automate du musée, porcelaine et laiton, qui se réveille quand on s'assoit.
// Quatre pièces mobiles (corps, tête, mâchoire, bras) : la mâchoire suit l'enveloppe de la voix,
// la tête se tourne vers la place qui joue, le bras distribue. Repli procédural ; le modèle de
// l'atelier 3D le remplace quand il existe (nœuds tete, machoire, bras_droit).
import * as THREE from 'three';
import { HAUTEUR_TABLE } from './disposition.js';
import { cylindre, fusionner, sphere, boite } from './fabrique.js';
import { atlasDe, materiauCuit } from './objets.js';

const PORCELAINE = '#ece3d3';
const HABIT = '#1b1a24';
const LAITON = '#c9a45c';
const ROUGE = '#a3243b';

// Pivots dans le repère du croupier (face vers +z, pied en y = 0).
export const COU = { y: 1.5, z: 0 };
export const CHARNIERE = { y: 0.075, z: 0.01 };
export const EPAULE = { x: 0.24, y: 1.36, z: 0.02 };
// Ouverture maximale de la mâchoire (radians) et vitesses de suivi.
export const OUVERTURE = 0.32;
const SUIVI_TETE = 4;
const DUREE_GESTE = 0.45;

// Angle de la tête vers un point (repère du croupier), borné pour rester naturel.
export function capVers(dx, dz, borne = 0.9) {
  return Math.max(-borne, Math.min(borne, Math.atan2(dx, dz)));
}

// Courbe du geste du bras : monte puis revient, sur DUREE_GESTE secondes.
export function geste(t) {
  if (t <= 0 || t >= DUREE_GESTE) return 0;
  return Math.sin((t / DUREE_GESTE) * Math.PI);
}

function formesCorps() {
  return [
    cylindre(0.3, 0.06, 0, HAUTEUR_TABLE - 0.02, 0, LAITON, { segments: 16 }),
    cylindre(0.2, 0.6, 0, HAUTEUR_TABLE + 0.28, 0, HABIT, { haut: 0.24, segments: 14 }),
    boite(0.12, 0.34, 0.02, 0, 1.24, 0.2, PORCELAINE),
    boite(0.1, 0.035, 0.03, 0, 1.4, 0.215, ROUGE),
    sphere(0.07, -EPAULE.x, EPAULE.y, 0, HABIT),
    cylindre(0.045, 0.1, 0, 1.45, 0, PORCELAINE, { segments: 10 }),
    // bras gauche, posé sur la table
    cylindre(0.045, 0.42, -0.26, 1.15, 0.1, HABIT, { segments: 8 }),
    sphere(0.045, -0.24, HAUTEUR_TABLE + 0.04, 0.25, PORCELAINE),
  ];
}

function formesTete(chapeau = HABIT, ruban = ROUGE) {
  return [
    // crâne de porcelaine, chapeau de laiton, nez et yeux
    sphere(0.115, 0, 0.13, 0, PORCELAINE, { echelle: [1, 1.12, 1], segments: 14 }),
    cylindre(0.13, 0.02, 0, 0.245, 0, LAITON, { segments: 16 }),
    cylindre(0.085, 0.12, 0, 0.31, 0, chapeau, { segments: 14 }),
    cylindre(0.087, 0.02, 0, 0.27, 0, ruban, { segments: 14 }),
    sphere(0.018, 0, 0.13, 0.115, PORCELAINE),
    sphere(0.016, -0.04, 0.16, 0.1, '#2a7bd0', { segments: 8, eclat: 1.3 }),
    sphere(0.016, 0.04, 0.16, 0.1, '#2a7bd0', { segments: 8, eclat: 1.3 }),
    // moustache de laiton
    boite(0.09, 0.012, 0.02, 0, 0.1, 0.112, LAITON),
  ];
}

function formesMachoire() {
  return [boite(0.12, 0.045, 0.1, 0, -0.022, 0.05, PORCELAINE), boite(0.06, 0.008, 0.02, 0, -0.004, 0.1, '#3a1010')];
}

function formesBras() {
  return [cylindre(0.045, 0.4, 0, -0.2, 0, HABIT, { segments: 8 }), sphere(0.045, 0, -0.42, 0.02, PORCELAINE)];
}

// Un automate immobile (joueur de poker), à fusionner dans le décor : corps, tête et mâchoire d'un bloc.
export function formesBuste({ chapeau = HABIT, ruban = ROUGE } = {}) {
  const tete = [...formesTete(chapeau, ruban), ...formesMachoire().map((f) => f.translate(0, CHARNIERE.y, CHARNIERE.z))];
  return [...formesCorps(), ...formesBras().map((f) => f.translate(EPAULE.x, EPAULE.y, EPAULE.z)), ...tete.map((f) => f.translate(0, COU.y, COU.z))];
}

export function creerCroupier({ x, z, angle = 0 }) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const racine = new THREE.Group();
  racine.name = 'casino-croupier';
  racine.position.set(x, 0, z);
  racine.rotation.y = angle;
  const corps = new THREE.Mesh(fusionner(formesCorps()), mat);
  const tete = new THREE.Group();
  tete.position.set(0, COU.y, COU.z);
  const crane = new THREE.Mesh(fusionner(formesTete()), mat);
  const machoire = new THREE.Mesh(fusionner(formesMachoire()), mat);
  machoire.position.set(0, CHARNIERE.y, CHARNIERE.z);
  tete.add(crane, machoire);
  const bras = new THREE.Mesh(fusionner(formesBras()), mat);
  bras.position.set(EPAULE.x, EPAULE.y, EPAULE.z);
  racine.add(corps, tete, bras);

  let cap = 0;
  let capVoulu = 0;
  let tGeste = DUREE_GESTE;
  let ouverture = 0;
  // les nœuds animés : ceux du repli, puis ceux du modèle de l'atelier (dont la mâchoire s'ouvre vers −x)
  let nTete = tete;
  let nMachoire = machoire;
  let nBras = bras;
  let sens = 1;
  let yeux = null;
  const AMBRE = new THREE.Color(0xffdd95);
  return {
    racine,
    tete,
    machoire,
    bras,
    appelsDeDessin: 4,
    // Tourne la tête vers un point du repère de la salle.
    regarder(px, pz) {
      const c = Math.cos(-angle);
      const s = Math.sin(-angle);
      const dx = px - x;
      const dz = pz - z;
      capVoulu = capVers(dx * c + dz * s, -dx * s + dz * c);
    },
    distribuer() {
      tGeste = 0;
    },
    // amplitude : 0 (bouche fermée) à 1 (grande ouverte), lue dans l'enveloppe de la voix.
    maj(dt, t, amplitude = 0, calme = false) {
      cap += (capVoulu - cap) * Math.min(1, dt * SUIVI_TETE);
      ouverture += (amplitude * OUVERTURE - ouverture) * Math.min(1, dt * 30);
      nTete.rotation.set(calme ? 0 : Math.sin(t * 0.7) * 0.03, cap, 0);
      nMachoire.rotation.x = sens * ouverture;
      tGeste += dt;
      nBras.rotation.x = -1.1 * geste(tGeste);
      // les yeux d'ambre s'allument quand il parle
      if (yeux) yeux.color.copy(AMBRE).multiplyScalar(0.55 + 1.2 * ouverture / OUVERTURE);
      return ouverture > 0.002 || tGeste < DUREE_GESTE || Math.abs(capVoulu - cap) > 0.002;
    },
    get cap() {
      return cap;
    },
    get modele() {
      return nTete !== tete;
    },
    // Le croupier de l'atelier (GLB : corps, tete, machoire, bras_droit, yeux) : préparé à part ;
    // activer() le met à la place de la forme de repli.
    adopter(scene) {
      const atlas = atlasDe([scene]);
      const t = scene.getObjectByName('tete');
      const m = scene.getObjectByName('machoire');
      const b = scene.getObjectByName('bras_droit');
      if (!atlas || !t || !m || !b) return null;
      const cuit = materiauCuit(atlas);
      const ambre = new THREE.MeshBasicMaterial({ color: AMBRE, toneMapped: false });
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const avant = o.material;
        o.material = avant?.name === 'yeux' ? ambre : cuit;
        avant?.dispose?.();
      });
      return {
        objet: scene,
        activer() {
          for (const o of [corps, tete, bras]) o.visible = false;
          racine.add(scene);
          [nTete, nMachoire, nBras, sens, yeux] = [t, m, b, -1, ambre];
          return true;
        },
      };
    },
    jeter() {
      for (const m of [corps, crane, machoire, bras]) m.geometry.dispose();
      mat.dispose();
    },
  };
}
