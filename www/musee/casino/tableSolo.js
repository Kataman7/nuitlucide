// La table de blackjack en solo : les règles du casino (regles/blackjack.js) tournent dans le
// navigateur, le croupier joue seul un pas toutes les PAUSE secondes. Même interface que la table
// à plusieurs (tableReseau.js) : vue(), envoyer(action), maj(dt), evenements().
// Les événements disent à la table ce qu'il faut faire : annonce (une réplique), debit ou credit
// (la caisse de jetons), refus.
import { actionsPossibles, appliquer, nouvelleTable, vuePour } from './regles/blackjack.js';
import { entierAleatoire } from './regles/hasard.js';

export const PAUSE_CROUPIER = 0.9;
const AUCUN = Object.freeze([]);

export function creerTableSolo({ place = 0, hasard = entierAleatoire, pause = PAUSE_CROUPIER } = {}) {
  let etat = appliquer(nouvelleTable(), { type: 'assoir', place, id: 'moi', pseudo: 'Vous' }, hasard).etat;
  let vue = vuePour(etat, place);
  let attente = 0;
  let file = [];

  function faire(action) {
    const avant = etat;
    const r = appliquer(etat, { ...action, place }, hasard);
    if (r.refus) {
      file.push({ type: 'refus', raison: r.refus });
      return false;
    }
    etat = r.etat;
    for (const a of r.annonces) if (a.place === undefined || a.place === place) file.push({ type: 'annonce', voix: a.voix });
    const p0 = avant.places[place];
    const p1 = etat.places[place];
    // la mise (et la seconde moitié d'un doublé) sort de la caisse ; le gain y rentre au règlement
    if (action.type === 'miser') file.push({ type: 'debit', n: p1.mise });
    if (action.type === 'doubler') file.push({ type: 'debit', n: p1.mise - p0.mise });
    if (avant.phase !== 'reglement' && etat.phase === 'reglement' && p1?.retour) file.push({ type: 'credit', n: p1.retour });
    vue = vuePour(etat, place);
    return true;
  }

  return {
    solo: true,
    place,
    vue: () => vue,
    actions: () => actionsPossibles(vue, place),
    // miser lance la donne tout de suite : un seul geste par manche
    envoyer(action) {
      if (action.type === 'miser') {
        if (etat.phase === 'reglement') faire({ type: 'nouvelleManche' });
        return faire(action) && faire({ type: 'distribuer' });
      }
      return faire(action);
    },
    maj(dt) {
      if (etat.phase !== 'croupier') {
        attente = 0;
        return false;
      }
      attente += dt;
      if (attente >= pause) {
        attente = 0;
        faire({ type: 'croupier' });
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
