// Ce que le casino fait gagner : des souvenirs du musée. Une machine à sous tire une œuvre ; une
// main gagnée au blackjack en fait découvrir une aussi (« les souvenirs paient trois contre deux »).
// Le guide, une IA qui consulte le musée, relie ce souvenir à ceux que le visiteur a déjà réveillés ;
// s'il dort, un commentaire écrit à l'avance prend sa place.
import { commentaireDeRepli, questionGuide, sansAdresses, tirer } from '../../machine.js';

export const SOURCES = {
  guide: 'Commentaire du guide, une IA qui consulte le musée à chaque partie.',
  repli: 'Le guide dort : commentaire écrit à l’avance par l’équipe du musée.',
};
const DEBUT_MACHINE = 'Machine à souvenirs : je viens de tirer';
const DEBUTS = { machine: DEBUT_MACHINE, table: 'Table de blackjack du casino : je viens de gagner' };

// La question posée au guide, selon le jeu.
export function questionCasino(oeuvre, reveillees, jeu = 'machine') {
  return questionGuide(oeuvre, reveillees).replace(DEBUT_MACHINE, DEBUTS[jeu] ?? DEBUT_MACHINE);
}

export async function commentaireGuide({ oeuvre, musee, caisse, demanderGuide, jeu = 'machine' }) {
  const reveillees = caisse.reveilles.map((id) => musee.oeuvres.find((o) => o.id === id)).filter(Boolean);
  try {
    const r = await demanderGuide(questionCasino(oeuvre, reveillees, jeu));
    if (!r?.reponse) throw new Error('vide');
    return { texte: sansAdresses(r.reponse), source: SOURCES.guide };
  } catch {
    return { texte: commentaireDeRepli(oeuvre, musee.oeuvres), source: SOURCES.repli };
  }
}

// Le souvenir d'une main gagnée : un blackjack puise dans les légendaires, une victoire dans tout le musée.
export function souvenirDeTable(oeuvres, resultat, x) {
  if (!oeuvres.length || (resultat !== 'gagne' && resultat !== 'blackjack')) return null;
  return tirer(oeuvres, x, { garantie: resultat === 'blackjack' });
}
