// En-têtes de sécurité et adresse canonique, sans jamais gêner curl.
// Le site passe par Cloudflare : l'en-tête CF-Visitor dit si le visiteur est venu en http ou en https.
// Un navigateur venu en http, ou sur www., est renvoyé vers https://<domaine nu>.
// curl reçoit toujours le contenu directement : « curl nuitlucide.fr » (http, sans -L) doit marcher.
import { isTerminalClient } from './render/negotiate.js';

const ENTETES = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Ignoré par les navigateurs tant que la page n'est pas servie en https.
  'Strict-Transport-Security': 'max-age=15552000',
};

export function schemaVisiteur(req) {
  const visiteur = /"scheme"\s*:\s*"(https?)"/.exec(String(req.headers['cf-visitor'] ?? ''));
  if (visiteur) return visiteur[1];
  const transfere = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  return transfere === 'http' || transfere === 'https' ? transfere : null;
}

// L'hôte de redirection vient de la configuration, jamais de l'en-tête Host du visiteur.
const HOTE_CANONIQUE = new URL(process.env.PUBLIC_URL ?? 'https://nuitlucide.fr').host;

// Seul un chemin local (« /… », jamais « //… ») est gardé ; sinon on renvoie vers l'accueil.
export function cheminLocal(url) {
  const chemin = String(url ?? '');
  return chemin.startsWith('/') && !chemin.startsWith('//') && !chemin.startsWith('/\\') ? chemin : '/';
}

export function securite() {
  return (req, res, next) => {
    res.set(ENTETES);
    if ((req.method !== 'GET' && req.method !== 'HEAD') || isTerminalClient(req)) return next();
    const hote = String(req.headers.host ?? '');
    const nu = hote.replace(/^www\./i, '');
    if (nu !== HOTE_CANONIQUE) return next();
    if (schemaVisiteur(req) === 'http' || nu !== hote) return res.redirect(301, new URL(cheminLocal(req.originalUrl), `https://${HOTE_CANONIQUE}`).href);
    return next();
  };
}
