// Lissage des autres visiteurs : chacun est affiché un peu dans le passé (100 ms), par
// interpolation entre les deux positions reçues qui encadrent cet instant. Sans nouvelle,
// on prolonge le dernier mouvement 250 ms au plus, puis la silhouette s'arrête.

export const RETARD = 100;
export const EXTRAPOLATION_MAX = 250;
const GARDE = 20; // échantillons gardés par visiteur

// angle le plus court de a vers b
const ecartAngle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// Écrit dans sortie (réutilisée à chaque image : aucune allocation dans la boucle de rendu).
export function melanger(a, b, k, sortie = new Array(6)) {
  sortie[0] = a[0] + (b[0] - a[0]) * k;
  sortie[1] = a[1] + (b[1] - a[1]) * k;
  sortie[2] = a[2] + (b[2] - a[2]) * k;
  sortie[3] = a[3] + ecartAngle(a[3], b[3]) * k;
  sortie[4] = a[4] + (b[4] - a[4]) * k;
  sortie[5] = k < 0.5 ? a[5] : b[5];
  return sortie;
}

const copier = (v, sortie) => {
  for (let k = 0; k < 6; k++) sortie[k] = v[k];
  return sortie;
};

export function creerTampon({ retard = RETARD, extrapolation = EXTRAPOLATION_MAX } = {}) {
  const points = []; // { t, v } dans l'ordre d'arrivée
  return {
    ajouter(t, v) {
      if (points.length && t <= points.at(-1).t) return;
      points.push({ t, v });
      if (points.length > GARDE) points.shift();
    },
    get vide() {
      return points.length === 0;
    },
    get dernier() {
      return points.at(-1)?.v ?? null;
    },
    /** Position à afficher à l'instant maintenant (même horloge que ajouter), écrite dans sortie. */
    echantillon(maintenant, sortie = new Array(6)) {
      if (!points.length) return null;
      const t = maintenant - retard;
      if (points.length === 1 || t <= points[0].t) return copier(points[0].v, sortie);
      for (let k = points.length - 1; k > 0; k--) {
        const a = points[k - 1];
        const b = points[k];
        if (t >= a.t && t <= b.t) return melanger(a.v, b.v, (t - a.t) / (b.t - a.t), sortie);
      }
      // au-delà du dernier point : on prolonge un peu le mouvement des deux derniers
      const a = points.at(-2);
      const b = points.at(-1);
      return melanger(a.v, b.v, 1 + Math.min(t - b.t, extrapolation) / (b.t - a.t), sortie);
    },
  };
}
