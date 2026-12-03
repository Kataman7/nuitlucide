// Les règles du blackjack de la salle de jeu des souvenirs, sans rendu ni réseau.
// Un réducteur pur : appliquer(etat, action, hasard) rend le nouvel état, les annonces du croupier
// et, si l'action est refusée, la raison. Le même module sert la table solo (dans le navigateur)
// et les tables à plusieurs (serveur) : le hasard est injecté, et le sabot comme la carte cachée
// du croupier ne sortent que par vuePour().
//
// Règles de la maison : deux paquets, le croupier reste sur tous les 17, pas de séparation ni
// d'assurance, doubler sur les deux premières cartes, le blackjack paie 3 contre 2 (arrondi au
// jeton supérieur : la maison ne rend pas de demi-jeton).
import { entierAleatoire } from './hasard.js';

export const PAQUETS = 2;
// Sous ce nombre de cartes, le sabot est remélangé avant la donne.
export const SEUIL_MELANGE = 26;
export const MISE_MIN = 1;
export const MISE_MAX = 10;
export const PLACES = 4;
export const CROUPIER_RESTE = 17;

export const RANGS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
export const NOMS_RANGS = ['As', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix', 'Valet', 'Dame', 'Roi'];
export const COULEURS = ['♠', '♥', '♦', '♣'];
export const NOMS_COULEURS = ['pique', 'cœur', 'carreau', 'trèfle'];

// Une carte est un entier de 0 à 51 : rang = c % 13 (0 = As), couleur = c / 13.
export const rang = (c) => c % 13;
export const couleur = (c) => Math.floor(c / 13) % 4;
export const nomCarte = (c) => `${NOMS_RANGS[rang(c)]} de ${NOMS_COULEURS[couleur(c)]}`;
// Points d'une carte, l'As compté 1 (valeur() le passe à 11 quand c'est possible).
export const points = (c) => Math.min(rang(c) + 1, 10);

export function valeur(cartes) {
  let total = 0;
  let as = false;
  for (const c of cartes) {
    total += points(c);
    if (rang(c) === 0) as = true;
  }
  const souple = as && total + 10 <= 21;
  const final = souple ? total + 10 : total;
  return { total: final, souple, blackjack: cartes.length === 2 && final === 21 };
}

// Retour d'une main (mise comprise) selon son résultat.
export function retour(resultat, mise) {
  if (resultat === 'blackjack') return mise + Math.ceil((mise * 3) / 2);
  if (resultat === 'gagne') return mise * 2;
  if (resultat === 'egalite') return mise;
  return 0;
}

// Un sabot mélangé (Fisher-Yates) de `paquets` jeux de 52 cartes.
export function nouveauSabot(hasard = entierAleatoire, paquets = PAQUETS) {
  const s = Array.from({ length: 52 * paquets }, (_, i) => i % 52);
  for (let i = s.length - 1; i > 0; i -= 1) {
    const j = hasard(i + 1);
    [s[i], s[j]] = [s[j], s[i]];
  }
  return s;
}

const placeVide = (id, pseudo) => ({ id, pseudo, mise: 0, derniereMise: 0, cartes: [], etat: 'attend', resultat: null, retour: 0, partira: false });

export function nouvelleTable({ places = PLACES } = {}) {
  return { phase: 'mises', manche: 0, places: Array.from({ length: places }, () => null), croupier: { cartes: [], cachee: true }, sabot: [], tour: -1 };
}

const cloner = (etat) => JSON.parse(JSON.stringify(etat));
const enJeu = (p) => p && p.mise > 0 && p.cartes.length > 0;

function piocher(e, hasard, annonces) {
  if (!e.sabot.length) {
    e.sabot = nouveauSabot(hasard);
    annonces.push({ voix: 'melange' });
  }
  return e.sabot.pop();
}

// Passe la main à la place suivante qui joue encore ; sinon, au croupier.
function suivant(e, annonces) {
  const n = e.places.length;
  for (let i = e.tour + 1; i < n; i += 1) {
    if (e.places[i]?.etat === 'joue') {
      e.tour = i;
      annonces.push({ voix: 'carte', place: i });
      return;
    }
  }
  e.tour = -1;
  e.phase = 'croupier';
}

function regler(e, annonces) {
  const c = valeur(e.croupier.cartes);
  e.croupier.cachee = false;
  for (const [i, p] of e.places.entries()) {
    if (!enJeu(p)) continue;
    const v = valeur(p.cartes);
    let r;
    if (p.etat === 'saute') r = 'saute';
    else if (v.blackjack && !c.blackjack) r = 'blackjack';
    else if (c.blackjack) r = v.blackjack ? 'egalite' : 'perd';
    else if (c.total > 21 || v.total > c.total) r = 'gagne';
    else r = v.total === c.total ? 'egalite' : 'perd';
    p.resultat = r;
    p.retour = retour(r, p.mise);
    const voix = { blackjack: 'gagne', gagne: 'gagne', egalite: 'egalite', perd: 'perd', saute: 'perd' }[r];
    // Le blackjack a déjà été annoncé à la donne ; le saut du joueur aussi.
    if (r !== 'blackjack' && r !== 'saute') annonces.push({ voix, place: i });
  }
  e.phase = 'reglement';
}

const ACTIONS = {
  assoir(e, a) {
    const libre = Number.isInteger(a.place) ? a.place : e.places.findIndex((p) => !p);
    if (libre < 0 || libre >= e.places.length) return 'table complète';
    if (e.places[libre]) return 'place prise';
    if (a.id && e.places.some((p) => p?.id === a.id)) return 'déjà assis';
    e.places[libre] = placeVide(a.id ?? `place-${libre}`, String(a.pseudo ?? `Place ${libre + 1}`).slice(0, 24));
    return null;
  },
  lever(e, a, annonces) {
    const p = e.places[a.place];
    if (!p) return 'place vide';
    if (enJeu(p) && (e.phase === 'jeu' || e.phase === 'croupier')) {
      // La main en cours est jouée jusqu'au bout (elle reste), la place se libère à la manche suivante.
      p.partira = true;
      if (p.etat === 'joue') {
        p.etat = 'reste';
        if (e.tour === a.place) suivant(e, annonces);
      }
      return null;
    }
    e.places[a.place] = null;
    return null;
  },
  miser(e, a) {
    if (e.phase !== 'mises') return 'les jeux sont faits';
    const p = e.places[a.place];
    if (!p) return 'place vide';
    if (!Number.isInteger(a.montant) || a.montant < MISE_MIN || a.montant > MISE_MAX) return `mise entre ${MISE_MIN} et ${MISE_MAX}`;
    p.mise = a.montant;
    p.derniereMise = a.montant;
    return null;
  },
  distribuer(e, a, annonces, hasard) {
    if (e.phase !== 'mises') return 'manche en cours';
    const joueurs = e.places.filter((p) => p && p.mise > 0);
    if (!joueurs.length) return 'aucune mise';
    if (e.sabot.length < SEUIL_MELANGE) {
      e.sabot = nouveauSabot(hasard);
      annonces.push({ voix: 'melange' });
    }
    annonces.push({ voix: 'rien-ne-va-plus' });
    e.manche += 1;
    e.croupier = { cartes: [], cachee: true };
    for (const p of joueurs) Object.assign(p, { cartes: [], etat: 'joue', resultat: null, retour: 0 });
    for (let tour = 0; tour < 2; tour += 1) {
      for (const p of joueurs) p.cartes.push(piocher(e, hasard, annonces));
      e.croupier.cartes.push(piocher(e, hasard, annonces));
    }
    for (const [i, p] of e.places.entries()) {
      if (p?.etat === 'joue' && valeur(p.cartes).blackjack) {
        p.etat = 'blackjack';
        annonces.push({ voix: 'blackjack', place: i });
      }
    }
    // Le croupier regarde sa carte cachée s'il montre un As ou un dix : un blackjack clôt la manche.
    if (points(e.croupier.cartes[0]) >= 10 || rang(e.croupier.cartes[0]) === 0) {
      if (valeur(e.croupier.cartes).blackjack) {
        annonces.push({ voix: 'blackjack' });
        regler(e, annonces);
        return null;
      }
    }
    e.phase = 'jeu';
    e.tour = -1;
    suivant(e, annonces);
    return null;
  },
  tirer(e, a, annonces, hasard) {
    if (e.phase !== 'jeu' || e.tour !== a.place) return 'pas votre tour';
    const p = e.places[a.place];
    p.cartes.push(piocher(e, hasard, annonces));
    const v = valeur(p.cartes);
    if (v.total > 21) {
      p.etat = 'saute';
      annonces.push({ voix: 'joueur-saute', place: a.place });
    } else if (v.total === 21) {
      p.etat = 'reste';
      annonces.push({ voix: 'vingt-et-un', place: a.place });
    } else {
      annonces.push({ voix: 'encore', place: a.place });
      return null;
    }
    suivant(e, annonces);
    return null;
  },
  rester(e, a, annonces) {
    if (e.phase !== 'jeu' || e.tour !== a.place) return 'pas votre tour';
    e.places[a.place].etat = 'reste';
    suivant(e, annonces);
    return null;
  },
  doubler(e, a, annonces, hasard) {
    if (e.phase !== 'jeu' || e.tour !== a.place) return 'pas votre tour';
    const p = e.places[a.place];
    if (p.cartes.length !== 2) return 'on ne double que sur deux cartes';
    p.mise *= 2;
    p.cartes.push(piocher(e, hasard, annonces));
    p.etat = valeur(p.cartes).total > 21 ? 'saute' : 'double';
    annonces.push({ voix: 'double', place: a.place });
    if (p.etat === 'saute') annonces.push({ voix: 'joueur-saute', place: a.place });
    suivant(e, annonces);
    return null;
  },
  // Le croupier joue un pas à la fois (retourner, tirer, conclure) : le rendu a le temps de le montrer.
  croupier(e, a, annonces, hasard) {
    if (e.phase !== 'croupier') return 'pas au croupier';
    if (e.croupier.cachee) {
      e.croupier.cachee = false;
      return null;
    }
    // S'il ne reste que des joueurs qui ont sauté ou fait blackjack, le croupier ne tire pas.
    const enLice = e.places.some((p) => p && (p.etat === 'reste' || p.etat === 'double'));
    const v = valeur(e.croupier.cartes);
    if (enLice && v.total < CROUPIER_RESTE) {
      e.croupier.cartes.push(piocher(e, hasard, annonces));
      annonces.push({ voix: 'croupier-tire' });
      return null;
    }
    if (enLice) annonces.push({ voix: v.total > 21 ? 'croupier-saute' : 'croupier-reste' });
    regler(e, annonces);
    return null;
  },
  nouvelleManche(e) {
    if (e.phase !== 'reglement') return 'manche en cours';
    e.places = e.places.map((p) => (p && !p.partira ? { ...placeVide(p.id, p.pseudo), derniereMise: p.derniereMise } : null));
    e.croupier = { cartes: [], cachee: true };
    e.phase = 'mises';
    e.tour = -1;
    return null;
  },
};

export const TYPES_ACTIONS = Object.keys(ACTIONS);

// Applique une action ; l'état reçu n'est jamais modifié.
export function appliquer(etat, action, hasard = entierAleatoire) {
  const faire = ACTIONS[action?.type];
  if (!faire) return { etat, annonces: [], refus: 'action inconnue' };
  const e = cloner(etat);
  const annonces = [];
  const refus = faire(e, action, annonces, hasard);
  return refus ? { etat, annonces: [], refus } : { etat: e, annonces, refus: null };
}

// Ce qu'une place a le droit de voir : jamais le sabot, jamais la carte cachée du croupier.
export function vuePour(etat, place = -1) {
  const cartes = etat.croupier.cachee && etat.croupier.cartes.length ? [etat.croupier.cartes[0], null] : [...etat.croupier.cartes];
  const visibles = cartes.filter((c) => c !== null);
  return {
    phase: etat.phase,
    manche: etat.manche,
    tour: etat.tour,
    moi: place,
    sabot: etat.sabot.length,
    croupier: { cartes, total: visibles.length ? valeur(visibles).total : 0 },
    places: etat.places.map((p) => (p ? { pseudo: p.pseudo, mise: p.mise, derniereMise: p.derniereMise, cartes: [...p.cartes], total: valeur(p.cartes).total, etat: p.etat, resultat: p.resultat, retour: p.retour } : null)),
  };
}

// Les gestes possibles pour une place (le menu de la table n'affiche que ceux-là).
export function actionsPossibles(vue, place = vue.moi) {
  const p = vue.places[place];
  if (!p) return [];
  if (vue.phase === 'mises') return p.mise > 0 ? ['miser', 'distribuer'] : ['miser'];
  if (vue.phase === 'jeu' && vue.tour === place) return p.cartes.length === 2 ? ['tirer', 'rester', 'doubler'] : ['tirer', 'rester'];
  if (vue.phase === 'reglement') return ['nouvelleManche'];
  return [];
}
