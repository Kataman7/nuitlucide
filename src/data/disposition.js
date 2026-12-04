// Le contenu des salles du musée en 3D (champ `disposition` de salles.json). La géométrie (taille
// et place des salles, portes, galerie) appartient au moteur 3D (www/musee/moteur/plan.js) ; ici, on
// ne décrit que ce qu'il y a dedans : place, orientation et support de chaque œuvre, et au besoin
// les lucioles, les bornes et l'ambiance. Ce module vérifie que ces données se tiennent.
// Repère du moteur : x vers l'est, z vers le sud. Positions des œuvres relatives au centre de leur
// salle ; positions des lucioles absolues. Orientation en degrés : 0 = regarde le sud, 90 = l'est.

export const SUPPORTS = ['socle', 'vitrine', 'mur', 'suspendu'];
export const TYPES_BORNE = ['guide', 'machine', 'labo', 'plan', 'horloge', 'cartes-editions'];
export const ANNEES_LUCIOLES = [2007, 2026];
// Ce que le moteur décide seul : une donnée de salle qui les porterait déplacerait ses salles.
export const GEOMETRIE = ['centre', 'taille', 'hauteur', 'portes'];
// Une œuvre ne s'éloigne pas de plus de 12 m du centre de sa salle.
export const PORTEE = 12;

const nombres = (t, n) => Array.isArray(t) && t.length === n && t.every(Number.isFinite);
const couleur = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

function verifierOeuvres(s, oeuvres, p) {
  const ou = `salle « ${s.id} »`;
  for (const o of s.disposition.oeuvres ?? []) {
    const fiche = oeuvres.find((x) => x.id === o.id);
    if (!fiche) p.push(`œuvre inconnue posée : ${o.id}`);
    else if (fiche.salle !== s.id) p.push(`l’œuvre ${o.id} est posée dans ${s.id} au lieu de ${fiche.salle}`);
    if (!SUPPORTS.includes(o.support)) p.push(`${ou} : support « ${o.support} » inconnu pour ${o.id}`);
    if (!nombres(o.position, 2) || Math.hypot(...o.position) > PORTEE) p.push(`${ou} : ${o.id} hors de la salle`);
    if (!(o.orientation >= 0 && o.orientation < 360)) p.push(`${ou} : orientation de ${o.id} invalide`);
    if (o.y !== undefined && !(o.y >= 0 && o.y <= 10)) p.push(`${ou} : hauteur de ${o.id} invalide`);
  }
}

function verifierReste(s, p) {
  const ou = `salle « ${s.id} »`;
  const d = s.disposition;
  for (const b of d.bornes ?? []) {
    if (!TYPES_BORNE.includes(b.type)) p.push(`${ou} : borne « ${b.type} » inconnue`);
    if (!nombres(b.position, 2)) p.push(`${ou} : borne ${b.type} sans position`);
  }
  if (d.ambiance) {
    const a = d.ambiance;
    if (!couleur(a.mur) || !couleur(a.sol) || !(a.lune >= 0 && a.lune <= 1)) p.push(`${ou} : ambiance incomplète`);
  }
}

// Renvoie la liste des problèmes de contenu (vide si tout se tient).
export function verifierDisposition(salles, oeuvres) {
  const p = [];
  const disposees = salles.filter((s) => s.disposition);
  for (const s of disposees) {
    const geometrie = GEOMETRIE.filter((cle) => cle in s.disposition);
    if (geometrie.length) p.push(`salle « ${s.id} » : ${geometrie.join(', ')} appartiennent au moteur 3D`);
    verifierOeuvres(s, oeuvres, p);
    verifierReste(s, p);
  }
  const compte = new Map();
  for (const s of disposees) {
    for (const o of s.disposition.oeuvres ?? []) compte.set(o.id, (compte.get(o.id) ?? 0) + 1);
  }
  for (const [id, n] of compte) {
    if (n > 1) p.push(`l’œuvre ${id} est posée ${n} fois`);
  }
  // Les lucioles, si on les place : une par édition, de 2007 à 2026, en position absolue [x, y, z].
  const lucioles = disposees.flatMap((s) => s.disposition.lucioles ?? []);
  if (lucioles.length) {
    const [premiere, derniere] = ANNEES_LUCIOLES;
    const attendues = Array.from({ length: derniere - premiere + 1 }, (_, k) => premiere + k).join();
    if (lucioles.map((l) => l.annee).sort((a, b) => a - b).join() !== attendues) p.push('il faut exactement une luciole par édition, de 2007 à 2026');
    if (lucioles.some((l) => !nombres(l.position, 3) || l.position[1] < 0)) p.push('une luciole n’a pas de position [x, y, z] valide');
  }
  return p;
}
