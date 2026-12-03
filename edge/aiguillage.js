// Aiguillage à l'edge : ce qui se sert depuis les fichiers déployés près du visiteur,
// et ce qui part au serveur d'origine. Logique pure, sans dépendance au runtime.
import { isTerminalClient } from '../src/render/negotiate.js';
import { CHEMIN as CHEMIN_MULTI } from '../www/musee/multi/protocole.js';

// Toujours vivantes : jamais servies depuis les fichiers statiques.
const VIVANTES = /^\/(api|mcp|admin)(\/|$)|^\/sante$/;
const MANETTE_SOCKET = '/manette/ws';
const MANETTE_QR = '/manette/qr.svg';
const PAGE_MANETTE = /^\/m(\/[^/]+)?\/?$/;
const MULTI_SOCKET = CHEMIN_MULTI;
export const COMPTEUR_LUCIOLES = '/api/lucioles';
export const CASINO_SOCKET = '/casino/ws';

export const aUneExtension = (chemin) => /\.[a-z0-9]+$/i.test(chemin.slice(chemin.lastIndexOf('/') + 1));

// Le même test que le serveur (src/render/negotiate.js), appliqué aux en-têtes d'une Request.
export function clientTerminal(url, entetes) {
  return isTerminalClient({
    query: { format: url.searchParams.get('format') ?? undefined },
    headers: { accept: entetes.get('accept') ?? undefined, 'user-agent': entetes.get('user-agent') ?? undefined },
  });
}

/**
 * Décide du chemin d'une requête.
 * @returns {{ type: 'redirection', vers: string } | { type: 'origine' } | { type: 'statique' }
 *   | { type: 'manette-socket' } | { type: 'manette-qr' } | { type: 'manette-page' }}
 */
export function aiguiller({ methode, url, entetes, manetteEdge = true }) {
  const lecture = methode === 'GET' || methode === 'HEAD';
  const terminal = clientTerminal(url, entetes);
  if (manetteEdge && url.pathname === MANETTE_SOCKET) return { type: 'manette-socket' };
  if (url.pathname === MULTI_SOCKET) return { type: 'multi-socket' };
  if (url.pathname === COMPTEUR_LUCIOLES && methode === 'GET') return { type: 'lucioles' };
  if (url.pathname === CASINO_SOCKET) return { type: 'casino-socket' };
  // Un navigateur venu en http repart en https ; curl reçoit le contenu tel quel.
  if (lecture && !terminal && url.protocol === 'http:') return { type: 'redirection', vers: `https://${url.host}${url.pathname}${url.search}` };
  const manette = url.pathname.startsWith('/manette/') || PAGE_MANETTE.test(url.pathname);
  // Un client « terminal » n'a un rendu texte que sur les adresses sans extension (/, /labo, /m/…).
  // Un fichier (.js, .css, .json…) est le même pour tous : les navigateurs demandent les modules
  // JavaScript avec « Accept: */* », comme curl, et doivent les recevoir de l'edge.
  const texte = terminal && !aUneExtension(url.pathname);
  if (!lecture || texte || VIVANTES.test(url.pathname) || (manette && !manetteEdge)) return { type: 'origine' };
  if (url.pathname === MANETTE_QR) return { type: 'manette-qr' };
  if (PAGE_MANETTE.test(url.pathname)) return { type: 'manette-page' };
  return { type: 'statique' };
}

/**
 * Fichiers à essayer, dans l'ordre, pour un chemin (comme express.static avec extensions: ['html']).
 * `rediriger` : le chemin est un dossier, on renvoie vers sa version avec la barre finale.
 */
export function candidats(chemin) {
  if (chemin.endsWith('/')) return [{ fichier: `${chemin}index.html` }];
  const nom = chemin.slice(chemin.lastIndexOf('/') + 1);
  if (nom.includes('.')) return [{ fichier: chemin }];
  return [{ fichier: chemin }, { fichier: `${chemin}.html` }, { fichier: `${chemin}/index.html`, rediriger: `${chemin}/` }];
}

const A_REVALIDER = /\.(html?|css|m?js|json|webmanifest|txt|xml|svg)$/i;

/**
 * Cache navigateur d'un fichier statique.
 * - Pages, styles, scripts et données : revalidés à chaque visite (ETag, 304 depuis l'edge),
 *   pour que les modules d'une même version restent ensemble après chaque mise en ligne.
 * - Bibliothèques (/vendor/, version figée) et médias : une semaine.
 */
export function cachePour(fichier) {
  if (fichier.startsWith('/vendor/')) return 'public, max-age=604800';
  if (A_REVALIDER.test(fichier)) return 'no-cache';
  return 'public, max-age=604800, stale-while-revalidate=86400';
}

export const ENTETES_SECURITE = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=15552000',
};

// Réponses d'origine qui veulent dire « le serveur ne répond pas » (tunnel coupé, délai dépassé…).
const PANNES = new Set([502, 504, 520, 521, 522, 523, 524, 525, 526, 530]);
export const originEnPanne = (reponse) => !reponse || PANNES.has(reponse.status);

// Ce qu'on garde en secours à l'edge quand l'origine répond : lectures publiques seulement.
// /sante dit si le serveur répond : jamais de copie, sinon la panne serait masquée.
const JAMAIS_EN_SECOURS = /^\/(mcp|admin|manette)(\/|$)|^\/sante$/;
export function gardableEnSecours(methode, url, reponse) {
  if (methode !== 'GET' || reponse.status !== 200 || JAMAIS_EN_SECOURS.test(url.pathname)) return false;
  if (reponse.headers.has('set-cookie')) return false;
  return !/no-store|private/i.test(reponse.headers.get('cache-control') ?? '');
}

// Clé de la copie de secours : même adresse, rendu texte (curl) et rendu navigateur séparés.
export function cleSecours(url, terminal) {
  const cle = new URL(url);
  cle.pathname = `/__secours/${terminal ? 'texte' : 'page'}${url.pathname}`;
  cle.protocol = 'https:';
  return cle.toString();
}

// Réponses du serveur calculées une fois au démarrage (données du musée, pages rendues) :
// gardées quelques secondes dans le cache du datacenter, le navigateur revalide toujours.
const COURTES = new Map([
  ['/api/musee', 60],
  ['/visite', 60],
  ['/credits', 60],
  ['/api/voix', 300], // manifeste des sons, déjà public 5 min côté serveur
]);
export const dureeCacheEdge = (methode, url) => (methode === 'GET' && !url.search ? (COURTES.get(url.pathname) ?? 0) : 0);

// Lectures publiques recopiées toutes les 15 minutes dans un stockage durable et global (KV) :
// si le serveur tombe pendant la semaine du jury, l'edge les ressert depuis tous ses datacenters.
// /api/musee nourrit la visite 3D : sans lui, le musée resterait vide.
export const COPIES_DURABLES = [
  { chemin: '/', terminal: true },
  { chemin: '/labo', terminal: true },
  { chemin: '/visite', terminal: false },
  { chemin: '/credits', terminal: false },
  { chemin: '/api/musee', terminal: false },
  { chemin: '/api/souvenirs', terminal: false },
  { chemin: '/api/labo', terminal: false },
  { chemin: '/api/assistant', terminal: false },
  { chemin: '/api/voix', terminal: false }, // les sons du musée
];

// Les données JSON sont les mêmes pour curl et le navigateur ; les pages ont deux rendus.
export function cleDurable(url, terminal) {
  const rendu = url.pathname.startsWith('/api/') ? 'donnees' : (terminal && 'texte') || 'page';
  return `${rendu}:${url.pathname}${url.search}`;
}

export const MESSAGE_PANNE = 'Le serveur du musée ne répond pas pour le moment. La visite 3D continue ; le guide et le labo reviennent bientôt.';
