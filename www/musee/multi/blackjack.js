// Règles du blackjack, communes au navigateur et au serveur des tables (edge/casino/table.js).
// Le serveur tient le sabot, les mises et les tours : le navigateur n'affiche que ce qu'il reçoit.
// Une carte est un nombre de 0 à 51 : rang = c % 13 (0 = as … 12 = roi), couleur = c / 13.

export const RANGS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
export const COULEURS = ['pique', 'coeur', 'carreau', 'trefle'];
export const JEUX_PAR_SABOT = 6;
export const MISE_MIN = 1;
export const MISE_MAX = 10;

export const carte = (c) => ({ rang: RANGS[c % 13], couleur: COULEURS[Math.floor(c / 13)] });
const points = (c) => Math.min(10, (c % 13) + 1); // as = 1, figures = 10

/** Valeur d'une main : un as compte 11 tant que la main ne dépasse pas 21. */
export function valeur(cartes) {
  let total = 0;
  let as = 0;
  for (const c of cartes) {
    total += points(c);
    if (c % 13 === 0) as += 1;
  }
  const souple = as > 0 && total + 10 <= 21;
  return { total: souple ? total + 10 : total, souple };
}

export const estBlackjack = (cartes) => cartes.length === 2 && valeur(cartes).total === 21;
export const sauteLaBanque = (cartes) => valeur(cartes).total > 21;

/** Le croupier tire jusqu'à 16 et reste à 17 (17 souple compris). */
export const croupierTire = (cartes) => valeur(cartes).total < 17;

/**
 * Gain net d'une main contre le croupier (mise déjà engagée) :
 * blackjack payé 3 pour 2, victoire 1 pour 1, égalité rendue, défaite perdue.
 */
export function gain(mise, joueur, croupier) {
  if (sauteLaBanque(joueur)) return -mise;
  const bj = estBlackjack(joueur);
  const bjCroupier = estBlackjack(croupier);
  if (bj && !bjCroupier) return Math.floor(mise * 1.5);
  if (bjCroupier && !bj) return -mise;
  if (sauteLaBanque(croupier)) return mise;
  const j = valeur(joueur).total;
  const c = valeur(croupier).total;
  if (j > c) return mise;
  return j < c ? -mise : 0;
}

/** Entier uniforme dans [0, n[ par rejet (aucun biais), à partir de crypto.getRandomValues. */
export function hasardUniforme(n, aleas = (t) => crypto.getRandomValues(t)) {
  const plafond = Math.floor(0x1_0000_0000 / n) * n;
  const t = new Uint32Array(1);
  for (;;) {
    aleas(t);
    if (t[0] < plafond) return t[0] % n;
  }
}

/** Sabot de 6 jeux mélangé (Fisher-Yates). */
export function nouveauSabot(hasard = hasardUniforme, jeux = JEUX_PAR_SABOT) {
  const sabot = Array.from({ length: 52 * jeux }, (_, k) => k % 52);
  for (let k = sabot.length - 1; k > 0; k--) {
    const j = hasard(k + 1);
    [sabot[k], sabot[j]] = [sabot[j], sabot[k]];
  }
  return sabot;
}

export const miseValide = (m) => Number.isInteger(m) && m >= MISE_MIN && m <= MISE_MAX;
