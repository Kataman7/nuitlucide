// Protocole de la manette, côté edge : les mêmes messages que le relais du serveur
// (src/manette/manette.js), vérifiés par un test de contrat qui compare les deux.
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0 ni 1
export const TAILLE_CODE = 4;
export const TAILLE_MAX_MESSAGE = 1024;
// l'écran envoie aussi la manette contextuelle (8 actions au plus, libellés accentués) : 2 Ko
export const TAILLE_MAX_ECRAN = 2048;
export const TELEPHONES_MAX = 4;
export const MESSAGES_PAR_SECONDE = 60;

export const codeValide = (code) =>
  typeof code === 'string' && code.length === TAILLE_CODE && [...code].every((c) => ALPHABET.includes(c));

const hasard = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

export function tirerCode(tirer = hasard) {
  return Array.from({ length: TAILLE_CODE }, () => ALPHABET[tirer(ALPHABET.length)]).join('');
}

// Champs numériques de chaque type de message du téléphone, avec leurs bornes.
const CHAMPS = {
  o: { a: [0, 360], b: [-180, 180], g: [-90, 90] }, // orientation en degrés
  p: { x: [-1, 1], y: [-1, 1] }, // pavé tactile
  j: { x: [-1, 1], y: [-1, 1] }, // joystick : x vers la droite, y vers le bas de l'écran du téléphone
  r: { sens: [0.3, 3] }, // réglage : sensibilité du regard
};
const BOUTON = /^[a-z0-9-]{1,20}$/;
const OEUVRE = /^[a-z0-9-]{1,80}$/;

function enTexte(donnees) {
  if (typeof donnees === 'string') return donnees;
  if (donnees instanceof ArrayBuffer || ArrayBuffer.isView(donnees)) return new TextDecoder().decode(donnees);
  return String(donnees ?? '');
}

function objetJson(texte, longueurMax) {
  if (texte.length > longueurMax) return null;
  try {
    const valeur = JSON.parse(texte);
    return valeur !== null && typeof valeur === 'object' ? valeur : null;
  } catch {
    return null;
  }
}

function nombreBorne(valeur, [bas, haut]) {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return undefined;
  return Math.min(haut, Math.max(bas, valeur));
}
const auCentieme = (n) => Math.round(n * 100) / 100;

/** Message brut du téléphone → message propre à relayer à l'écran, ou null. */
export function lireTelephone(donnees) {
  const m = objetJson(enTexte(donnees), 300);
  if (!m) return null;
  if (m.t === 'b') return typeof m.id === 'string' && BOUTON.test(m.id) ? { t: 'b', id: m.id, appui: m.appui !== false } : null;
  // le guide (MCP) propose d'aller devant une œuvre ; l'écran demande « Y aller ? » avant de bouger
  if (m.t === 'aller') return typeof m.oeuvre === 'string' && OEUVRE.test(m.oeuvre) ? { t: 'aller', oeuvre: m.oeuvre } : null;
  if (typeof m.t !== 'string' || !Object.hasOwn(CHAMPS, m.t)) return null;
  const propre = { t: m.t };
  for (const [cle, bornes] of Object.entries(CHAMPS[m.t])) {
    const valeur = nombreBorne(m[cle], bornes);
    if (valeur === undefined) return null;
    propre[cle] = auCentieme(valeur);
  }
  return propre;
}

// Manette contextuelle : le jeu dit au téléphone quels boutons montrer ; ils reviennent en { t: 'b', id },
// d'où le même identifiant que les boutons (20 caractères au plus) : une action doit pouvoir revenir.
export const ACTIONS_MAX = 8;
export const TITRE_MAX = 40;
export const LIBELLE_MAX = 24;
const MODE = /^[a-z-]{1,20}$/;
const texteBorne = (v, max) => typeof v === 'string' && v.length <= max;

function lireAction(a) {
  if (!a || typeof a.id !== 'string' || !BOUTON.test(a.id) || !texteBorne(a.libelle, LIBELLE_MAX) || !a.libelle) return null;
  if (a.style === undefined) return { id: a.id, libelle: a.libelle };
  return typeof a.style === 'string' && MODE.test(a.style) ? { id: a.id, libelle: a.libelle, style: a.style } : null;
}

// { t: 'ctx', mode, titre?, actions? } : tout ou rien, et rien d'autre que ces champs n'est relayé.
function lireContexte(m) {
  if (typeof m.mode !== 'string' || !MODE.test(m.mode)) return null;
  const titre = m.titre ?? '';
  const brutes = m.actions ?? [];
  if (!texteBorne(titre, TITRE_MAX) || !Array.isArray(brutes) || brutes.length > ACTIONS_MAX) return null;
  const actions = brutes.map(lireAction);
  return actions.includes(null) ? null : { t: 'ctx', mode: m.mode, titre, actions };
}

/** Message brut de l'écran : une vibration (10 à 400 ms) ou la manette contextuelle. */
export function lireEcran(donnees) {
  const m = objetJson(enTexte(donnees), TAILLE_MAX_ECRAN);
  if (m?.t === 'ctx') return lireContexte(m);
  if (m?.t !== 'v') return null;
  const ms = nombreBorne(m.ms, [10, 400]);
  return ms === undefined ? null : { t: 'v', ms: Math.round(ms) };
}

export const tropGros = (donnees, max = TAILLE_MAX_MESSAGE) =>
  (typeof donnees === 'string' ? new TextEncoder().encode(donnees).length : (donnees?.byteLength ?? 0)) > max;

/** Au plus `max` messages par seconde d'horloge. */
export function debit(max = MESSAGES_PAR_SECONDE, horloge = Date.now) {
  const fenetre = { seconde: Number.NaN, vus: 0 };
  return () => {
    const seconde = Math.floor(horloge() / 1000);
    if (seconde !== fenetre.seconde) Object.assign(fenetre, { seconde, vus: 0 });
    fenetre.vus += 1;
    return fenetre.vus <= max;
  };
}

/** Le navigateur envoie toujours Origin : une page d'un autre site est refusée. */
export function origineAcceptee(origine, hote) {
  if (!origine) return true;
  try {
    return new URL(origine).host === hote;
  } catch {
    return false;
  }
}
