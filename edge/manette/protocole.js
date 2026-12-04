// Protocole de la manette, côté edge : les mêmes messages que le relais du serveur
// (src/manette/manette.js), vérifiés par un test de contrat qui compare les deux.
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0 ni 1
export const TAILLE_CODE = 4;
export const TAILLE_MAX_MESSAGE = 1024;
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

/** Message brut de l'écran : seule une vibration (10 à 400 ms) passe. */
export function lireEcran(donnees) {
  const m = objetJson(enTexte(donnees), TAILLE_MAX_MESSAGE);
  if (m?.t !== 'v') return null;
  const ms = nombreBorne(m.ms, [10, 400]);
  return ms === undefined ? null : { t: 'v', ms: Math.round(ms) };
}

export const tropGros = (donnees) =>
  (typeof donnees === 'string' ? new TextEncoder().encode(donnees).length : (donnees?.byteLength ?? 0)) > TAILLE_MAX_MESSAGE;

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
