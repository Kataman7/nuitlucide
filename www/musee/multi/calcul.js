// Calculs purs du musée partagé : direction du regard, œuvre visée, torches les plus proches,
// et décision d'envoyer sa position.

export const PORTEE_TORCHE = 11; // même portée que la lampe du moteur (www/musee/moteur/torche.js)
export const TORCHES_MAX = 4;
export const SEUIL_VISEE = 0.5;
export const HAUTEUR_LAMPE = -0.2; // la lampe est tenue un peu sous le regard

/** Direction du regard (caméra en rotation YXZ : tangage, lacet). */
export function direction(lacet, tangage) {
  const c = Math.cos(tangage);
  return { x: -Math.sin(lacet) * c, y: Math.sin(tangage), z: -Math.cos(lacet) * c };
}

/** L'œuvre que ma lampe éclaire le plus (au-dessus du seuil), ou null. */
export function oeuvreVisee(torche, oeuvres, seuil = SEUIL_VISEE) {
  if (!torche?.allumee) return null;
  let meilleure = null;
  let max = seuil;
  for (const o of oeuvres) {
    const e = torche.eclairage(o.centre, o.rayon);
    if (e >= max) {
      max = e;
      meilleure = o.oeuvre.id;
    }
  }
  return meilleure;
}

/**
 * Les torches des autres à faire éclairer le musée : lampe allumée, à portée, les plus proches.
 * autres : [{ v: [x, y, z, lacet, tangage, lampe] }] ; moi : { x, z }.
 */
export function torchesProches(moi, autres, max = TORCHES_MAX, portee = PORTEE_TORCHE * 1.5) {
  return autres
    .filter((a) => a.v && a.v[5])
    .map((a) => ({ a, d: Math.hypot(a.v[0] - moi.x, a.v[2] - moi.z) }))
    .filter(({ d }) => d <= portee)
    .sort((p, q) => p.d - q.d)
    .slice(0, max)
    .map(({ a }) => {
      const [x, y, z, lacet, tangage] = a.v;
      const dir = direction(lacet, tangage);
      return { x, y: y + HAUTEUR_LAMPE, z, dx: dir.x, dy: dir.y, dz: dir.z, force: 1 };
    });
}

/**
 * Repère au bord de l'écran pour un visiteur hors champ. nx, ny : coordonnées projetées
 * (-1 à 1 dans l'écran) ; derriere : le point est dans le dos de la caméra (projection inversée).
 * Rend { x, y, angle } en pixels, à `marge` pixels du bord, angle de la flèche en radians.
 */
export function pointAuBord(nx, ny, derriere, largeur, hauteur, marge = 28, sortie = { x: 0, y: 0, angle: 0 }) {
  let dx = derriere ? -nx : nx;
  let dy = derriere ? -ny : ny;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) dy = -1; // juste derrière : en bas de l'écran
  const demiL = largeur / 2 - marge;
  const demiH = hauteur / 2 - marge;
  const k = Math.min(demiL / Math.abs(dx * (largeur / 2) || 1e-9), demiH / Math.abs(dy * (hauteur / 2) || 1e-9));
  const px = dx * (largeur / 2) * k;
  const py = -dy * (hauteur / 2) * k;
  sortie.x = largeur / 2 + px;
  sortie.y = hauteur / 2 + py;
  sortie.angle = Math.atan2(py, px);
  return sortie;
}

/** Faut-il envoyer sa position ? Seulement à plusieurs, au rythme demandé, si on a bougé (ou toutes les 2 s). */
export function aEnvoyer({ v, precedent, depuis, hz, seuls }) {
  if (seuls || !v) return false;
  if (depuis < 1000 / hz) return false;
  if (!precedent || depuis >= 2000) return true;
  const bouge = Math.hypot(v[0] - precedent[0], v[2] - precedent[2]) > 0.02;
  const tourne = Math.abs(v[3] - precedent[3]) > 0.01 || Math.abs(v[4] - precedent[4]) > 0.01;
  return bouge || tourne || v[5] !== precedent[5];
}

function copierTorche(de, vers) {
  vers.x = de.x;
  vers.y = de.y;
  vers.z = de.z;
  vers.dx = de.dx;
  vers.dy = de.dy;
  vers.dz = de.dz;
  vers.force = de.force;
  vers.distance = de.distance;
}

/**
 * Comme torchesProches, sans rien allouer (boucle de rendu) : autres[0..n[ = { v }, sortie = tableau
 * de max objets torche réutilisés. Rend le nombre de torches écrites (les plus proches d'abord).
 */
export function torchesProchesDans(moi, autres, n, sortie, max = TORCHES_MAX, portee = PORTEE_TORCHE * 1.5) {
  let compte = 0;
  for (let k = 0; k < n; k++) {
    const v = autres[k].v;
    if (!v || !v[5]) continue;
    const d = Math.hypot(v[0] - moi.x, v[2] - moi.z);
    if (d > portee) continue;
    // insertion triée par distance dans les max places (on garde les plus proches)
    let place = compte < max ? compte : max - 1;
    if (compte === max && d >= sortie[max - 1].distance) continue;
    while (place > 0 && sortie[place - 1].distance > d) {
      copierTorche(sortie[place - 1], sortie[place]);
      place -= 1;
    }
    const lacet = v[3];
    const c = Math.cos(v[4]);
    const s = sortie[place];
    s.x = v[0];
    s.y = v[1] + HAUTEUR_LAMPE;
    s.z = v[2];
    s.dx = -Math.sin(lacet) * c;
    s.dy = Math.sin(v[4]);
    s.dz = -Math.cos(lacet) * c;
    s.force = 1;
    s.distance = d;
    if (compte < max) compte += 1;
  }
  return compte;
}

/** max objets torche prêts à être réutilisés par torchesProchesDans. */
export const reserveTorches = (max = TORCHES_MAX) => Array.from({ length: max }, () => ({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1, force: 0, distance: Infinity }));
