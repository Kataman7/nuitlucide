// La donne : les cartes d'une table glissent une à une d'un point de départ (le sabot, le centre
// de la table) jusqu'à leur place, avec un petit saut. Une carte déjà posée ne rebouge pas ; une
// carte qui change (la carte cachée retournée) change sur place. Aucune allocation par image.
import { HAUTEUR_TABLE } from './disposition.js';

export const DUREE_CARTE = 0.3;
export const ECART_CARTES = 0.15;

// Position d'une carte en route : p = 0 au départ, 1 à sa place (sortie dans `l`).
export function enRoute(l, depart, c, p) {
  const e = 1 - (1 - p) * (1 - p);
  l.x = depart.x + (c.x - depart.x) * e;
  l.z = depart.z + (c.z - depart.z) * e;
  l.y = p < 1 ? HAUTEUR_TABLE + 0.03 + 0.05 * Math.sin(p * Math.PI) : c.y;
  return l;
}

export function creerDonne({ salle, debut, fin, depart, duree = DUREE_CARTE, ecart = ECART_CARTES, quandPosee = () => {} }) {
  let cibles = [];
  let liste = [];
  return {
    get nombre() {
      return cibles.length;
    },
    // entrees : [{ cle, carte, x, y, z, rot }] ; une clé inconnue part du départ, après les précédentes.
    viser(entrees, t) {
      const anciennes = new Map(cibles.map((c) => [c.cle, c]));
      let retard = 0;
      cibles = entrees.map((en) => {
        const a = anciennes.get(en.cle);
        return { ...en, t0: a ? a.t0 : t + retard++ * ecart, posee: Boolean(a?.posee) };
      });
      liste = cibles.map((c) => ({ carte: c.carte, x: c.x, y: c.y, z: c.z, rot: c.rot }));
    },
    // À chaque image : rend vrai tant qu'une carte est en route.
    poser(t) {
      let bouge = false;
      for (let k = 0; k < cibles.length; k += 1) {
        const c = cibles[k];
        const p = Math.min(1, Math.max(0, (t - c.t0) / duree));
        if (p > 0 && !c.posee) {
          c.posee = true;
          quandPosee(c);
        }
        enRoute(liste[k], depart, c, p);
        if (p < 1) bouge = true;
      }
      salle.poserCartes(liste, debut, fin);
      return bouge;
    },
    vider() {
      cibles = [];
      liste = [];
      salle.poserCartes(liste, debut, fin);
    },
  };
}
