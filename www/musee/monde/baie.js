// L'aménagement de la baie d'observation et des bancs de la galerie, sans WebGL.
// La géométrie de la salle appartient au moteur (plan.js) : on lit sa place, ou celle demandée en attendant,
// et l'on pose tout dans un repère local : d = distance à la vitre (vers l'intérieur), l = décalage latéral
// (à droite quand on regarde la vitre).
import { GALERIE } from '../moteur/plan.js';

// la salle demandée au moteur : au nord de la finale, la vitre au nord
export const BAIE_DEFAUT = { id: 'baie', x0: -11, x1: 11, z0: -93, z1: -73, hauteur: 8, vitre: 'nord' };
export const HAUTEUR_ASSIS = 1.2;
export const COTES = {
  nord: { avant: [0, -1], droite: [1, 0] },
  sud: { avant: [0, 1], droite: [-1, 0] },
  est: { avant: [1, 0], droite: [0, 1] },
  ouest: { avant: [-1, 0], droite: [0, -1] },
};

// angle (rotation.y d'un objet dont l'avant regarde +z) qui tourne l'avant vers la direction (dx, dz)
export const orientationVers = (dx, dz) => Math.atan2(dx, dz);
// cap de la caméra (0 : elle regarde −z) qui regarde vers la direction (dx, dz)
export const capVers = (dx, dz) => Math.atan2(-dx, -dz);

// la baie dans le plan du moteur (ctx.plan.places), sinon la place demandée
export function trouverBaie(plan) {
  const p = plan?.places?.find((s) => s.id === 'baie');
  if (!p) return { ...BAIE_DEFAUT };
  return { ...BAIE_DEFAUT, ...p, vitre: p.vitre ?? BAIE_DEFAUT.vitre };
}

// repère local de la baie : origine au pied de la vitre, au milieu ; profondeur et largeur de la salle
export function repere(b) {
  const { avant, droite } = COTES[b.vitre] ?? COTES.nord;
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  const demiX = (b.x1 - b.x0) / 2;
  const demiZ = (b.z1 - b.z0) / 2;
  const origine = [cx + avant[0] * demiX, cz + avant[1] * demiZ];
  const profondeur = avant[0] ? b.x1 - b.x0 : b.z1 - b.z0;
  const largeur = avant[0] ? b.z1 - b.z0 : b.x1 - b.x0;
  // d mètres en retrait de la vitre, l mètres à droite
  const point = (d, l) => ({ x: origine[0] - avant[0] * d + droite[0] * l, z: origine[1] - avant[1] * d + droite[1] * l });
  return { avant, droite, origine, profondeur, largeur, point };
}

// bancs, borne et mur des souvenirs de la nuit
export function amenagerBaie(b = BAIE_DEFAUT) {
  const R = repere(b);
  const [ax, az] = R.avant;
  const [dx, dz] = R.droite;
  const bancs = [-6, 0, 6]
    .filter((l) => Math.abs(l) + 1.2 < R.largeur / 2)
    .map((l, i) => ({
      id: `baie-${i + 1}`,
      zone: 'baie',
      ...R.point(5.5, l),
      orientation: orientationVers(ax, az),
      // assis, on regarde la vitre, un peu au-dessus de l'horizon : le limbe de la Terre et le ciel
      regard: { yaw: capVers(ax, az), pitch: 0.06 },
    }));
  // la borne, à droite en entrant, tournée vers le milieu de la salle
  const borne = { ...R.point(R.profondeur * 0.55, R.largeur / 2 - 1.6), orientation: orientationVers(-dx, -dz) };
  // le mur des souvenirs de la nuit, sur le mur de gauche, tourné vers la salle
  const mur = {
    ...R.point(R.profondeur * 0.55, -R.largeur / 2 + 0.17),
    y: 2.35,
    orientation: orientationVers(dx, dz),
    largeur: Math.min(11, R.profondeur * 0.6),
    hauteur: 2.6,
  };
  // le cartel de la Terre, devant la vitre, entre deux bancs, tourné vers la salle
  const cartel = { ...R.point(2.2, -3), orientation: orientationVers(-ax, -az) };
  return { bancs, borne, mur, cartel, repere: R };
}

// deux bancs dans l'axe de la galerie, entre les portes, tournés vers le nord : assis, on voit au bout de la
// perspective, par les portes alignées des 20 ans et de la baie, la vitre et ce qu'il y a derrière
export function bancsDeGalerie(galerie = GALERIE) {
  const cx = (galerie.x0 + galerie.x1) / 2;
  const longueur = galerie.z1 - galerie.z0;
  return [0.25, 0.75].map((f, i) => ({
    id: `galerie-${i + 1}`,
    zone: 'galerie',
    x: cx,
    z: galerie.z1 - longueur * f - 0.5,
    orientation: orientationVers(0, -1),
    regard: { yaw: capVers(0, -1), pitch: 0.04 },
  }));
}

// où poser la caméra quand on s'assoit : un peu en arrière du milieu du banc, à hauteur des yeux assis
export function placeAssise(banc) {
  const avantX = Math.sin(banc.orientation);
  const avantZ = Math.cos(banc.orientation);
  return { x: banc.x - avantX * 0.12, y: HAUTEUR_ASSIS, z: banc.z - avantZ * 0.12 };
}

// boîte de collision d'un banc (2 m × 0,5 m) dans le format du moteur
export function boiteBanc(banc, longueur = 2, profondeur = 0.5) {
  const long = Math.abs(Math.cos(banc.orientation)) > 0.5;
  const hx = (long ? longueur : profondeur) / 2;
  const hz = (long ? profondeur : longueur) / 2;
  return { minX: banc.x - hx, maxX: banc.x + hx, minZ: banc.z - hz, maxZ: banc.z + hz };
}

// la baie est-elle proche ? (charger les textures lourdes de la Terre à l'approche)
export function procheDeLaBaie(position, b = BAIE_DEFAUT, marge = 30) {
  const dx = Math.max(b.x0 - position.x, 0, position.x - b.x1);
  const dz = Math.max(b.z0 - position.z, 0, position.z - b.z1);
  return Math.hypot(dx, dz) <= marge;
}

// le joueur est-il dans la baie ?
export const dansLaBaie = (position, b = BAIE_DEFAUT) => position.x >= b.x0 && position.x <= b.x1 && position.z >= b.z0 && position.z <= b.z1;
