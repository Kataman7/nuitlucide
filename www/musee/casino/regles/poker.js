// Les règles du Texas Hold'em de la salle de jeu, sans rendu ni réseau : évaluation des mains,
// enchères sans limite, pots annexes, abattage. Un réducteur pur, comme le blackjack :
// appliquer(etat, action, hasard) rend { etat, annonces, refus }. De 2 à 4 joueurs.
// Une carte est un entier de 0 à 51 (rang = c % 13, 0 = As ; couleur = c / 13).
import { nouveauSabot } from './blackjack.js';
import { entierAleatoire } from './hasard.js';

export const PETITE_BLINDE = 1;
export const GROSSE_BLINDE = 2;
export const CAVE = 20;
export const PLACES_POKER = 4;
export const CATEGORIES = ['Hauteur', 'Paire', 'Double paire', 'Brelan', 'Quinte', 'Couleur', 'Full', 'Carré', 'Quinte flush'];
const NOMS_VALEURS = { 14: 'As', 13: 'Roi', 12: 'Dame', 11: 'Valet' };
export const nomValeur = (v) => NOMS_VALEURS[v] ?? String(v);
// Valeur au poker : l'As vaut 14 (et 1 dans la quinte basse).
export const valeurPoker = (c) => (c % 13 === 0 ? 14 : (c % 13) + 1);

// Plus haute quinte dans une liste de valeurs distinctes triées décroissantes (0 si aucune).
function quinte(valeurs) {
  const v = valeurs.includes(14) ? [...valeurs, 1] : valeurs;
  let suite = 1;
  for (let i = 1; i < v.length; i += 1) {
    suite = v[i] === v[i - 1] - 1 ? suite + 1 : 1;
    if (suite >= 5) return v[i] + 4;
  }
  return 0;
}

// La meilleure main de 5 cartes parmi 5 à 7 : { rang (0 à 8), valeurs (départage), nom }.
export function evaluer(cartes) {
  const parValeur = new Map();
  const parCouleur = [[], [], [], []];
  for (const c of cartes) {
    const v = valeurPoker(c);
    parValeur.set(v, (parValeur.get(v) ?? 0) + 1);
    parCouleur[Math.floor(c / 13) % 4].push(v);
  }
  const distinctes = [...parValeur.keys()].sort((a, b) => b - a);
  const couleur = parCouleur.find((l) => l.length >= 5);
  if (couleur) {
    const qf = quinte([...new Set(couleur)].sort((a, b) => b - a));
    if (qf) return { rang: 8, valeurs: [qf], nom: qf === 14 ? 'Quinte flush royale' : `Quinte flush au ${nomValeur(qf)}` };
  }
  // groupes : [valeur, nombre], du plus nombreux au plus haut
  const groupes = [...parValeur.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const [g1, g2] = groupes;
  const hauts = (sauf, n) => distinctes.filter((v) => !sauf.includes(v)).slice(0, n);
  if (g1[1] === 4) return { rang: 7, valeurs: [g1[0], ...hauts([g1[0]], 1)], nom: `Carré de ${nomValeur(g1[0])}` };
  if (g1[1] === 3 && g2?.[1] >= 2) return { rang: 6, valeurs: [g1[0], g2[0]], nom: `Full aux ${nomValeur(g1[0])} par les ${nomValeur(g2[0])}` };
  if (couleur) return { rang: 5, valeurs: [...couleur].sort((a, b) => b - a).slice(0, 5), nom: `Couleur au ${nomValeur(Math.max(...couleur))}` };
  const q = quinte(distinctes);
  if (q) return { rang: 4, valeurs: [q], nom: `Quinte au ${nomValeur(q)}` };
  if (g1[1] === 3) return { rang: 3, valeurs: [g1[0], ...hauts([g1[0]], 2)], nom: `Brelan de ${nomValeur(g1[0])}` };
  if (g1[1] === 2 && g2?.[1] === 2) return { rang: 2, valeurs: [g1[0], g2[0], ...hauts([g1[0], g2[0]], 1)], nom: `Double paire, ${nomValeur(g1[0])} et ${nomValeur(g2[0])}` };
  if (g1[1] === 2) return { rang: 1, valeurs: [g1[0], ...hauts([g1[0]], 3)], nom: `Paire de ${nomValeur(g1[0])}` };
  return { rang: 0, valeurs: distinctes.slice(0, 5), nom: `Hauteur ${nomValeur(distinctes[0])}` };
}

// > 0 si a bat b, < 0 si b bat a, 0 en cas d'égalité.
export function comparer(a, b) {
  if (a.rang !== b.rang) return a.rang - b.rang;
  for (let i = 0; i < Math.max(a.valeurs.length, b.valeurs.length); i += 1) {
    const d = (a.valeurs[i] ?? 0) - (b.valeurs[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// Les pots, d'après ce que chacun a engagé : le principal, puis un annexe par tapis plus court.
export function pots(engages, enLice) {
  const niveaux = [...new Set(engages.filter((e, i) => e > 0 && enLice[i]))].sort((a, b) => a - b);
  const res = [];
  let bas = 0;
  for (const haut of niveaux) {
    const montant = engages.reduce((s, e) => s + Math.max(0, Math.min(e, haut) - bas), 0);
    const ayants = engages.flatMap((e, i) => (enLice[i] && e >= haut ? [i] : []));
    if (montant > 0) res.push({ montant, ayants });
    bas = haut;
  }
  // ce qu'ont engagé les joueurs couchés au-delà du dernier niveau revient au dernier pot
  const reste = engages.reduce((s, e) => s + Math.max(0, e - bas), 0);
  if (reste && res.length) res[res.length - 1].montant += reste;
  return res;
}

const cloner = (e) => JSON.parse(JSON.stringify(e));
const joueurVide = (id, pseudo, tapis, automate) => ({ id, pseudo, tapis, automate: Boolean(automate), mise: 0, engage: 0, cartes: [], etat: 'attend', aParle: false, gain: 0, main: null });

export function nouvellePartie({ places = PLACES_POKER } = {}) {
  return { phase: 'attente', main: 0, bouton: -1, joueurs: Array.from({ length: places }, () => null), board: [], sabot: [], tour: -1, miseCourante: 0, relanceMin: GROSSE_BLINDE, gagnants: [] };
}

const actifs = (e) => e.joueurs.flatMap((j, i) => (j && (j.etat === 'actif' || j.etat === 'tapis') ? [i] : []));
const peuventParler = (e) => e.joueurs.flatMap((j, i) => (j?.etat === 'actif' ? [i] : []));
const suivantDe = (e, i, ok) => {
  const n = e.joueurs.length;
  for (let k = 1; k <= n; k += 1) {
    const j = (i + k) % n;
    if (ok(e.joueurs[j], j)) return j;
  }
  return -1;
};

function miser(e, i, montant) {
  const j = e.joueurs[i];
  const m = Math.min(montant, j.tapis);
  j.tapis -= m;
  j.mise += m;
  j.engage += m;
  if (j.tapis === 0) j.etat = 'tapis';
  return m;
}

function abattage(e, annonces) {
  const enLice = e.joueurs.map((j) => Boolean(j && (j.etat === 'actif' || j.etat === 'tapis')));
  const seul = enLice.filter(Boolean).length === 1;
  e.joueurs.forEach((j, i) => {
    if (j && enLice[i] && !seul) j.main = evaluer([...j.cartes, ...e.board]);
  });
  e.gagnants = [];
  for (const pot of pots(e.joueurs.map((j) => j?.engage ?? 0), enLice)) {
    let meilleurs = [pot.ayants[0]];
    for (const i of pot.ayants.slice(1)) {
      if (seul) break;
      const d = comparer(e.joueurs[i].main, e.joueurs[meilleurs[0]].main);
      if (d > 0) meilleurs = [i];
      else if (d === 0) meilleurs.push(i);
    }
    const part = Math.floor(pot.montant / meilleurs.length);
    let reste = pot.montant - part * meilleurs.length;
    for (const i of meilleurs) {
      e.joueurs[i].gain += part + (reste > 0 ? 1 : 0);
      reste -= 1;
    }
    e.gagnants.push({ montant: pot.montant, places: meilleurs });
  }
  for (const j of e.joueurs) if (j) j.tapis += j.gain;
  e.phase = 'abattage';
  e.tour = -1;
  annonces.push({ voix: seul ? 'gagne-sans-abattage' : 'abattage' });
}

// Fin d'un tour d'enchères : carte(s) suivante(s), ou abattage.
function rueSuivante(e, annonces, hasard) {
  for (const j of e.joueurs) {
    if (!j) continue;
    j.mise = 0;
    j.aParle = false;
  }
  e.miseCourante = 0;
  e.relanceMin = GROSSE_BLINDE;
  const suite = { preflop: ['flop', 3], flop: ['tournant', 1], tournant: ['riviere', 1] }[e.phase];
  if (!suite || actifs(e).length < 2) {
    // tout le monde à tapis : on dévoile le reste du tableau avant l'abattage
    if (actifs(e).length >= 2) while (e.board.length < 5) e.board.push(e.sabot.pop());
    abattage(e, annonces);
    return;
  }
  e.phase = suite[0];
  for (let k = 0; k < suite[1]; k += 1) e.board.push(e.sabot.pop());
  annonces.push({ voix: e.phase });
  if (peuventParler(e).length < 2) {
    rueSuivante(e, annonces, hasard);
    return;
  }
  e.tour = suivantDe(e, e.bouton, (j) => j?.etat === 'actif');
  annonces.push({ voix: 'parole', place: e.tour });
}

// Après une action : au suivant, ou fin du tour d'enchères.
function apres(e, annonces, hasard) {
  if (actifs(e).length === 1) {
    abattage(e, annonces);
    return;
  }
  const attendent = peuventParler(e).filter((i) => !e.joueurs[i].aParle || e.joueurs[i].mise < e.miseCourante);
  if (!attendent.length) {
    rueSuivante(e, annonces, hasard);
    return;
  }
  e.tour = suivantDe(e, e.tour, (j, i) => attendent.includes(i));
  annonces.push({ voix: 'parole', place: e.tour });
}

const ACTIONS = {
  assoir(e, a) {
    const i = Number.isInteger(a.place) ? a.place : e.joueurs.findIndex((j) => !j);
    if (i < 0 || i >= e.joueurs.length) return 'table complète';
    if (e.joueurs[i]) return 'place prise';
    if (!Number.isInteger(a.tapis) || a.tapis < GROSSE_BLINDE) return `il faut au moins ${GROSSE_BLINDE} jetons`;
    e.joueurs[i] = joueurVide(a.id ?? `place-${i}`, String(a.pseudo ?? `Place ${i + 1}`).slice(0, 24), a.tapis, a.automate);
    return null;
  },
  lever(e, a, annonces, hasard) {
    const j = e.joueurs[a.place];
    if (!j) return 'place vide';
    if (j.etat === 'actif' && e.phase !== 'attente' && e.phase !== 'abattage') {
      j.etat = 'couche';
      j.part = true;
      if (e.tour === a.place) apres(e, annonces, hasard);
      return null;
    }
    e.joueurs[a.place] = null;
    return null;
  },
  donner(e, a, annonces, hasard) {
    if (e.phase !== 'attente' && e.phase !== 'abattage') return 'main en cours';
    // les joueurs partis ou sans jetons quittent la table
    e.joueurs = e.joueurs.map((j) => (j && !j.part && j.tapis > 0 ? { ...joueurVide(j.id, j.pseudo, j.tapis, j.automate) } : null));
    const assis = e.joueurs.flatMap((j, i) => (j ? [i] : []));
    if (assis.length < 2) return 'il faut deux joueurs';
    e.main += 1;
    e.board = [];
    e.gagnants = [];
    e.sabot = nouveauSabot(hasard, 1);
    e.bouton = suivantDe(e, e.bouton, Boolean);
    for (const i of assis) e.joueurs[i].etat = 'actif';
    // à deux, le bouton est la petite blinde
    const pb = assis.length === 2 ? e.bouton : suivantDe(e, e.bouton, Boolean);
    const gb = suivantDe(e, pb, Boolean);
    miser(e, pb, PETITE_BLINDE);
    miser(e, gb, GROSSE_BLINDE);
    e.miseCourante = GROSSE_BLINDE;
    e.relanceMin = GROSSE_BLINDE;
    annonces.push({ voix: 'petite-blinde', place: pb }, { voix: 'grosse-blinde', place: gb });
    for (let k = 0; k < 2; k += 1) for (const i of assis) e.joueurs[i].cartes.push(e.sabot.pop());
    e.phase = 'preflop';
    e.tour = gb;
    apres(e, annonces, hasard);
    return null;
  },
  coucher(e, a, annonces, hasard) {
    e.joueurs[a.place].etat = 'couche';
    annonces.push({ voix: 'couche', place: a.place });
    apres(e, annonces, hasard);
    return null;
  },
  parole(e, a, annonces, hasard) {
    const j = e.joueurs[a.place];
    if (j.mise < e.miseCourante) return 'il faut suivre ou se coucher';
    j.aParle = true;
    annonces.push({ voix: 'parole-dite', place: a.place });
    apres(e, annonces, hasard);
    return null;
  },
  suivre(e, a, annonces, hasard) {
    const j = e.joueurs[a.place];
    if (j.mise >= e.miseCourante) return 'rien à suivre';
    miser(e, a.place, e.miseCourante - j.mise);
    j.aParle = true;
    annonces.push({ voix: j.etat === 'tapis' ? 'tapis' : 'suivi', place: a.place });
    apres(e, annonces, hasard);
    return null;
  },
  relancer(e, a, annonces, hasard) {
    const j = e.joueurs[a.place];
    const total = a.montant;
    const max = j.mise + j.tapis;
    if (!Number.isInteger(total) || total > max) return 'pas assez de jetons';
    if (total < e.miseCourante + e.relanceMin && total < max) return `relance de ${e.relanceMin} au moins`;
    if (total <= e.miseCourante) return 'relance trop basse';
    e.relanceMin = Math.max(e.relanceMin, total - e.miseCourante);
    e.miseCourante = total;
    miser(e, a.place, total - j.mise);
    j.aParle = true;
    annonces.push({ voix: j.etat === 'tapis' ? 'tapis' : 'relance', place: a.place });
    apres(e, annonces, hasard);
    return null;
  },
  tapis(e, a, annonces, hasard) {
    const j = e.joueurs[a.place];
    const total = j.mise + j.tapis;
    if (total > e.miseCourante) return ACTIONS.relancer(e, { ...a, montant: total }, annonces, hasard);
    return ACTIONS.suivre(e, a, annonces, hasard);
  },
};

const DE_JEU = new Set(['coucher', 'parole', 'suivre', 'relancer', 'tapis']);
export const TYPES_POKER = Object.keys(ACTIONS);

export function appliquer(etat, action, hasard = entierAleatoire) {
  const faire = ACTIONS[action?.type];
  if (!faire) return { etat, annonces: [], refus: 'action inconnue' };
  if (DE_JEU.has(action.type) && (!['preflop', 'flop', 'tournant', 'riviere'].includes(etat.phase) || etat.tour !== action.place)) {
    return { etat, annonces: [], refus: 'pas votre tour' };
  }
  const e = cloner(etat);
  const annonces = [];
  const refus = faire(e, action, annonces, hasard);
  return refus ? { etat, annonces: [], refus } : { etat: e, annonces, refus: null };
}

// Ce qu'une place a le droit de voir : ses cartes, le tableau ; les autres mains seulement à l'abattage.
export function vuePoker(etat, place = -1) {
  const montre = etat.phase === 'abattage';
  return {
    phase: etat.phase,
    main: etat.main,
    bouton: etat.bouton,
    tour: etat.tour,
    moi: place,
    board: [...etat.board],
    miseCourante: etat.miseCourante,
    relanceMin: etat.relanceMin,
    pot: etat.joueurs.reduce((s, j) => s + (j?.engage ?? 0), 0),
    gagnants: etat.gagnants.map((g) => ({ ...g, places: [...g.places] })),
    joueurs: etat.joueurs.map((j, i) => {
      if (!j) return null;
      const visible = i === place || (montre && j.etat !== 'couche');
      return { pseudo: j.pseudo, automate: j.automate, tapis: j.tapis, mise: j.mise, engage: j.engage, etat: j.etat, gain: j.gain, cartes: j.cartes.map((c) => (visible ? c : null)), main: montre ? j.main : null };
    }),
  };
}

// Les gestes possibles pour la place qui a la parole.
export function gestesPoker(vue, place = vue.moi) {
  const j = vue.joueurs[place];
  if (!j || vue.tour !== place || j.etat !== 'actif') return [];
  const g = ['coucher'];
  g.push(j.mise >= vue.miseCourante ? 'parole' : 'suivre');
  if (j.tapis + j.mise > vue.miseCourante + vue.relanceMin) g.push('relancer');
  g.push('tapis');
  return g;
}
