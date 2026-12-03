// La caisse du musée : les jetons de la machine à souvenirs et l'album des tirages.
// Un jeton se gagne en réveillant un souvenir (une fois par œuvre), jamais avec de
// l'argent. Tout reste dans le navigateur du visiteur ; si le stockage est bloqué,
// la caisse tient en mémoire le temps de la visite.

export const JETONS_DEPART = 3;
export const CLE = 'nl-caisse';

function memoire() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

function stockageSur(stockage) {
  try {
    stockage.setItem('nl-essai', '1');
    return stockage;
  } catch {
    return memoire();
  }
}

// L'historique garde les derniers mouvements de la caisse, du plus ancien au plus récent.
export const HISTORIQUE_MAX = 50;
const liste = (v) => (Array.isArray(v) ? v : []);
const entier = (v, defaut) => (Number.isInteger(v) ? v : defaut);
const estMise = (n) => Number.isInteger(n) && n >= 1;

function lireEtat(s) {
  let brut;
  try {
    brut = JSON.parse(s.getItem(CLE));
  } catch {
    brut = null;
  }
  return {
    jetons: entier(brut?.jetons, JETONS_DEPART),
    reveilles: liste(brut?.reveilles),
    album: liste(brut?.album),
    sansLegendaire: entier(brut?.sansLegendaire, 0),
    lucioles: liste(brut?.lucioles),
    historique: liste(brut?.historique),
  };
}

// La caisse : la monnaie du jeu, partagée par la machine, la visite, le musée en 3D et son
// casino. `fenetre` reçoit l'événement `storage` : un autre onglet qui dépense ou gagne
// des jetons met cette caisse à jour.
export function creerCaisse(stockage = globalThis.localStorage ?? memoire(), { fenetre = globalThis } = {}) {
  const s = stockageSur(stockage);
  let etat = lireEtat(s);
  const abonnes = new Set();
  const prevenir = () => { for (const fn of abonnes) fn(etat.jetons); };
  const ecrire = () => {
    s.setItem(CLE, JSON.stringify(etat));
    prevenir();
  };
  const mouvement = (n, motif) => {
    etat.jetons += n;
    etat.historique = [...etat.historique, { n, motif }].slice(-HISTORIQUE_MAX);
    ecrire();
  };
  const surStockage = (e) => {
    if (e.key !== CLE) return;
    etat = lireEtat(s);
    prevenir();
  };
  const gagner = (n = 1, motif = 'gain') => {
    if (estMise(n)) mouvement(n, motif);
    return etat.jetons;
  };
  const miser = (n = 1, motif = 'mise') => {
    if (!estMise(n) || etat.jetons < n) return false;
    mouvement(-n, motif);
    return true;
  };

  return {
    get jetons() { return etat.jetons; },
    get solde() { return etat.jetons; },
    get album() { return [...etat.album]; },
    get reveilles() { return [...etat.reveilles]; },
    get lucioles() { return [...etat.lucioles]; },
    get sansLegendaire() { return etat.sansLegendaire; },
    get historique() { return etat.historique.map((m) => ({ ...m })); },
    // Ajoute n jetons (un gain de la machine, du casino, d'un réveil commun…).
    gagner,
    ajouter: (n = 1) => gagner(n),
    // Retire n jetons d'un coup si le solde suffit ; sinon ne touche à rien.
    miser,
    depenser: () => miser(1, 'tirage'),
    // Un souvenir réveillé pour la première fois rapporte un jeton.
    reveil(id) {
      if (!id || etat.reveilles.includes(id)) return false;
      etat.reveilles.push(id);
      mouvement(1, 'réveil');
      return true;
    },
    // Une luciole retrouvée pour la première fois rapporte un jeton.
    luciole(annee) {
      const cle = String(annee ?? '');
      if (!/^\d{4}$/.test(cle) || etat.lucioles.includes(cle)) return false;
      etat.lucioles.push(cle);
      mouvement(1, 'luciole');
      return true;
    },
    // Range un tirage dans l'album ; renvoie vrai s'il est nouveau.
    collecter(id, legendaire = false) {
      etat.sansLegendaire = legendaire ? 0 : etat.sansLegendaire + 1;
      const nouveau = !etat.album.includes(id);
      if (nouveau) etat.album.push(id);
      ecrire();
      return nouveau;
    },
    // Appelle fn(solde) à chaque changement ; renvoie de quoi se désabonner.
    ecouter(fn) {
      if (abonnes.size === 0) fenetre?.addEventListener?.('storage', surStockage);
      abonnes.add(fn);
      return () => {
        abonnes.delete(fn);
        if (abonnes.size === 0) fenetre?.removeEventListener?.('storage', surStockage);
      };
    },
  };
}

// Branche la caisse sur les réveils de la page (visite sans 3D, musée en 3D).
export function ecouterReveils(cible = globalThis.document, caisse = creerCaisse(), quandGagne = () => {}) {
  const surReveil = (e) => {
    if (caisse.reveil(e.detail?.id)) quandGagne(caisse.jetons);
  };
  cible.addEventListener('souvenir-reveille', surReveil);
  return () => cible.removeEventListener('souvenir-reveille', surReveil);
}
