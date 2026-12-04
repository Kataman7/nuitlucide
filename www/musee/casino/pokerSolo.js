// La partie de poker contre les trois automates du musée : les règles (regles/poker.js) tournent
// dans le navigateur, chaque automate réfléchit PAUSE secondes puis joue (regles/automates.js).
// Même interface que les tables de blackjack : vue(), actions(), envoyer(action), maj(dt), evenements().
import { AUTOMATES, conseilPoker, decider } from './regles/automates.js';
import { entierAleatoire } from './regles/hasard.js';
import { appliquer, CAVE, gestesPoker, nouvellePartie, vuePoker } from './regles/poker.js';

export const PAUSE_AUTOMATE = 1.2;
const AUCUN = Object.freeze([]);
const EN_JEU = new Set(['preflop', 'flop', 'tournant', 'riviere']);
const VOIX_RUES = new Set(['flop', 'tournant', 'riviere', 'abattage']);

// Ce que la table dit d'un geste (sous-titre).
export function phraseGeste(pseudo, voix, mise) {
  return {
    couche: `${pseudo} se couche.`,
    suivi: `${pseudo} suit.`,
    relance: `${pseudo} relance à ${mise}.`,
    tapis: `${pseudo} fait tapis !`,
    'parole-dite': `${pseudo} : parole.`,
  }[voix] ?? null;
}

export function creerPokerSolo({ tapis = CAVE, hasard = entierAleatoire, pause = PAUSE_AUTOMATE, essais } = {}) {
  let etat = appliquer(nouvellePartie(), { type: 'assoir', place: 0, id: 'moi', pseudo: 'Vous', tapis }, hasard).etat;
  AUTOMATES.forEach((a, k) => {
    etat = appliquer(etat, { type: 'assoir', place: k + 1, id: a.id, pseudo: a.pseudo, tapis: CAVE, automate: true }, hasard).etat;
  });
  let vue = vuePoker(etat, 0);
  let attente = 0;
  let file = [];
  // la dernière intention de chaque automate : un bluff se révèle à l'abattage
  const pensees = [null, null, null, null];

  function faire(action, place = 0) {
    const r = appliquer(etat, { ...action, place }, hasard);
    if (r.refus) {
      file.push({ type: 'refus', raison: r.refus });
      return false;
    }
    etat = r.etat;
    for (const a of r.annonces) {
      const qui = etat.joueurs[a.place];
      if (a.voix === 'parole' && a.place === 0) file.push({ type: 'annonce', voix: 'a-vous' });
      else if (VOIX_RUES.has(a.voix)) file.push({ type: 'annonce', voix: a.voix });
      else if (qui && a.place !== 0) {
        const texte = phraseGeste(qui.pseudo, a.voix, qui.mise);
        if (texte) file.push({ type: 'dit', texte });
      }
    }
    if (etat.phase === 'abattage' && r.annonces.some((a) => a.voix === 'abattage' || a.voix === 'gagne-sans-abattage')) bilan();
    vue = vuePoker(etat, 0);
    return true;
  }

  // À l'abattage : qui gagne quoi, avec quelle main, et quels automates bluffaient.
  function bilan() {
    const phrases = etat.gagnants.map((g) => {
      const noms = g.places.map((i) => etat.joueurs[i].pseudo).join(' et ');
      const main = etat.joueurs[g.places[0]].main;
      return `${noms} ${g.places.length > 1 ? 'partagent' : g.places[0] === 0 ? 'gagnez' : 'gagne'} ${g.montant} jetons${main ? ` avec ${main.nom.charAt(0).toLowerCase()}${main.nom.slice(1)}` : ''}.`;
    });
    etat.joueurs.forEach((j, i) => {
      if (j && i > 0 && pensees[i] === 'bluff') phrases.push(`${j.pseudo} bluffait${j.main ? ` : ${j.main.nom.toLowerCase()}` : ''}.`);
    });
    pensees.fill(null);
    file.push({ type: 'bilan', texte: phrases.join(' '), gain: etat.joueurs[0]?.gain ?? 0 });
  }

  return {
    solo: true,
    place: 0,
    vue: () => vue,
    actions() {
      if (vue.phase === 'attente' || vue.phase === 'abattage') return ['donner'];
      return gestesPoker(vue, 0);
    },
    get tapis() {
      return etat.joueurs[0]?.tapis ?? 0;
    },
    envoyer(action) {
      if (action.type === 'donner') {
        if ((etat.joueurs[0]?.tapis ?? 0) < 1) {
          file.push({ type: 'refus', raison: 'plus de jetons sur la table' });
          return false;
        }
        // un automate ruiné rachète des jetons : la table reste à quatre
        AUTOMATES.forEach((a, k) => {
          const j = etat.joueurs[k + 1];
          if (j && j.tapis < 1) j.tapis = CAVE;
        });
        return faire({ type: 'donner' });
      }
      return faire(action);
    },
    // Ajoute des jetons au tapis du visiteur entre deux mains.
    recaver(n) {
      if (EN_JEU.has(etat.phase) || !etat.joueurs[0] || n < 1) return false;
      etat.joueurs[0].tapis += n;
      vue = vuePoker(etat, 0);
      return true;
    },
    conseil: () => conseilPoker(vue, 0, hasard, essais).texte,
    maj(dt) {
      if (!EN_JEU.has(etat.phase) || etat.tour <= 0 || !etat.joueurs[etat.tour]?.automate) {
        attente = 0;
        return false;
      }
      attente += dt;
      if (attente >= pause) {
        attente = 0;
        const i = etat.tour;
        const d = decider(vuePoker(etat, i), i, AUTOMATES[i - 1], hasard, essais);
        pensees[i] = d.pensee === 'bluff' ? 'bluff' : pensees[i];
        faire(d, i);
      }
      return true;
    },
    evenements() {
      if (!file.length) return AUCUN;
      const f = file;
      file = [];
      return f;
    },
    fermer() {},
  };
}
