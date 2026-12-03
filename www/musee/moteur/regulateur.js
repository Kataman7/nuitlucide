// Régulation de la fluidité, sans WebGL (tout se teste) :
// - niveau de machine : eco (téléphone), moyen (carte intégrée, le cas de référence), haut (carte dédiée) ;
// - densité de pixels de départ, avec la largeur de rendu plafonnée à 1 920 px en niveau moyen ;
// - résolution dynamique à hystérésis : baisse après 3 s sous le seuil, remontée après 10 s au-dessus ;
// - paliers de dernier recours, évalués sur des fenêtres de 5 s ; la cadence 30 vient en dernier ;
// - statistiques de la ligne de résumé (médiane, p5).

const GPU_DEDIE = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon\s*(rx|pro|vii|r9)|\barc\b|apple m\d (pro|max|ultra)/i;
// puces intégrées dont le nom ressemble à une carte dédiée : Intel Arc des Core Ultra, Radeon Vega et 680M des Ryzen
const GPU_FAIBLE = /swiftshader|llvmpipe|softpipe|microsoft basic|mali|adreno|powervr|intel.*(uhd|iris|hd graphics)|arc\(tm\) graphics|vega \d+ graphics|radeon\(tm\) graphics/i;
const NIVEAUX = new Set(['eco', 'moyen', 'haut']);

export const LARGEUR_MAX = 1920;

export function detecterNiveau({ gpu = '', memoire = 8, coeurs = 4, tactile = false, force = null } = {}) {
  if (NIVEAUX.has(force)) return { niveau: force, force: true, gpu, raison: `?qualite=${force}` };
  if (tactile) return { niveau: 'eco', force: false, gpu, raison: 'écran tactile' };
  const dedie = GPU_DEDIE.test(gpu) && !GPU_FAIBLE.test(gpu);
  if (dedie && memoire >= 8 && coeurs >= 4) return { niveau: 'haut', force: false, gpu, raison: 'GPU dédié' };
  return { niveau: 'moyen', force: false, gpu, raison: dedie ? `mémoire ${memoire} Go, ${coeurs} cœurs` : 'GPU intégré ou inconnu' };
}

// largeur maximale du rendu en pixels réels (0 : pas de plafond)
export function largeurPlafond(niveau, forcee = 0) {
  if (forcee > 0) return Math.max(320, forcee);
  if (niveau === 'moyen') return LARGEUR_MAX;
  if (niveau === 'haut') return 3840;
  return 0;
}

// pixels rendus au plus en niveau moyen : sur Iris Xe, le goulot est le remplissage (1,9 Mpx tiennent 60 i/s)
export const PIXELS_MAX = 1.9e6;

// densité de pixels de départ
export function dprDepart({ niveau, dprEcran = 1, largeurFenetre = 1280, hauteurFenetre = 0, largeurMax = 0, dprForce = 0 }) {
  if (dprForce > 0) return Math.min(dprEcran, Math.min(3, Math.max(0.5, dprForce)));
  const parLargeur = largeurMax ? largeurMax / Math.max(1, largeurFenetre) : Infinity;
  if (niveau === 'eco') return Math.min(dprEcran, 1.5);
  const parPixels = niveau === 'moyen' && hauteurFenetre > 0 ? Math.sqrt(PIXELS_MAX / (Math.max(1, largeurFenetre) * hauteurFenetre)) : Infinity;
  return Math.min(dprEcran, parLargeur, parPixels);
}

// le MSAA du canevas ne sert que si l'image n'est pas réduite : sinon le FXAA fait le travail, pour bien moins cher
export function msaaUtile({ tactile = false, largeurFenetre = 1280, dprEcran = 1 } = {}) {
  return !tactile && largeurFenetre * dprEcran <= LARGEUR_MAX;
}

// Résolution dynamique. Chaque changement réalloue les tampons de rendu (jusqu'à 380 ms sur Iris Xe) : d'où
// l'hystérésis large et au plus un changement toutes les 3 s à la baisse, 10 s à la hausse.
export function creerResolution({ dpr, plafond = dpr, min = Math.max(0.5, dpr * 0.6), bas = 55, haut = 58.5, eco = false } = {}) {
  const seuilBas = eco ? 28 : bas;
  const seuilHaut = eco ? 40 : haut;
  const st = { dpr, plafond, min: Math.min(min, plafond), changements: 0, basses: 0, hautes: 0, tChange: -1e9 };
  function changer(v, now) {
    st.dpr = Number(v.toFixed(3));
    st.changements++;
    st.tChange = now;
    st.basses = 0;
    st.hautes = 0;
    return st.dpr;
  }
  return {
    // une mesure par seconde ; rend la nouvelle densité ou null si rien ne change
    seconde(fps, now) {
      st.basses = fps < seuilBas ? st.basses + 1 : 0;
      st.hautes = fps >= seuilHaut ? st.hautes + 1 : 0;
      const depuis = now - st.tChange;
      if (st.basses >= 3 && depuis >= 3000 && st.dpr > st.min + 1e-3) {
        const pas = fps < seuilBas * 0.7 ? 0.8 : 0.88;
        return changer(Math.max(st.min, st.dpr * pas), now);
      }
      if (st.hautes >= 10 && depuis >= 10000 && st.dpr < st.plafond - 1e-3) return changer(Math.min(st.plafond, st.dpr * 1.1), now);
      return null;
    },
    plafonner(plafond) {
      st.plafond = plafond;
      st.min = Math.min(st.min, plafond);
      if (st.dpr > plafond) {
        st.dpr = plafond;
        return plafond;
      }
      return null;
    },
    get dpr() {
      return st.dpr;
    },
    get auMin() {
      return st.dpr <= st.min + 1e-3;
    },
    info: () => ({ ...st, tChange: undefined }),
  };
}

// Paliers de dernier recours, quand la résolution est déjà au plus bas : un à la fois, sur deux fenêtres de 5 s
// de suite dont la pire seconde (p5) est sous la cible, puis 8 s de stabilisation. Jamais de retour dans la visite.
export const PALIERS = [
  null,
  { nom: 'largeur de rendu ≤ 1 600 px', largeur: 1600 },
  { nom: 'largeur de rendu ≤ 1 280 px', largeur: 1280 },
  { nom: 'poussière coupée', drapeau: 'sansPoussiere' },
  { nom: 'cadence 30', cadence: true },
];

export function creerPaliers({ cible = 30, force = null } = {}) {
  const st = { courant: 0, bas: 0, secondes: [], stab: 0, journal: [] };
  const drapeaux = new Set();
  const appliquer = (k, t) => {
    st.courant = k;
    const P = PALIERS[k];
    if (P.drapeau) drapeaux.add(P.drapeau);
    st.journal.push({ t: Math.round(t / 1000), palier: k, nom: P.nom });
    return P;
  };
  if (force !== null) for (let k = 1; k <= Math.min(force, PALIERS.length - 1); k++) appliquer(k, 0);
  return {
    // une mesure par seconde ; rend le palier appliqué ou null
    seconde(fps, now, resolutionAuMin = true) {
      if (force !== null || st.courant >= PALIERS.length - 1 || now < st.stab) return null;
      st.secondes.push(fps);
      if (st.secondes.length < 5) return null;
      const p5 = Math.min(...st.secondes);
      st.secondes = [];
      st.bas = p5 < cible && resolutionAuMin ? st.bas + 1 : 0;
      if (st.bas < 2) return null;
      st.bas = 0;
      st.stab = now + 8000;
      return appliquer(st.courant + 1, now);
    },
    actif: (nom) => drapeaux.has(nom),
    get courant() {
      return st.courant;
    },
    get largeur() {
      let l = 0;
      for (let k = 1; k <= st.courant; k++) if (PALIERS[k].largeur) l = PALIERS[k].largeur;
      return l;
    },
    get cadence30() {
      return PALIERS.slice(1, st.courant + 1).some((p) => p.cadence);
    },
    journal: () => st.journal.slice(),
  };
}

// médiane et p5 des dernières secondes
export function statsImages(hist, n = 30) {
  const h = hist.slice(-n).sort((a, b) => a - b);
  if (!h.length) return { mediane: 0, p5: 0 };
  return { mediane: h[h.length >> 1], p5: h[Math.floor(0.05 * h.length)] };
}

// compteur des images lentes : écart entre deux images (ms)
export function creerCompteurLentes() {
  const st = { n: 0, plus34: 0, plus100: 0, pire: 0 };
  return {
    image(ecart, cadence30 = false) {
      st.n++;
      if (ecart > 34 + (cadence30 ? 16.7 : 0)) st.plus34++;
      if (ecart > 100) st.plus100++;
      if (ecart > st.pire) st.pire = ecart;
    },
    remettre() {
      st.n = 0;
      st.plus34 = 0;
      st.plus100 = 0;
      st.pire = 0;
    },
    info: () => ({ ...st, pire: Math.round(st.pire) }),
  };
}
