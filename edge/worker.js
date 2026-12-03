// Point d'entrée du Worker Cloudflare (route nuitlucide.fr/*). Colle mince : toute
// la logique est dans site.js et manette/, testée sans le runtime de Cloudflare.
import { creerSite } from './site.js';

export { CompteurGuide } from './garde.js';
export { SalonManette } from './manette/salon.js';
export { InstanceMusee } from './multi/instance.js';
export { TableBlackjack } from './casino/table.js';

const servir = creerSite();

export default {
  fetch(requete, env, ctx) {
    // Une exception imprévue ici : la requête part telle quelle au serveur d'origine.
    ctx.passThroughOnException();
    return servir(requete, env, ctx);
  },
  // Toutes les 15 minutes : copie durable des lectures publiques, au cas où l'origine tombe.
  scheduled(_controleur, env, ctx) {
    ctx.waitUntil(servir.rafraichirSecours(env).then((bilan) => console.log('secours', bilan.join(', '))));
  },
};
