// Les machines à sous du casino, en jeu : le visiteur assis tire le levier, mise un jeton, les trois
// rouleaux tournent sur la machine 3D et s'arrêtent sur une vraie œuvre du musée. Le tirage, les
// raretés, la garantie et l'album sont ceux de la machine à souvenirs (www/machine.js) : même
// caisse, même album. Le guide (une IA qui consulte le musée) commente l'œuvre tirée.
import { commentaireDeRepli, GAINS, GARANTIE, NOMS_RARETE, questionGuide, reglerTirage, sansAdresses, tirer } from '../../machine.js';
import { angleA, angleCible, dureeRouleau, faceDe, valeursPour } from './rouleaux.js';
import { pluriel } from './interface.js';

export const DUREE_LEVIER = 0.5;
export const DUREE_JACKPOT = 4;
// Éclat des bandeaux : au repos, machine occupée, jackpot.
export const ECLAT = { repos: 0.35, assis: 0.7, jackpot: 1 };

// Courbe du levier : il descend vite puis remonte (0 → 1 → 0 sur DUREE_LEVIER).
export function courseLevier(t) {
  if (t <= 0 || t >= DUREE_LEVIER) return 0;
  const p = t / DUREE_LEVIER;
  return p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
}

// Éclat des lumières : un battement doux au jackpot (moins d'un par seconde), fixe sans mouvement.
export function eclatJackpot(t, calme = false) {
  if (calme) return ECLAT.jackpot;
  return 0.7 + 0.3 * Math.cos(t * 2 * Math.PI * 0.8);
}

export function creerJeuMachines({ salle, nombre, bandes, caisse, musee, hasard, reduit = false, sons, voix, ui, demanderGuide }) {
  const angles = Array.from({ length: nombre }, () => [0, 0, 0]);
  const etats = Array.from({ length: nombre }, () => ({ phase: 'repos', t: 0, depart: [0, 0, 0], cible: [0, 0, 0], arretes: 0, oeuvre: null, regle: null, jackpot: -1 }));
  let assise = -1;
  let numero = 0;

  const menu = () => {
    const e = etats[assise];
    const occupe = e && e.phase !== 'repos';
    ui.menu([{ id: 'tirer', libelle: caisse.jetons > 0 ? 'Tirer le levier, 1 jeton' : 'Il te manque un jeton', actif: !occupe && caisse.jetons > 0 }], (id) => {
      if (id === 'tirer') lancer();
    });
    ui.jetons(caisse.jetons);
  };

  async function commenter(oeuvre, n) {
    const reveillees = caisse.reveilles.map((id) => musee.oeuvres.find((o) => o.id === id)).filter(Boolean);
    let texte;
    let source;
    try {
      const r = await demanderGuide(questionGuide(oeuvre, reveillees));
      if (!r?.reponse) throw new Error('vide');
      texte = sansAdresses(r.reponse);
      source = 'Commentaire du guide, une IA qui consulte le musée à chaque tirage.';
    } catch {
      texte = commentaireDeRepli(oeuvre, musee.oeuvres);
      source = 'Le guide dort : commentaire écrit à l’avance par l’équipe du musée.';
    }
    if (n === numero) ui.commentaire(texte, source);
    return texte;
  }

  function lancer() {
    const e = etats[assise];
    if (!e || e.phase !== 'repos' || !musee.oeuvres.length) return false;
    if (!caisse.depenser()) {
      ui.message('Il te manque un jeton. Réveille un souvenir avec ta lampe : un jeton par souvenir.');
      voix?.dire('sans-jetons', e.t);
      menu();
      return false;
    }
    numero += 1;
    const oeuvre = tirer(musee.oeuvres, hasard(), { garantie: caisse.sansLegendaire >= GARANTIE - 1 });
    const valeurs = valeursPour(oeuvre);
    Object.assign(e, {
      phase: 'levier',
      t: 0,
      oeuvre,
      regle: reglerTirage(oeuvre, caisse.album),
      depart: [...angles[assise]],
      cible: valeurs.map((v, r) => angleCible(angles[assise][r], faceDe(bandes[r], v, hasard()))),
      arretes: 0,
    });
    ui.message('Rien ne va plus.');
    ui.cacherResultat();
    sons?.levier();
    menu();
    return true;
  }

  function regler(i) {
    const e = etats[i];
    const { oeuvre, regle } = e;
    caisse.collecter(oeuvre.id, regle.legendaire);
    if (regle.gagne) caisse.ajouter(regle.gagne);
    e.phase = 'repos';
    if (regle.legendaire) {
      e.jackpot = 0;
      sons?.jackpot();
      voix?.dire('jackpot', 0);
    }
    const gains = [regle.nouveau ? 'Nouveau dans ton album.' : 'Déjà dans ton album : la machine te rend un jeton.'];
    if (GAINS[oeuvre.rarete]) gains.push(`+${pluriel(GAINS[oeuvre.rarete], 'jeton')} pour la rareté.`);
    ui.message(`${regle.legendaire ? 'Jackpot ! ' : ''}${NOMS_RARETE[oeuvre.rarete]} : ${oeuvre.titre}.`);
    ui.resultat({
      rarete: regle.legendaire ? 'Jackpot, légendaire' : NOMS_RARETE[oeuvre.rarete],
      titre: oeuvre.titre,
      qui: oeuvre.qui,
      gain: gains.join(' '),
      lien: `/musee/#oeuvre-${oeuvre.id}`,
    });
    if (assise === i) menu();
    return commenter(oeuvre, numero);
  }

  return {
    get assise() {
      return assise;
    },
    asseoir(i) {
      assise = i;
      ui.message('Faites vos jeux.');
      menu();
    },
    lever() {
      assise = -1;
    },
    lancer,
    menu,
    etat: (i) => etats[i],
    angles: (i) => angles[i],
    // À chaque image ; rend vrai si quelque chose bouge (le moteur dessine alors à pleine cadence).
    maj(dt) {
      let bouge = false;
      for (let i = 0; i < nombre; i += 1) {
        const e = etats[i];
        e.t += dt;
        if (e.jackpot >= 0) {
          e.jackpot += dt;
          salle.eclairer(i, eclatJackpot(e.jackpot, reduit));
          if (e.jackpot > DUREE_JACKPOT) {
            e.jackpot = -1;
            salle.eclairer(i, i === assise ? ECLAT.assis : ECLAT.repos);
          }
          bouge = true;
        }
        if (e.phase === 'levier') {
          salle.poserLevier(i, -1.1 * courseLevier(e.t));
          bouge = true;
          if (e.t >= DUREE_LEVIER * 0.4) {
            e.phase = 'tourne';
            e.t = 0;
            sons?.rouleaux();
          }
        } else if (e.phase === 'tourne') {
          salle.poserLevier(i, -1.1 * courseLevier(e.t + DUREE_LEVIER * 0.4));
          const ms = e.t * 1000;
          for (let r = 0; r < 3; r += 1) {
            angles[i][r] = angleA(ms, e.depart[r], e.cible[r], dureeRouleau(r), reduit);
            salle.poserRouleau(i, r, angles[i][r]);
            if (r === e.arretes && (reduit || ms >= dureeRouleau(r))) {
              e.arretes += 1;
              sons?.arret(r);
            }
          }
          bouge = true;
          if (e.arretes === 3) void regler(i);
        }
      }
      return bouge;
    },
    // Lumière de la machine où l'on s'assoit ou que l'on quitte.
    eclairer(i, assisIci) {
      if (etats[i].jackpot < 0) salle.eclairer(i, assisIci ? ECLAT.assis : ECLAT.repos);
    },
  };
}
