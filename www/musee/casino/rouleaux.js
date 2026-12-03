// Les rouleaux des machines à sous du casino, sans WebGL : ce qui est peint sur chaque rouleau,
// sur quelle face il doit s'arrêter, et l'angle à chaque instant. Le tirage lui-même vient de la
// machine à souvenirs (www/machine.js) : même urne, mêmes raretés, même garantie, même album.
import { EPOQUES } from '../../machine.js';

// Faces d'un rouleau (une case de l'atlas chacune), et pas angulaire entre deux faces.
export const FACES = 8;
export const PAS = (2 * Math.PI) / FACES;
// Tours complets au moins avant l'arrêt, durées d'arrêt (comme /machine : 1,1 s puis 0,45 s d'écart).
export const TOURS_MIN = 2;
export const DUREE_PREMIER = 1100;
export const ECART = 450;
// Les trois rouleaux de la machine 3D : l'époque, le domaine, la rareté (les symboles du bandit manchot).
export const NOMS_ROULEAUX = ['Époque', 'Domaine', 'Rareté'];
export const SYMBOLES_RARETE = { commune: '★', rare: '★★', 'légendaire': '★★★' };
// Bande des raretés : la légendaire est rare sur le rouleau aussi.
const BANDE_RARETES = ['commune', 'rare', 'commune', 'légendaire', 'commune', 'rare', 'commune', 'rare'];

// « Climat et énergie » → « Climat » ; « 20 ans de Nuit de l’Info » reste entier.
export const nomCourt = (nom) => String(nom ?? '').split(' et ')[0].trim();

// Remplit les faces en répétant les valeurs dans l'ordre.
export function bandeRouleau(valeurs, faces = FACES) {
  if (!valeurs.length) return Array.from({ length: faces }, () => '');
  return Array.from({ length: faces }, (_, i) => valeurs[i % valeurs.length]);
}

// Les trois bandes peintes sur les rouleaux, d'après les salles du musée.
export function bandes(salles) {
  const domaines = salles.filter((s) => s.type === 'theme').map((s) => s.id);
  return [bandeRouleau(EPOQUES.map(([a]) => String(a))), bandeRouleau(domaines), BANDE_RARETES.slice(0, FACES)];
}

// Ce que chaque rouleau doit montrer pour une œuvre tirée : le début de son époque, sa salle, sa rareté.
export function valeursPour(oeuvre) {
  const [debut] = EPOQUES.find(([a, b]) => oeuvre.annee >= a && oeuvre.annee <= b) ?? [oeuvre.annee];
  return [String(debut), oeuvre.salle, oeuvre.rarete];
}

// Texte d'une case : ce qui est peint sur le rouleau.
export function libelleCase(rouleau, valeur, salles = []) {
  if (rouleau === 0) {
    const e = EPOQUES.find(([a]) => String(a) === String(valeur));
    return { grand: String(valeur), petit: e ? `→ ${e[1]}` : '' };
  }
  if (rouleau === 1) return { grand: nomCourt(salles.find((s) => s.id === valeur)?.nom ?? valeur), petit: '' };
  return { grand: SYMBOLES_RARETE[valeur] ?? '?', petit: valeur === 'légendaire' ? 'JACKPOT' : valeur };
}

// Face où s'arrêter : une des faces qui portent la valeur, choisie par le hasard (x dans [0, 1[)
// pour que deux tirages identiques ne s'arrêtent pas toujours au même endroit du rouleau.
export function faceDe(bande, valeur, x = 0) {
  const faces = bande.flatMap((v, i) => (v === valeur ? [i] : []));
  if (!faces.length) return 0;
  return faces[Math.min(faces.length - 1, Math.floor(x * faces.length))];
}

// Angle d'arrêt : la face `index` devant la fenêtre, au moins `tours` tours complets après l'angle actuel.
export function angleCible(actuel, index, tours = TOURS_MIN) {
  const tour = 2 * Math.PI;
  const voulu = index * PAS;
  const base = actuel + tours * tour;
  const reste = (((voulu - base) % tour) + tour) % tour;
  return base + reste;
}

// Face visible pour un angle (pour l'annonce et les tests).
export const faceVisible = (angle) => ((Math.round(angle / PAS) % FACES) + FACES) % FACES;

// Angle à l'instant t (ms) d'un rouleau lancé de `depart` vers `cible` en `duree` ms : il part vite,
// ralentit et dépasse un peu sa face avant de s'y poser (le « cran » des vrais rouleaux). Sans
// mouvement (préférence du visiteur), il est posé tout de suite.
export const DEPASSEMENT = 0.3 * PAS;
const FIN_COURSE = 0.85;
export function angleA(t, depart, cible, duree, reduit = false) {
  if (reduit || duree <= 0 || t >= duree) return cible;
  if (t <= 0) return depart;
  const p = t / duree;
  if (p < FIN_COURSE) {
    // la course : rapide puis de plus en plus lente, jusqu'un peu après la face
    const u = 1 - p / FIN_COURSE;
    return depart + (cible + DEPASSEMENT - depart) * (1 - u * u * u);
  }
  // le cran : retour en douceur sur la face
  const u = (p - FIN_COURSE) / (1 - FIN_COURSE);
  return cible + DEPASSEMENT * (1 - u * u * (3 - 2 * u));
}

// Durée d'arrêt du rouleau i.
export const dureeRouleau = (i) => DUREE_PREMIER + i * ECART;
