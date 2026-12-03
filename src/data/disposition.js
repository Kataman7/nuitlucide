// La disposition du musée en 3D (champ `disposition` de salles.json) : géométrie des salles,
// portes, place des œuvres, des lucioles et des bornes, ambiance. Le moteur 3D et l'atelier
// de modélisation lisent ces données ; ce module vérifie qu'elles se tiennent.
// Unités : mètres. x vers l'est, z vers le sud, hall en (0, 0), entrée au sud.
// Les positions d'objets sont relatives au centre de leur salle. Orientation en degrés :
// 0 = regarde le sud, 90 = l'est, 180 = le nord, 270 = l'ouest.

export const MURS = ['nord', 'sud', 'est', 'ouest'];
export const SUPPORTS = ['socle', 'vitrine', 'mur', 'suspendu'];
export const TYPES_BORNE = ['guide', 'machine', 'labo', 'plan', 'horloge', 'cartes-editions'];
export const ENTREE = 'entree';
export const ANNEES_LUCIOLES = [2007, 2026];

const nombres = (t, n) => Array.isArray(t) && t.length === n && t.every(Number.isFinite);
const couleur = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

// Rectangle d'une salle dans le plan : [xmin, xmax, zmin, zmax].
export function emprise({ centre: [x, z], taille: [w, d] }) {
  return [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
}

// Deux salles se chevauchent si leurs rectangles se recouvrent (se toucher est permis).
export function chevauchent(a, b) {
  const [ax1, ax2, az1, az2] = emprise(a);
  const [bx1, bx2, bz1, bz2] = emprise(b);
  return ax1 < bx2 && bx1 < ax2 && az1 < bz2 && bz1 < az2;
}

// Un point [x, z] relatif au centre est-il dans la salle ?
export const dansSalle = ([x, z], [w, d]) => Math.abs(x) <= w / 2 && Math.abs(z) <= d / 2;

function verifierSalle(s, ids, p) {
  const d = s.disposition;
  const ou = `salle « ${s.id} »`;
  if (!nombres(d.centre, 2) || !nombres(d.taille, 2) || !(d.hauteur > 0)) {
    p.push(`${ou} : centre, taille ou hauteur invalide`);
    return;
  }
  for (const porte of d.portes ?? []) {
    if (porte.vers !== ENTREE && !ids.includes(porte.vers)) p.push(`${ou} : porte vers « ${porte.vers} » inconnue`);
    if (!MURS.includes(porte.mur)) p.push(`${ou} : porte sur un mur « ${porte.mur} » inconnu`);
    if (!(porte.largeur > 0)) p.push(`${ou} : porte sans largeur`);
  }
  for (const o of d.oeuvres ?? []) {
    if (!SUPPORTS.includes(o.support)) p.push(`${ou} : support « ${o.support} » inconnu pour ${o.id}`);
    if (!nombres(o.position, 2) || !dansSalle(o.position, d.taille)) p.push(`${ou} : ${o.id} hors de la salle`);
    if (!(o.orientation >= 0 && o.orientation < 360)) p.push(`${ou} : orientation de ${o.id} invalide`);
    if (o.y !== undefined && !(o.y >= 0 && o.y <= d.hauteur)) p.push(`${ou} : ${o.id} plus haut que le plafond`);
  }
  for (const l of d.lucioles ?? []) {
    const [x, y, z] = nombres(l.position, 3) ? l.position : [Infinity, -1, Infinity];
    if (!dansSalle([x, z], d.taille) || y < 0 || y > d.hauteur) p.push(`${ou} : luciole ${l.annee} hors de la salle`);
  }
  for (const b of d.bornes ?? []) {
    if (!TYPES_BORNE.includes(b.type)) p.push(`${ou} : borne « ${b.type} » inconnue`);
    if (!nombres(b.position, 2) || !dansSalle(b.position, d.taille)) p.push(`${ou} : borne ${b.type} hors de la salle`);
  }
  const a = d.ambiance ?? {};
  if (!couleur(a.mur) || !couleur(a.sol) || !couleur(a.lampe) || !(a.lune >= 0 && a.lune <= 1) || !a.matiere) p.push(`${ou} : ambiance incomplète`);
}

// Renvoie la liste des problèmes de disposition (vide si tout se tient).
export function verifierDisposition(salles, oeuvres) {
  const p = [];
  const disposees = salles.filter((s) => s.disposition);
  if (!disposees.length) return p;
  const ids = salles.map((s) => s.id);
  if (disposees.length !== salles.length) p.push('certaines salles n’ont pas de disposition');
  for (const s of disposees) verifierSalle(s, ids, p);

  // Les portes vont par deux : si A ouvre sur B, B ouvre sur A.
  for (const s of disposees) {
    for (const porte of s.disposition.portes ?? []) {
      const autre = disposees.find((x) => x.id === porte.vers);
      if (autre && !autre.disposition.portes?.some((q) => q.vers === s.id)) p.push(`porte sans retour : ${s.id} → ${porte.vers}`);
    }
  }
  for (let i = 0; i < disposees.length; i += 1) {
    for (let j = i + 1; j < disposees.length; j += 1) {
      if (chevauchent(disposees[i].disposition, disposees[j].disposition)) p.push(`les salles ${disposees[i].id} et ${disposees[j].id} se chevauchent`);
    }
  }

  // Chaque œuvre est posée une fois, dans sa propre salle.
  const posees = disposees.flatMap((s) => (s.disposition.oeuvres ?? []).map((o) => ({ ...o, salle: s.id })));
  for (const o of oeuvres) {
    const ici = posees.filter((x) => x.id === o.id);
    if (ici.length !== 1) p.push(`l’œuvre ${o.id} est posée ${ici.length} fois`);
    else if (ici[0].salle !== o.salle) p.push(`l’œuvre ${o.id} est posée dans ${ici[0].salle} au lieu de ${o.salle}`);
  }
  for (const x of posees) if (!oeuvres.some((o) => o.id === x.id)) p.push(`œuvre inconnue posée : ${x.id}`);

  // Une luciole par édition, de 2007 à 2026.
  const annees = disposees.flatMap((s) => (s.disposition.lucioles ?? []).map((l) => l.annee)).sort((a, b) => a - b);
  const [premiere, derniere] = ANNEES_LUCIOLES;
  const attendues = Array.from({ length: derniere - premiere + 1 }, (_, k) => premiere + k);
  if (annees.join() !== attendues.join()) p.push('il faut exactement une luciole par édition, de 2007 à 2026');
  return p;
}
