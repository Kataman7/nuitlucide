// Le carnet de visite : quinze succès, chacun rapporte des jetons une seule fois. Toutes les
// pages et tous les modules 3D (casino, monde, moteur) les débloquent par la même API :
//   import { succes } from '/succes.js';  succes.debloquer('jackpot');
// Un succès débloqué émet « succes-debloque » sur le document, avec { id, titre, jetons }.
// Tout reste dans le navigateur, comme la caisse.
import { creerCaisse } from './jetons.js';

export const CLE = 'nl-carnet';

export const SUCCES = [
  { id: 'pythie', titre: 'Une question à Pythie', description: 'Tu as posé une question à l’obscure IA de 2026.', titreEn: 'A question for Pythia', descriptionEn: 'You asked the obscure 2026 AI a question.', jetons: 1 },
  { id: 'premier-reveil', titre: 'Premier souvenir', description: 'Tu as réveillé ton premier souvenir.', titreEn: 'First memory', descriptionEn: 'You woke your first memory.', jetons: 1 },
  { id: 'histoire-vraie', titre: 'À la racine', description: 'Tu as lu l’histoire vraie d’un souvenir du futur.', titreEn: 'Back to the roots', descriptionEn: 'You read the true story behind a memory of the future.', jetons: 1 },
  { id: 'curiosite', titre: 'Curieux', description: 'Tu as trouvé une curiosité cachée dans les salles.', titreEn: 'Curious', descriptionEn: 'You found a curiosity hidden in the rooms.', jetons: 1 },
  { id: 'premiere-luciole', titre: 'Première luciole', description: 'Tu as retrouvé une Nuit de l’Info cachée dans le noir.', titreEn: 'First firefly', descriptionEn: 'You found a Nuit de l’Info hidden in the dark.', jetons: 1 },
  { id: 'salle-entiere', titre: 'Une salle entière', description: 'Tu as réveillé toutes les œuvres d’une salle.', titreEn: 'A whole room', descriptionEn: 'You woke every work in a room.', jetons: 3 },
  { id: 'visite-guidee', titre: 'Suivre le gardien', description: 'Tu as fini une visite guidée.', titreEn: 'Following the guard', descriptionEn: 'You finished a guided tour.', jetons: 2 },
  { id: 'jackpot', titre: 'Jackpot', description: 'La machine à souvenirs est tombée sur une légendaire.', titreEn: 'Jackpot!', descriptionEn: 'The memory machine landed on a legendary.', jetons: 2 },
  { id: 'blackjack', titre: 'Trois contre deux', description: 'Tu as gagné une main au blackjack des souvenirs.', titreEn: 'Three to two', descriptionEn: 'You won a hand at the memories’ blackjack.', jetons: 1 },
  { id: 'reveil-commun', titre: 'À deux lampes', description: 'Tu as réveillé une œuvre avec un autre visiteur.', titreEn: 'Two torches', descriptionEn: 'You woke a work together with another visitor.', jetons: 2 },
  { id: 'souvenir-depose', titre: 'Ton souvenir au mur', description: 'Tu as déposé un souvenir du futur au mur de la baie.', titreEn: 'Your memory on the wall', descriptionEn: 'You left a memory of the future on the bay’s wall.', jetons: 2 },
  { id: 'vingt-nuits', titre: 'Les vingt Nuits', description: 'Tu as retrouvé les vingt lucioles : il est 16 h 39.', titreEn: 'The twenty Nights', descriptionEn: 'You found the twenty fireflies: it is 4:39 pm.', jetons: 5 },
  { id: 'cinq-visites', titre: 'Habitué des visites', description: 'Tu as fini les cinq visites guidées.', titreEn: 'Tour regular', descriptionEn: 'You finished the five guided tours.', jetons: 5 },
  { id: 'tout-le-musee', titre: 'Le musée réveillé', description: 'Tu as réveillé les quarante souvenirs.', titreEn: 'The museum awake', descriptionEn: 'You woke all forty memories.', jetons: 10 },
  { id: 'album-complet', titre: 'L’album complet', description: 'Les quarante cartes sont dans ton album.', titreEn: 'The full album', descriptionEn: 'All forty cards are in your album.', jetons: 10 },
];
export const NOMBRE_VISITES = 5;

function memoire() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

function lire(s) {
  let brut = null;
  try {
    brut = JSON.parse(s.getItem(CLE));
  } catch {
    brut = null;
  }
  const ids = new Set(SUCCES.map((x) => x.id));
  const liste = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  return { debloques: liste(brut?.debloques).filter((id) => ids.has(id)), visites: liste(brut?.visites) };
}

export function creerCarnet(stockage = globalThis.localStorage ?? memoire(), { caisse = creerCaisse(stockage), cible = globalThis.document } = {}) {
  let s = stockage;
  try {
    s.setItem('nl-essai', '1');
  } catch {
    s = memoire();
  }
  const etat = lire(s);
  const ecrire = () => {
    try {
      s.setItem(CLE, JSON.stringify(etat));
    } catch {
      // Stockage plein ou bloqué : le carnet reste juste le temps de la visite.
    }
  };

  // Débloque un succès inconnu ou déjà acquis : ne fait rien et renvoie faux.
  function debloquer(id) {
    const succes = SUCCES.find((x) => x.id === id);
    if (!succes || etat.debloques.includes(id)) return false;
    etat.debloques.push(id);
    ecrire();
    caisse.gagner(succes.jetons, `succès : ${succes.titre}`);
    cible?.dispatchEvent?.(new CustomEvent('succes-debloque', { detail: { id, titre: succes.titre, jetons: succes.jetons } }));
    return true;
  }

  // Une visite guidée finie compte une fois ; les cinq débloquent « Habitué des visites ».
  function visiteFinie(visite) {
    if (!visite) return false;
    if (!etat.visites.includes(visite)) {
      etat.visites.push(visite);
      ecrire();
    }
    debloquer('visite-guidee');
    if (etat.visites.length >= NOMBRE_VISITES) debloquer('cinq-visites');
    return true;
  }

  return {
    debloquer,
    visiteFinie,
    acquis: (id) => etat.debloques.includes(id),
    get debloques() { return [...etat.debloques]; },
    get total() { return SUCCES.length; },
  };
}

// Le carnet partagé de la page : un seul objet, créé au premier usage.
let partage = null;
export const succes = {
  debloquer: (id) => (partage ??= creerCarnet()).debloquer(id),
  visiteFinie: (id) => (partage ??= creerCarnet()).visiteFinie(id),
  acquis: (id) => (partage ??= creerCarnet()).acquis(id),
};
