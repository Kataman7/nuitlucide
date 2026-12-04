// Les automates joueurs de la table de poker : trois pièces de la collection du musée, chacune avec
// son caractère. Ils estiment leurs chances de gagner par simulation (Monte-Carlo : des centaines
// de fins de main tirées au hasard), les comparent à la cote du pot, et bluffent selon leur nature.
// Le même calcul sert au conseil donné au visiteur : « ta main gagne 43 % du temps ».
import { comparer, evaluer } from './poker.js';
import { entierAleatoire } from './hasard.js';

export const AUTOMATES = [
  { id: 'turc', pseudo: 'Le Turc mécanique', bluff: 0.22, audace: 0.65, phrase: 'Le Turc ne montre jamais ce qu’il cache.' },
  { id: 'ada', pseudo: 'Ada, la calculatrice', bluff: 0.03, audace: 0.35, phrase: 'Ada ne joue que ce que les chiffres permettent.' },
  { id: 'pianiste', pseudo: 'La Musicienne', bluff: 0.12, audace: 0.5, phrase: 'La Musicienne suit son humeur.' },
];
export const ESSAIS = 240;

// Chances de gagner (égalités partagées) d'une main contre `adversaires` mains inconnues.
export function equite(main, board, adversaires, hasard = entierAleatoire, essais = ESSAIS) {
  if (adversaires < 1) return 1;
  const connues = new Set([...main, ...board]);
  const reste = [];
  for (let c = 0; c < 52; c += 1) if (!connues.has(c)) reste.push(c);
  const besoin = 2 * adversaires + (5 - board.length);
  let score = 0;
  for (let n = 0; n < essais; n += 1) {
    // tirage partiel de Fisher-Yates : les `besoin` premières cartes du reste
    for (let i = 0; i < besoin; i += 1) {
      const j = i + hasard(reste.length - i);
      [reste[i], reste[j]] = [reste[j], reste[i]];
    }
    const tableau = [...board, ...reste.slice(2 * adversaires, besoin)];
    const moi = evaluer([...main, ...tableau]);
    let meilleur = true;
    let egaux = 1;
    for (let a = 0; a < adversaires && meilleur; a += 1) {
      const d = comparer(moi, evaluer([reste[2 * a], reste[2 * a + 1], ...tableau]));
      if (d < 0) meilleur = false;
      else if (d === 0) egaux += 1;
    }
    if (meilleur) score += 1 / egaux;
  }
  return score / essais;
}

// Ce qu'il faut mettre pour suivre, et la cote du pot (part du pot final que l'on paie).
export function cote(vue, place) {
  const j = vue.joueurs[place];
  const aSuivre = Math.max(0, Math.min(vue.miseCourante - j.mise, j.tapis));
  return { aSuivre, cote: aSuivre ? aSuivre / (vue.pot + aSuivre) : 0 };
}

const adversairesDe = (vue, place) => vue.joueurs.filter((j, i) => i !== place && j && (j.etat === 'actif' || j.etat === 'tapis')).length;

// Une relance à la mesure du pot (trois quarts du pot), bornée par la relance minimale et le tapis.
export function montantRelance(vue, place, part = 0.75) {
  const j = vue.joueurs[place];
  const voulu = vue.miseCourante + Math.max(vue.relanceMin, Math.round(vue.pot * part));
  return Math.min(voulu, j.mise + j.tapis);
}

// La décision d'un automate : { type, montant? , pensee } (la pensée n'est montrée qu'à l'abattage).
export function decider(vue, place, caractere, hasard = entierAleatoire, essais = ESSAIS) {
  const j = vue.joueurs[place];
  const e = equite(j.cartes, vue.board, adversairesDe(vue, place), hasard, essais);
  const { aSuivre, cote: c } = cote(vue, place);
  const de = hasard(1000) / 1000;
  const relance = () => {
    const m = montantRelance(vue, place, 0.5 + caractere.audace * 0.5);
    return m >= j.mise + j.tapis ? { type: 'tapis' } : { type: 'relancer', montant: m };
  };
  const peutRelancer = j.tapis + j.mise > vue.miseCourante + vue.relanceMin;
  // forte main : relance (un peu moins souvent pour un caractère prudent, qui piège en suivant)
  if (e > 0.72 - caractere.audace * 0.15 && peutRelancer && de > 0.2 * (1 - caractere.audace)) return { ...relance(), pensee: 'forte', equite: e };
  if (aSuivre === 0) {
    if (peutRelancer && de < caractere.bluff) return { ...relance(), pensee: 'bluff', equite: e };
    return { type: 'parole', pensee: 'attend', equite: e };
  }
  // assez de chances pour payer la cote : suit ; sinon bluffe parfois, ou se couche
  if (e >= c - 0.03 * caractere.audace) return { type: 'suivre', pensee: 'cote', equite: e };
  if (peutRelancer && de < caractere.bluff * 0.6) return { ...relance(), pensee: 'bluff', equite: e };
  return { type: 'coucher', pensee: 'prudence', equite: e };
}

const pourcent = (p) => `${Math.round(p * 100)} %`;

// Le conseil donné au visiteur qui le demande : ses chances et ce que demande la cote.
export function conseilPoker(vue, place, hasard = entierAleatoire, essais = ESSAIS) {
  const j = vue.joueurs[place];
  const n = adversairesDe(vue, place);
  const e = equite(j.cartes, vue.board, n, hasard, essais);
  const { aSuivre, cote: c } = cote(vue, place);
  const contre = `Contre ${n} adversaire${n > 1 ? 's' : ''}, ta main gagne environ ${pourcent(e)} du temps.`;
  if (!aSuivre) return { equite: e, texte: `${contre} Parler ne coûte rien${e > 0.6 ? ' ; relancer ferait payer les autres' : ''}.` };
  const avis = e >= c ? 'Suivre est rentable à long terme.' : 'Suivre coûte plus que ce que la main rapporte en moyenne.';
  return { equite: e, texte: `${contre} Suivre coûte ${aSuivre} pour un pot de ${vue.pot} : il faut gagner ${pourcent(c)} du temps. ${avis}` };
}
