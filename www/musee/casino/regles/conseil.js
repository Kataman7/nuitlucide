// Le conseil du croupier : la stratégie de base du blackjack (règles de la maison : le croupier
// reste sur 17, doubler sur deux cartes, pas de séparation) et le risque réel de sauter, calculé
// sur les cartes que le joueur n'a pas vues. Le croupier ne triche pas : il ne lit pas le sabot,
// il compte seulement ce qui est sur la table, comme le ferait un bon joueur.
import { NOMS_RANGS, PAQUETS, points, rang, valeur } from './blackjack.js';

// Probabilité de dépasser 21 en tirant une carte, sachant les cartes visibles sur la table.
export function probaSauter(main, visibles = main, paquets = PAQUETS) {
  // 13 rangs : combien de chaque rang reste-t-il hors de vue ?
  const restants = Array.from({ length: 13 }, () => 4 * paquets);
  for (const c of visibles) if (c !== null && c !== undefined) restants[rang(c)] = Math.max(0, restants[rang(c)] - 1);
  const total = restants.reduce((s, n) => s + n, 0);
  if (!total) return 0;
  // L'As peut toujours compter 1 : on ajoute la carte la plus basse possible de chaque rang.
  const dur = valeur(main).souple ? valeur(main).total - 10 : valeur(main).total;
  let sautent = 0;
  restants.forEach((n, r) => {
    if (dur + Math.min(r + 1, 10) > 21) sautent += n;
  });
  return sautent / total;
}

// Valeur affichée de la carte visible du croupier : 2 à 10, ou 11 pour l'As.
const montre = (c) => (rang(c) === 0 ? 11 : points(c));

// Stratégie de base, réduite à trois gestes : 'tirer', 'rester', 'doubler'.
export function conseilBase(main, carteCroupier) {
  const v = valeur(main);
  const d = montre(carteCroupier);
  const peutDoubler = main.length === 2;
  const doubleSinon = (siDouble, sinon) => (peutDoubler && siDouble ? 'doubler' : sinon);
  if (v.souple) {
    if (v.total >= 19) return 'rester';
    if (v.total === 18) {
      if (d >= 3 && d <= 6) return doubleSinon(true, 'rester');
      return d >= 9 ? 'tirer' : 'rester';
    }
    if (v.total === 17) return doubleSinon(d >= 3 && d <= 6, 'tirer');
    if (v.total >= 15) return doubleSinon(d >= 4 && d <= 6, 'tirer');
    return doubleSinon(d >= 5 && d <= 6, 'tirer');
  }
  if (v.total >= 17) return 'rester';
  if (v.total >= 13) return d <= 6 ? 'rester' : 'tirer';
  if (v.total === 12) return d >= 4 && d <= 6 ? 'rester' : 'tirer';
  if (v.total === 11) return doubleSinon(d <= 10, 'tirer');
  if (v.total === 10) return doubleSinon(d <= 9, 'tirer');
  if (v.total === 9) return doubleSinon(d >= 3 && d <= 6, 'tirer');
  return 'tirer';
}

const pourcent = (p) => `${Math.round(p * 100)} %`;
const VERBES = { tirer: 'je tirerais', rester: 'je resterais', doubler: 'je doublerais' };
// « contre un As », « contre une dame », « contre un sept »
const NOM_CROUPIER = (c) => {
  if (rang(c) === 0) return 'un As';
  return `${rang(c) === 11 ? 'une' : 'un'} ${NOMS_RANGS[rang(c)].toLowerCase()}`;
};

// La phrase du croupier : le geste conseillé et le risque chiffré, en une ou deux phrases.
export function phraseConseil(main, carteCroupier, visibles) {
  const geste = conseilBase(main, carteCroupier);
  const p = probaSauter(main, visibles);
  const v = valeur(main);
  const base = `Avec ${v.souple ? `${v.total} souple` : v.total} contre ${NOM_CROUPIER(carteCroupier)}, ${VERBES[geste]}.`;
  if (p === 0) return { geste, risque: p, texte: `${base} Aucune carte ne peut vous faire sauter.` };
  return { geste, risque: p, texte: `${base} Risque de sauter si vous tirez : ${pourcent(p)}.` };
}
