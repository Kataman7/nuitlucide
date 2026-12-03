// Protocole du musée partagé, commun au navigateur et au serveur (edge/multi/instance.js).
// Messages JSON compacts, 256 octets au plus. Rien de libre : emotes et noms viennent de listes fixes.

export const CHEMIN = '/multi/ws';
export const TAILLE_MAX = 256;
export const PAR_INSTANCE = 12;
export const EMOTES = ['salut', 'regarde', 'bravo', 'suivre'];

// Nom de luciole tiré par le serveur à chaque visite (jamais saisi par le visiteur).
export const NOMS = [
  'Luciole d’ambre', 'Luciole de cobalt', 'Luciole de cuivre', 'Luciole d’écume', 'Luciole de givre', 'Luciole de jade',
  'Luciole de lin', 'Luciole de miel', 'Luciole de nacre', 'Luciole d’opale', 'Luciole d’orage', 'Luciole de perle',
  'Luciole de pluie', 'Luciole de quartz', 'Luciole de sable', 'Luciole de safran', 'Luciole de saule', 'Luciole de soie',
  'Luciole de sureau', 'Luciole de tilleul', 'Luciole de velours', 'Luciole de verre', 'Luciole de vigne', 'Luciole d’ivoire',
];

// Bornes du monde (mètres, radians) : très au-delà du musée, pour refuser seulement l'absurde.
export const BORNES = { xz: 200, yMin: -5, yMax: 20, tangage: 1.6 };

const OEUVRE = /^[a-z0-9-]{1,40}$/;

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);
const borne = (v, bas, haut) => Math.min(haut, Math.max(bas, v));
const centieme = (v) => Math.round(v * 100) / 100;
const millieme = (v) => Math.round(v * 1000) / 1000;
const lacetNormal = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * [x, y, z, lacet, tangage, lampe] → même tableau, borné et arrondi ; null si invalide.
 * Utilisé par le serveur pour tout message reçu, et par le client avant l'envoi.
 */
export function lirePosition(v) {
  if (!Array.isArray(v) || v.length !== 6 || !v.slice(0, 5).every(nombre)) return null;
  const [x, y, z, lacet, tangage, lampe] = v;
  if (Math.abs(x) > BORNES.xz || Math.abs(z) > BORNES.xz || y < BORNES.yMin || y > BORNES.yMax) return null;
  return [centieme(x), centieme(y), centieme(z), millieme(lacetNormal(lacet)), millieme(borne(tangage, -BORNES.tangage, BORNES.tangage)), lampe ? 1 : 0];
}

export const emoteValide = (e) => typeof e === 'string' && EMOTES.includes(e);
export const oeuvreValide = (o) => o === null || (typeof o === 'string' && OEUVRE.test(o));

/** Texte brut reçu → objet message, ou null (trop gros, pas du JSON, pas un objet). */
export function lireMessage(donnees) {
  const texte = typeof donnees === 'string' ? donnees : new TextDecoder().decode(donnees);
  if (texte.length > TAILLE_MAX) return null;
  try {
    const m = JSON.parse(texte);
    return m !== null && typeof m === 'object' && !Array.isArray(m) && typeof m.t === 'string' ? m : null;
  } catch {
    return null;
  }
}

/** Le plus petit numéro libre de 1 à max, ou 0 si tout est pris. */
export function numeroLibre(pris, max = PAR_INSTANCE) {
  for (let i = 1; i <= max; i++) if (!pris.has(i)) return i;
  return 0;
}

/** Un nom de la liste qui n'est pas déjà porté dans l'instance (hasard : entier dans [0, n[). */
export function tirerNom(pris, hasard) {
  const libres = NOMS.filter((n) => !pris.has(n));
  const liste = libres.length > 0 ? libres : NOMS;
  return liste[hasard(liste.length)];
}
