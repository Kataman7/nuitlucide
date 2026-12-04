// La table de poker en jeu : le visiteur s'assoit face aux trois automates, apporte des jetons de
// sa caisse (sa cave), et joue des mains de Texas Hold'em. Les automates réfléchissent, parlent,
// bluffent ; le conseil chiffré dit au visiteur ses chances. En se levant, il remporte son tapis.
import { posesBoard, posesCartes, potPoker } from './disposition.js';
import { creerDonne } from './donne.js';
import { pluriel } from './interface.js';
import { gagnerDans, miserDans, valeurPile } from './jeuTable.js';
import { montantRelance } from './regles/automates.js';
import { CAVE } from './regles/poker.js';
import { TRANCHES } from './salle3d.js';

const [C0, C1] = TRANCHES.poker.cartes;
const [J0, J1] = TRANCHES.poker.jetons;

// Le bouton du donneur, posé à côté des jetons de la place, un peu vers le centre de la table.
export function boutonDonneur(place, table) {
  const dx = table.x - place.jetons.x;
  const dz = table.z - place.jetons.z;
  const d = Math.hypot(dx, dz) || 1;
  return { x: place.jetons.x + (dx / d) * 0.12 + (dz / d) * 0.14, z: place.jetons.z + (dz / d) * 0.12 - (dx / d) * 0.14 };
}

// La ligne d'état : le pot, les tapis, qui parle.
export function lignePoker(vue) {
  const moi = vue.joueurs[0];
  const autres = vue.joueurs.slice(1).filter(Boolean).map((j) => `${j.pseudo.split(',')[0]} ${j.tapis}${j.etat === 'couche' ? ' (couché)' : ''}`);
  const tour = vue.tour === 0 ? 'À vous.' : vue.tour > 0 ? `${vue.joueurs[vue.tour].pseudo.split(',')[0]} réfléchit…` : '';
  return `Pot : ${vue.pot} · Votre tapis : ${moi?.tapis ?? 0}. ${autres.join(' · ')}. ${tour}`.trim();
}

export function creerJeuPoker({ salle, table, places, croupier = null, caisse, voix, sons, ui, creerPartie }) {
  let partie = null;
  let vue = null;
  let t = 0;
  let enMouvement = false;
  // les cartes partent du centre de la table
  const donne = creerDonne({ salle, debut: C0, fin: C1, depart: { x: table.x, z: table.z }, ecart: 0.12, quandPosee: () => sons?.carte() });

  function recalculer() {
    const entrees = [];
    vue.joueurs.forEach((j, i) => {
      if (!j?.cartes.length || j.etat === 'couche') return;
      posesCartes(places[i].cartes, places[i].angle, j.cartes.length).forEach((p, k) => entrees.push({ cle: `j${vue.main}-${i}-${k}`, carte: j.cartes[k], ...p }));
    });
    posesBoard(table, vue.board.length).forEach((p, k) => entrees.push({ cle: `b${vue.main}-${k}`, carte: vue.board[k], ...p }));
    donne.viser(entrees, t);
    const piles = vue.joueurs.flatMap((j, i) => (j?.mise > 0 ? [{ x: places[i].jetons.x, z: places[i].jetons.z, n: Math.min(j.mise, 10), valeur: valeurPile(j.mise) }] : []));
    // le bouton du donneur : un grand jeton blanc devant la place qui donne cette main
    if (places[vue.bouton]) piles.push({ ...boutonDonneur(places[vue.bouton], table), n: 1, valeur: 0, echelle: 1.7 });
    const enJeu = vue.pot - vue.joueurs.reduce((s, j) => s + (j?.mise ?? 0), 0);
    if (enJeu > 0) piles.push({ ...potPoker(table), n: Math.min(enJeu, 16), valeur: valeurPile(enJeu) });
    salle.poserJetons(piles, J0, J1);
    enMouvement = true;
    menu();
  }

  function choisir(id) {
    if (!partie || !vue) return;
    if (id === 'conseil') {
      const texte = partie.conseil();
      voix.dire('conseil', t, texte);
      ui.message(texte);
    } else if (id === 'recaver') {
      const n = Math.min(CAVE, caisse.jetons);
      if (n < 2 || !miserDans(caisse, n, 'poker')) {
        voix.dire('sans-jetons', t);
        return;
      }
      partie.recaver(n);
      partie.envoyer({ type: 'donner' });
    } else if (id === 'relancer') partie.envoyer({ type: 'relancer', montant: montantRelance(vue, 0) });
    else {
      ui.cacherResultat();
      partie.envoyer({ type: id });
    }
  }

  function menu() {
    if (!vue) return;
    const g = partie.actions();
    const moi = vue.joueurs[0];
    ui.jetons(caisse.jetons);
    ui.message(lignePoker(vue));
    if (g.includes('donner')) {
      ui.menu(partie.tapis > 0 ? [{ id: 'donner', libelle: 'Main suivante' }] : [{ id: 'recaver', libelle: `Reprendre ${pluriel(Math.min(CAVE, caisse.jetons), 'jeton')}`, actif: caisse.jetons >= 2 }], choisir);
      return;
    }
    const aSuivre = Math.min(vue.miseCourante - (moi?.mise ?? 0), moi?.tapis ?? 0);
    const libelles = {
      coucher: 'Se coucher',
      parole: 'Parole',
      suivre: `Suivre, ${pluriel(aSuivre, 'jeton')}`,
      relancer: `Relancer à ${montantRelance(vue, 0)}`,
      tapis: `Tapis, ${pluriel((moi?.tapis ?? 0) + (moi?.mise ?? 0), 'jeton')}`,
    };
    ui.menu(g.length ? [...g.map((a) => ({ id: a, libelle: libelles[a] })), { id: 'conseil', libelle: 'Mes chances' }] : [], choisir);
  }

  function traiter(ev) {
    if (ev.type === 'annonce') voix.dire(ev.voix, t);
    else if (ev.type === 'dit') voix.dire('poker', t, ev.texte);
    else if (ev.type === 'refus') ui.message(ev.raison);
    else if (ev.type === 'bilan') {
      voix.dire('poker', t, ev.texte);
      ui.resultat({ rarete: ev.gain > 0 ? 'Main gagnée' : 'Abattage', titre: ev.texte, gain: ev.gain > 0 ? `+${pluriel(ev.gain, 'jeton')} sur votre tapis.` : '' });
      if (ev.gain > 0) sons?.jeton();
    }
  }

  return {
    get vue() {
      return vue;
    },
    get partie() {
      return partie;
    },
    choisir,
    menu,
    asseoir() {
      const n = Math.min(CAVE, caisse.jetons);
      t = 0;
      if (n < 2 || !miserDans(caisse, n, 'poker')) {
        voix.dire('sans-jetons', t);
        ui.message('Il faut au moins 2 jetons pour s’asseoir : réveille des souvenirs avec ta lampe.');
        ui.menu([], choisir);
        return false;
      }
      partie = creerPartie(n);
      voix.dire('poker', t, `Bienvenue chez les automates. Vous apportez ${pluriel(n, 'jeton')}.`);
      croupier?.regarder(places[0].tabouret.x, places[0].tabouret.z);
      partie.envoyer({ type: 'donner' });
      return true;
    },
    lever() {
      if (partie) gagnerDans(caisse, partie.tapis, 'poker');
      partie = null;
      vue = null;
      donne.vider();
      salle.poserJetons([], J0, J1);
    },
    maj(dt, temps) {
      t = temps;
      let bouge = false;
      if (partie) {
        bouge = partie.maj(dt);
        const evs = partie.evenements();
        for (let k = 0; k < evs.length; k += 1) traiter(evs[k]);
        const v = partie.vue();
        if (v !== vue) {
          vue = v;
          recalculer();
        }
      }
      if (enMouvement) {
        enMouvement = donne.poser(t);
        bouge = true;
      }
      return bouge;
    },
  };
}
