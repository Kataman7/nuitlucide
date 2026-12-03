// La table de blackjack en jeu : le visiteur s'assoit, mise des jetons gagnés en visitant, et joue
// contre le croupier automate (ou avec d'autres visiteurs quand le serveur des tables répond).
// Les cartes glissent du sabot à leur place, le croupier tourne la tête vers qui joue, parle, et
// conseille sur demande (stratégie de base et risque chiffré de sauter).
import { HAUTEUR_TABLE, posesCartes } from './disposition.js';
import { TRANCHES } from './salle3d.js';
import { pluriel } from './interface.js';
import { NOMS_RARETE } from '../../machine.js';
import { phraseConseil } from './regles/conseil.js';
import { commentaireGuide, souvenirDeTable } from './souvenir.js';

export const MISES = [1, 2, 5, 10];
// la tranche des cartes et des jetons partagés qui revient au blackjack
const [C0, C1] = TRANCHES.blackjack.cartes;
const [J0, J1] = TRANCHES.blackjack.jetons;
export const DUREE_CARTE = 0.3;
export const ECART_CARTES = 0.18;
export const LIBELLES = { tirer: 'Tirer une carte', rester: 'Rester', doubler: 'Doubler', conseil: 'Conseil du croupier', rejouer: 'Rejouer', changer: 'Changer de mise' };

// Prend n jetons dans la caisse, d'un coup ou pas du tout ; le motif va dans l'historique de la caisse.
export function miserDans(caisse, n, motif = 'blackjack') {
  if (typeof caisse.miser === 'function') return caisse.miser(n, motif);
  if (caisse.jetons < n) return false;
  for (let i = 0; i < n; i += 1) caisse.depenser();
  return true;
}

// Rend n jetons à la caisse (gain de la table).
export function gagnerDans(caisse, n, motif = 'blackjack') {
  return typeof caisse.gagner === 'function' ? caisse.gagner(n, motif) : caisse.ajouter(n);
}

// Couleur d'une pile selon la mise : ivoire (1 à 4), rouge (5 à 9), laiton (10).
export const valeurPile = (mise) => (mise >= 10 ? 2 : mise >= 5 ? 1 : 0);

// Ce que dit la ligne d'état sous le titre.
export function ligneEtat(vue) {
  const p = vue.places[vue.moi];
  const c = `Croupier : ${vue.croupier.total || '—'}`;
  if (!p?.cartes.length) return vue.phase === 'mises' ? 'Faites vos jeux.' : c;
  const r = { gagne: 'Gagné', blackjack: 'Blackjack', egalite: 'Égalité', perd: 'Perdu', saute: 'Sauté' }[p.resultat];
  return `Vous : ${p.total} · ${c}${r ? ` · ${r}${p.retour ? `, +${pluriel(p.retour, 'jeton')}` : ''}` : ''}`;
}

export function creerJeuTable({ salle, places, croupier, poseCroupier, caisse, voix, sons, ui, creerSolo, creerReseau = null, quandPlace = () => {}, musee = { oeuvres: [] }, hasard = () => 0, demanderGuide = async () => ({}) }) {
  let source = null;
  let place = -1;
  let vue = null;
  let cibles = [];
  let liste = [];
  let piles = [];
  let t = 0;
  let enMouvement = false;

  const sabot = poseCroupier.sabot;
  let numero = 0;

  // Une main gagnée fait découvrir un souvenir du musée, rangé dans l'album et commenté par le guide.
  async function offrirSouvenir(resultat) {
    const o = souvenirDeTable(musee.oeuvres, resultat, hasard());
    if (!o) return null;
    numero += 1;
    const n = numero;
    caisse.collecter?.(o.id, o.rarete === 'légendaire');
    ui.resultat({
      rarete: `Souvenir gagné · ${NOMS_RARETE[o.rarete]}`,
      titre: o.titre,
      qui: o.qui,
      gain: resultat === 'blackjack' ? 'Un blackjack paie en légende : ce souvenir rejoint ton album.' : 'Une main gagnée révèle un souvenir : il rejoint ton album.',
      lien: `/musee/#oeuvre-${o.id}`,
    });
    const { texte, source } = await commentaireGuide({ oeuvre: o, musee, caisse, demanderGuide, jeu: 'table' });
    if (n === numero) ui.commentaire(texte, source);
    return o;
  }

  function recalculer() {
    const anciennes = new Map(cibles.map((c) => [c.cle, c]));
    const nouvelles = [];
    let retard = 0;
    const ajouter = (cle, carte, pose) => {
      const a = anciennes.get(cle);
      nouvelles.push({ cle, carte, ...pose, t0: a ? a.t0 : t + retard++ * ECART_CARTES, posee: Boolean(a?.posee) });
    };
    vue.places.forEach((p, i) => {
      if (!p?.cartes.length) return;
      posesCartes(places[i].cartes, places[i].angle, p.cartes.length).forEach((pose, k) => ajouter(`p${i}-${k}`, p.cartes[k], pose));
    });
    posesCartes(poseCroupier.cartes, 0, vue.croupier.cartes.length).forEach((pose, k) => ajouter(`c-${k}`, vue.croupier.cartes[k], pose));
    cibles = nouvelles;
    liste = cibles.map((c) => ({ carte: c.carte, x: c.x, y: c.y, z: c.z, rot: c.rot }));
    piles = vue.places.flatMap((p, i) => (p?.mise > 0 ? [{ x: places[i].jetons.x, z: places[i].jetons.z, n: Math.min(p.mise, 10), valeur: valeurPile(p.mise) }] : []));
    salle.poserJetons(piles, J0, J1);
    const actif = vue.tour >= 0 ? vue.tour : place;
    if (places[actif]) croupier.regarder(places[actif].tabouret.x, places[actif].tabouret.z);
    enMouvement = true;
    menu();
  }

  // Les cartes en route : du sabot à leur place, en DUREE_CARTE secondes, l'une après l'autre.
  function poserCartes() {
    let bouge = false;
    for (let k = 0; k < cibles.length; k += 1) {
      const c = cibles[k];
      const l = liste[k];
      const p = Math.min(1, Math.max(0, (t - c.t0) / DUREE_CARTE));
      if (p > 0 && !c.posee) {
        c.posee = true;
        croupier.distribuer();
        sons?.carte();
      }
      const e = 1 - (1 - p) * (1 - p);
      l.x = sabot.x + (c.x - sabot.x) * e;
      l.z = sabot.z + (c.z - sabot.z) * e;
      l.y = p < 1 ? HAUTEUR_TABLE + 0.03 + 0.05 * Math.sin(p * Math.PI) : c.y;
      if (p < 1) bouge = true;
    }
    salle.poserCartes(liste, C0, C1);
    return bouge;
  }

  function conseiller() {
    const p = vue?.places[place];
    if (!p?.cartes.length || vue.croupier.cartes[0] === undefined) return;
    const visibles = [...vue.croupier.cartes, ...vue.places.flatMap((q) => q?.cartes ?? [])];
    const { texte } = phraseConseil(p.cartes, vue.croupier.cartes[0], visibles);
    voix.dire('conseil', t, texte);
    ui.message(texte);
  }

  function choisir(id) {
    if (!source || !vue) return;
    if (id.startsWith('miser-')) {
      const n = Number(id.slice(6));
      if (caisse.jetons < n) {
        voix.dire('sans-jetons', t);
        return;
      }
      ui.cacherResultat();
      source.envoyer({ type: 'miser', montant: n });
    } else if (id === 'rejouer') choisir(`miser-${vue.places[place]?.derniereMise || MISES[0]}`);
    else if (id === 'changer') {
      ui.menu(MISES.map((n) => ({ id: `miser-${n}`, libelle: `Miser ${pluriel(n, 'jeton')}`, actif: caisse.jetons >= n })), choisir);
    } else if (id === 'conseil') conseiller();
    else if (id === 'doubler' && caisse.jetons < vue.places[place].mise) voix.dire('sans-jetons', t);
    else source.envoyer({ type: id });
  }

  function menu() {
    if (!vue || place < 0) return;
    const actions = source.actions();
    const p = vue.places[place];
    ui.jetons(caisse.jetons);
    ui.message(ligneEtat(vue));
    if (actions.includes('miser')) {
      ui.menu(MISES.map((n) => ({ id: `miser-${n}`, libelle: `Miser ${pluriel(n, 'jeton')}`, actif: caisse.jetons >= n })), choisir);
    } else if (actions.includes('tirer')) {
      const boutons = actions.map((a) => ({ id: a, libelle: LIBELLES[a], actif: a !== 'doubler' || caisse.jetons >= p.mise }));
      ui.menu([...boutons, { id: 'conseil', libelle: LIBELLES.conseil }], choisir);
    } else if (actions.includes('nouvelleManche') && source.solo) {
      const m = p?.derniereMise || MISES[0];
      ui.menu([{ id: 'rejouer', libelle: `Rejouer, ${pluriel(m, 'jeton')}`, actif: caisse.jetons >= m }, { id: 'changer', libelle: LIBELLES.changer }], choisir);
    } else ui.menu([], choisir);
  }

  function brancher(s) {
    source?.fermer();
    source = s;
    vue = s.vue();
    if (vue) recalculer();
  }

  function traiter(ev) {
    if (ev.type === 'annonce') voix.dire(ev.voix, t);
    else if (ev.type === 'debit') {
      miserDans(caisse, ev.n);
      sons?.jeton();
    } else if (ev.type === 'credit') {
      gagnerDans(caisse, ev.n);
      sons?.jeton();
      void offrirSouvenir(source.vue()?.places[place]?.resultat);
    } else if (ev.type === 'refus') ui.message(ev.raison);
    else if (ev.type === 'place') {
      place = ev.place;
      quandPlace(place);
    } else if (ev.type === 'hors-ligne' || ev.type === 'deconnecte') {
      brancher(creerSolo(place));
      voix.dire('accueil', t);
      if (ev.type === 'deconnecte') ui.message('La table s’est fermée : vous jouez seul contre le croupier.');
    }
  }

  return {
    get place() {
      return place;
    },
    get vue() {
      return vue;
    },
    get source() {
      return source;
    },
    asseoir(i) {
      place = i;
      t = 0;
      brancher(creerReseau ? creerReseau(i) : creerSolo(i));
      if (source.solo) voix.dire('accueil', t);
      else ui.message('Le croupier cherche d’autres joueurs…');
      menu();
    },
    lever() {
      source?.fermer();
      source = null;
      vue = null;
      place = -1;
      cibles = [];
      liste = [];
      salle.poserCartes(liste, C0, C1);
      salle.poserJetons([], J0, J1);
      voix.dire('au-revoir', t);
    },
    choisir,
    menu,
    maj(dt, temps) {
      t = temps;
      let bouge = false;
      if (source) {
        bouge = source.maj(dt) || bouge;
        const evs = source.evenements();
        for (let k = 0; k < evs.length; k += 1) traiter(evs[k]);
        const v = source.vue();
        if (v && v !== vue) {
          vue = v;
          recalculer();
        }
      }
      if (enMouvement) {
        enMouvement = poserCartes();
        bouge = true;
      }
      return bouge;
    },
  };
}
