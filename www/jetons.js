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

export function creerCaisse(stockage = globalThis.localStorage ?? memoire()) {
  const s = stockageSur(stockage);
  let etat;
  try {
    etat = JSON.parse(s.getItem(CLE));
  } catch {
    etat = null;
  }
  etat = {
    jetons: Number.isInteger(etat?.jetons) ? etat.jetons : JETONS_DEPART,
    reveilles: Array.isArray(etat?.reveilles) ? etat.reveilles : [],
    album: Array.isArray(etat?.album) ? etat.album : [],
    sansLegendaire: Number.isInteger(etat?.sansLegendaire) ? etat.sansLegendaire : 0,
  };
  const ecrire = () => s.setItem(CLE, JSON.stringify(etat));

  return {
    get jetons() { return etat.jetons; },
    get album() { return [...etat.album]; },
    get reveilles() { return [...etat.reveilles]; },
    get sansLegendaire() { return etat.sansLegendaire; },
    ajouter(n = 1) {
      etat.jetons += n;
      ecrire();
      return etat.jetons;
    },
    depenser() {
      if (etat.jetons < 1) return false;
      etat.jetons -= 1;
      ecrire();
      return true;
    },
    // Un souvenir réveillé pour la première fois rapporte un jeton.
    reveil(id) {
      if (!id || etat.reveilles.includes(id)) return false;
      etat.reveilles.push(id);
      etat.jetons += 1;
      ecrire();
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
