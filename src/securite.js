// En-têtes de sécurité, pour le navigateur comme pour curl.
// L'adresse canonique (https et domaine sans www) est faite par Cloudflare, avant le serveur :
// une règle de redirection garde le chemin et les paramètres, et laisse passer les clients
// terminaux, pour que « curl nuitlucide.fr » (http, sans -L) affiche directement le musée.

const ENTETES = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Ignoré par les navigateurs tant que la page n'est pas servie en https.
  'Strict-Transport-Security': 'max-age=15552000',
};

export function securite() {
  return (_req, res, next) => {
    res.set(ENTETES);
    next();
  };
}
