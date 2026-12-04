// Le didacticiel : quatre consignes courtes, la première fois seulement, 20 s au plus. Chacune passe dès que le geste
// est fait, ou d'elle-même au bout de quelques secondes ; H (ou « Passer ») les passe toutes. Les textes suivent ce que
// le visiteur a en main : le clavier, le téléphone-manette ou l'écran tactile.

import { tr } from './textes.js';

export const CLE = 'nl-didacticiel';
// vitesse au-delà de laquelle on court (m/s ; la marche est à 2,6, la course à 5,2)
export const VITESSE_COURSE = 4.2;
// le regard qui tourne d'un tiers de radian compte comme « regarder autour de soi »
const REGARD = 0.35;

// [touche, consigne] selon le mode ; une touche nulle n'est pas affichée
// les touches de l'interface se traduisent ; celles du téléphone et de la page (Lampe, Courir) gardent leur nom
export const TRADUITES = new Set(['Maj', 'Plan']);

export const ETAPES = [
  {
    id: 'lampe',
    duree: 5,
    textes: {
      clavier: ['F', 'Allume ou éteins ta lampe'],
      manette: ['Lampe', 'Allume ou éteins ta lampe'],
      tactile: [null, 'Glisse à droite de l’écran pour regarder'],
    },
  },
  {
    id: 'oeuvre',
    duree: 6,
    textes: {
      clavier: [null, 'Éclaire une œuvre : elle se réveille'],
      manette: [null, 'Éclaire une œuvre : elle se réveille'],
      tactile: [null, 'Vise une œuvre avec ta lampe : elle se réveille'],
    },
  },
  {
    id: 'courir',
    duree: 5,
    textes: {
      clavier: ['Maj', 'Tiens Maj pour courir'],
      manette: ['Courir', 'Tiens Courir, ou pousse le stick au bord'],
      tactile: ['Courir', 'Tiens Courir, ou pousse le pouce au bord'],
    },
  },
  {
    id: 'plan',
    duree: 4,
    textes: {
      clavier: ['M', 'Le plan du musée'],
      manette: ['Plan', 'Le plan du musée, en haut à droite'],
      tactile: ['Plan', 'Le plan du musée, en haut à droite'],
    },
  },
];

export const dejaVu = (stockage) => {
  try {
    return stockage?.getItem(CLE) === '1';
  } catch {
    return false;
  }
};

export function creerDidacticiel({
  doc = globalThis.document,
  conteneur,
  stockage = globalThis.localStorage,
  mode = 'clavier',
  lampe = () => null,
  carteOuverte = () => false,
  enPause = () => false,
  etapes = ETAPES,
  lang = 'fr',
} = {}) {
  if (!conteneur || dejaVu(stockage)) return null;
  const el = doc.createElement('div');
  el.className = 'nl-didacticiel';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  if (lang === 'en') el.lang = 'en';
  el.innerHTML = `<span class="nl-touche"></span><span class="nl-consigne"></span><span class="nl-etape"></span><button type="button" class="nl-passer">${tr(lang, 'Passer')}</button>`;
  conteneur.append(el);
  const touche = el.querySelector('.nl-touche');
  const consigne = el.querySelector('.nl-consigne');
  const numero = el.querySelector('.nl-etape');
  const passerBouton = el.querySelector('.nl-passer');

  let rang = -1;
  let temps = 0;
  let fini = false;
  let modeCourant = mode;
  let reveil = false;
  // ce qu'on compare d'une image à l'autre : des nombres, rien d'alloué
  let lampeAvant = null;
  let capDepart = null;
  let px = null;
  let pz = 0;

  const afficher = () => {
    const e = etapes[rang];
    if (!e) return;
    const [t, texte] = e.textes[modeCourant] ?? e.textes.clavier;
    touche.textContent = t ? (TRADUITES.has(t) ? tr(lang, t) : t) : '';
    touche.hidden = !t;
    consigne.textContent = tr(lang, texte);
    numero.textContent = `${rang + 1}/${etapes.length}`;
    passerBouton.textContent = tr(lang, modeCourant === 'clavier' ? 'Passer (H)' : 'Passer');
  };
  const terminer = () => {
    if (fini) return false;
    fini = true;
    el.hidden = true;
    el.remove();
    try {
      stockage?.setItem(CLE, '1');
    } catch {
      // stockage bloqué : le didacticiel reviendra à la prochaine visite
    }
    return true;
  };
  const suivante = () => {
    rang++;
    temps = 0;
    reveil = false;
    lampeAvant = lampe();
    capDepart = null;
    if (rang >= etapes.length) return terminer();
    afficher();
    return true;
  };
  const surReveil = () => {
    reveil = true;
  };
  doc.addEventListener('souvenir-reveille', surReveil);
  passerBouton.addEventListener('click', () => terminer());

  const fait = (e, dt, x, z, cap) => {
    if (e.id === 'lampe') {
      if (modeCourant === 'tactile') {
        capDepart ??= cap;
        return Math.abs(cap - capDepart) > REGARD;
      }
      const l = lampe();
      return lampeAvant !== null && l !== null && l !== lampeAvant;
    }
    if (e.id === 'oeuvre') return reveil;
    if (e.id === 'courir') {
      const v = px === null || dt <= 0 ? 0 : Math.hypot(x - px, z - pz) / dt;
      return v > VITESSE_COURSE;
    }
    return carteOuverte();
  };

  return {
    element: el,
    demarrer() {
      if (fini || rang >= 0) return false;
      el.hidden = false;
      return suivante();
    },
    // à chaque image, pendant les 20 s : rend vrai à chaque consigne qui passe
    maj(dt, x = 0, z = 0, cap = 0) {
      if (fini || rang < 0) return false;
      const e = etapes[rang];
      let passe = false;
      if (!enPause()) {
        temps += dt;
        passe = fait(e, dt, x, z, cap) || temps >= e.duree;
      }
      px = x;
      pz = z;
      return passe ? (suivante(), true) : false;
    },
    // le visiteur prend un autre appareil en main : les consignes suivent
    changerMode(m) {
      if (m === modeCourant || !etapes[0].textes[m]) return false;
      modeCourant = m;
      afficher();
      return true;
    },
    passer: terminer,
    get mode() {
      return modeCourant;
    },
    get etape() {
      return etapes[rang]?.id ?? null;
    },
    get actif() {
      return rang >= 0 && !fini;
    },
    get fini() {
      return fini;
    },
    demonter() {
      doc.removeEventListener('souvenir-reveille', surReveil);
      el.remove();
    },
  };
}
