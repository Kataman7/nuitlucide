// Journal des décisions du labo : pour chaque cas rejoué, le visiteur accepte la correction ou
// laisse l'anomalie à vérifier, avec son motif. Conservé sur le serveur et consultable par tous.
import path from 'node:path';
import { creerLimite, creerStockage, dossierDonnees } from '../mcp/stockage.js';

export const CHOIX = { accepter: 'Correction acceptée', verifier: 'Laissée à vérifier' };
export const MOTIF = { min: 3, max: 280 };

// Texte d'un visiteur : une seule ligne, sans caractères de contrôle, sans lien (pas de réclame).
export function nettoyerMotif(motif) {
  if (typeof motif !== 'string') return { erreur: 'Écrivez le motif de votre décision.' };
  const texte = motif.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (texte.length < MOTIF.min || texte.length > MOTIF.max) return { erreur: `Le motif fait entre ${MOTIF.min} et ${MOTIF.max} caractères.` };
  if (/https?:|www\./i.test(texte)) return { erreur: 'Pas de lien dans le motif.' };
  return { texte };
}

export function creerDecisions({
  fichier = path.join(dossierDonnees(), 'decisions-labo.json'),
  maintenant = Date.now,
  parVisiteur = 10,
  fenetreMs = 10 * 60 * 1000,
  parJour = 500,
  gardees = 300,
  logger,
} = {}) {
  const stockage = creerStockage({ fichier, logger, valide: (v) => Array.isArray(v?.decisions), defaut: () => ({ dernier: 0, decisions: [] }) });
  const rythme = creerLimite({ max: parVisiteur, fenetreMs, maintenant });
  const journee = creerLimite({ max: parJour, fenetreMs: 24 * 60 * 60 * 1000, maintenant });

  return {
    // Les plus récentes d'abord.
    liste({ cas, limite = 50 } = {}) {
      return stockage
        .lire()
        .decisions.filter((d) => !cas || d.cas === cas)
        .slice(-limite)
        .reverse();
    },
    ajouter({ cas, choix, motif }, visiteur = 'inconnu') {
      if (!Object.hasOwn(CHOIX, choix)) return { statut: 400, erreur: 'Choisissez « accepter » ou « verifier ».' };
      const net = nettoyerMotif(motif);
      if (net.erreur) return { statut: 400, erreur: net.erreur };
      if (!rythme(visiteur) || !journee('tous')) return { statut: 429, erreur: 'Beaucoup de décisions d’un coup : réessayez plus tard.' };
      const { dernier, decisions } = stockage.lire();
      const mesure = cas.mesures[0];
      const decision = {
        numero: dernier + 1,
        quand: new Date(maintenant()).toISOString(),
        cas: cas.id,
        titre: cas.titre,
        choix,
        libelle: CHOIX[choix],
        motif: net.texte,
        retenu: `${mesure.libelle} : ${choix === 'accepter' ? mesure.apres : `${mesure.avant} (à vérifier)`}`,
      };
      stockage.ecrire({ dernier: decision.numero, decisions: [...decisions, decision].slice(-gardees) });
      return { statut: 201, decision };
    },
    persistant: stockage.persistant,
  };
}
