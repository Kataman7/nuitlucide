// Les réglages du visiteur : un petit magasin sans dépendance, gardé dans le stockage du navigateur.
// Le moteur applique le regard, le son, la vue et le mouvement ; l'interface applique la lecture (taille du texte,
// contraste) ; le casino et le monde lisent la voix. Une valeur hors bornes est ramenée dans les bornes, une valeur
// inconnue est ignorée : un stockage abîmé ne casse jamais la visite.

export const CLE = 'nl-reglages';

const nombre = (min, max, defaut) => ({ type: 'nombre', min, max, defaut });
const choix = (valeurs, defaut) => ({ type: 'choix', valeurs, defaut });
const bascule = (defaut = false) => ({ type: 'bascule', defaut });

export const SCHEMA = {
  // sensibilité du regard, multiplicateur de la sensibilité de base
  'regard.souris': nombre(0.3, 3, 1),
  'regard.tactile': nombre(0.3, 3, 1),
  'regard.manette': nombre(0.3, 3, 1),
  'regard.inverser': bascule(),
  voix: choix(['toutes', 'essentielles', 'aucune'], 'toutes'),
  volume: nombre(0, 1, 1),
  texte: choix(['normal', 'grand', 'tres-grand'], 'normal'),
  contraste: bascule(),
  mouvementReduit: bascule(),
  vue: choix(['1re', '3e'], '1re'),
};

// une valeur ramenée dans son domaine, ou undefined si elle n'a pas de sens
export function normaliser(cle, v) {
  const s = SCHEMA[cle];
  if (!s) return undefined;
  if (s.type === 'nombre') {
    const n = typeof v === 'string' ? Number.parseFloat(v.replace(',', '.')) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) return undefined;
    return Math.round(Math.min(s.max, Math.max(s.min, n)) * 100) / 100;
  }
  if (s.type === 'bascule') {
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1) return true;
    if (v === 'false' || v === 0) return false;
    return undefined;
  }
  return s.valeurs.includes(v) ? v : undefined;
}

export function defauts({ calme = false } = {}) {
  const d = {};
  for (const [cle, s] of Object.entries(SCHEMA)) d[cle] = s.defaut;
  d.mouvementReduit = Boolean(calme);
  return d;
}

function lire(stockage) {
  try {
    const brut = JSON.parse(stockage?.getItem(CLE) ?? 'null');
    return brut && typeof brut === 'object' && !Array.isArray(brut) ? brut : {};
  } catch {
    return {};
  }
}

export function creerReglages({ stockage = globalThis.localStorage, fenetre = globalThis.window } = {}) {
  const calme = Boolean(fenetre?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const base = defauts({ calme });
  const enregistre = lire(stockage);
  const valeurs = { ...base };
  for (const cle of Object.keys(SCHEMA)) {
    const v = normaliser(cle, enregistre[cle]);
    if (v !== undefined) valeurs[cle] = v;
  }
  let fige = Object.freeze({ ...valeurs });
  const abonnes = new Set();

  const ecrire = () => {
    // on ne garde que ce qui diffère des défauts : un défaut qui change plus tard s'applique à tous
    const garde = {};
    for (const cle of Object.keys(SCHEMA)) if (valeurs[cle] !== base[cle]) garde[cle] = valeurs[cle];
    try {
      if (Object.keys(garde).length) stockage?.setItem(CLE, JSON.stringify(garde));
      else stockage?.removeItem?.(CLE);
    } catch {
      // stockage plein ou bloqué : le réglage vaut pour cette visite
    }
  };
  const prevenir = (cle) => {
    for (const fn of abonnes) {
      try {
        fn(fige, cle);
      } catch {
        // un abonné en panne n'empêche pas les autres
      }
    }
  };

  return {
    get valeurs() {
      return fige;
    },
    lire: (cle) => fige[cle],
    // rend vrai si la valeur a changé
    definir(cle, v) {
      const n = normaliser(cle, v);
      if (n === undefined || valeurs[cle] === n) return false;
      valeurs[cle] = n;
      fige = Object.freeze({ ...valeurs });
      ecrire();
      prevenir(cle);
      return true;
    },
    retablir() {
      Object.assign(valeurs, base);
      fige = Object.freeze({ ...valeurs });
      ecrire();
      prevenir(null);
    },
    surChangement(fn) {
      if (typeof fn !== 'function') return () => false;
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
  };
}
