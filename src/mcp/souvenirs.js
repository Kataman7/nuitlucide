// Compteur collectif « souvenirs réveillés par les visiteurs ». Le guide (outil MCP
// reveiller_souvenir) et le site (POST /api/souvenirs) passent par la même porte : seule une œuvre
// qui existe peut être réveillée, à un rythme borné, et rien ne peut être effacé.
import path from 'node:path';
import { creerLimite, creerStockage, dossierDonnees } from './stockage.js';

const JOUR = 24 * 60 * 60 * 1000;
const valide = (v) => Number.isInteger(v?.total) && v.total >= 0 && Boolean(v.parOeuvre) && typeof v.parOeuvre === 'object';

export function creerSouvenirs({
  fichier = path.join(dossierDonnees(), 'souvenirs.json'),
  maintenant = Date.now,
  fenetreMs = 10 * 60 * 1000,
  parVisiteur = 60,
  parJour = 5000,
  logger,
} = {}) {
  const heure = () => new Date(maintenant()).toISOString();
  const stockage = creerStockage({ fichier, valide, logger, defaut: () => ({ total: 0, parOeuvre: {}, dernier: null, depuis: heure() }) });
  const rythme = creerLimite({ max: parVisiteur, fenetreMs, maintenant });
  const journee = creerLimite({ max: parJour, fenetreMs: JOUR, maintenant });
  const repetition = creerLimite({ max: 1, fenetreMs, maintenant });
  const reveilsDe = (id) => (Object.hasOwn(stockage.lire().parOeuvre, id) ? stockage.lire().parOeuvre[id] : 0);

  return {
    reveilsDe,
    // `unique` : le même visiteur ne compte qu'une fois la même œuvre par fenêtre (visite du site).
    reveiller(oeuvre, { visiteur = 'inconnu', unique = false } = {}) {
      if (!rythme(visiteur)) return { refus: 'visiteur' };
      if (unique && !repetition(`${visiteur}|${oeuvre.id}`)) return { deja: true, total: stockage.lire().total, reveils: reveilsDe(oeuvre.id) };
      if (!journee('tous')) return { refus: 'jour' };
      const avant = stockage.lire();
      const reveils = reveilsDe(oeuvre.id) + 1;
      stockage.ecrire({
        ...avant,
        total: avant.total + 1,
        parOeuvre: { ...avant.parOeuvre, [oeuvre.id]: reveils },
        dernier: { id: oeuvre.id, titre: oeuvre.titre, quand: heure() },
      });
      return { deja: false, total: avant.total + 1, reveils };
    },
    // `titreDe` ne rend rien pour une œuvre sortie des collections : ses réveils restent comptés
    // dans le total, mais elle n'est plus citée.
    etat(titreDe = (id) => id) {
      const { total, parOeuvre, dernier, depuis } = stockage.lire();
      const plusReveilles = Object.entries(parOeuvre)
        .map(([id, reveils]) => ({ id, titre: titreDe(id), reveils }))
        .filter((x) => x.titre)
        .sort((a, b) => b.reveils - a.reveils || a.id.localeCompare(b.id))
        .slice(0, 5);
      const encore = dernier && titreDe(dernier.id) ? dernier : null;
      return { libelle: 'souvenirs réveillés par les visiteurs', total, depuis, dernier: encore, plusReveilles, parOeuvre: { ...parOeuvre }, persistant: stockage.persistant() };
    },
  };
}

export const REFUS = {
  visiteur: 'Beaucoup de réveils d’un coup : le musée reprend son souffle, réessaie dans quelques minutes.',
  jour: 'Le musée a assez veillé pour aujourd’hui : le compteur reprend demain.',
};

// Routes JSON du compteur, pour l'afficher sur le site et réveiller depuis la visite.
export function routesSouvenirs(app, { musee, souvenirs, visiteurDe, logger }) {
  const titreDe = (id) => musee.oeuvre(id)?.titre;
  app.get('/api/souvenirs', (_req, res) => res.set('Cache-Control', 'no-store').json(souvenirs.etat(titreDe)));
  app.post('/api/souvenirs', (req, res) => {
    const id = req.body?.id;
    if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim() || String(id).length > 80) {
      return res.status(400).json({ erreur: 'Indique l’identifiant d’une œuvre : { "id": "…" }.' });
    }
    const oeuvre = musee.oeuvre(String(id));
    if (!oeuvre) return res.status(404).json({ erreur: 'Aucune œuvre ne porte cet identifiant.' });
    const r = souvenirs.reveiller(oeuvre, { visiteur: visiteurDe(req), unique: true });
    if (r.refus) return res.status(429).json({ erreur: REFUS[r.refus] });
    if (!r.deja) logger?.info('souvenirs', 'Souvenir réveillé depuis le site', { oeuvre: oeuvre.id });
    return res.json({ total: r.total, deja: r.deja, oeuvre: { id: oeuvre.id, titre: oeuvre.titre, reveils: r.reveils } });
  });
}
