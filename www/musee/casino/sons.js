// Les sons du casino : le claquement du levier, le cliquetis des rouleaux, le cran de chaque arrêt,
// trois notes de célesta au jackpot, le froissé d'une carte, le tintement d'un jeton. Courts, doux,
// jamais de sirène. Précalculés en WAV (www/musee/casino/sons/) et joués par le lecteur partagé du
// musée (ctx.sons) : aucun AudioContext à créer (près de 300 ms sur un portable), et le bouton
// « son » du musée les coupe comme le reste.

export const DOSSIER_SONS = '/musee/casino/sons/';
export const SONS = ['levier', 'rouleaux', 'arret-1', 'arret-2', 'arret-3', 'jackpot', 'carte', 'jeton'];

// lecteur : { actif, jouer(url, { volume }) } (le son partagé du musée), ou rien (silence).
export function creerSons(lecteur = null, dossier = DOSSIER_SONS) {
  let actif = true;
  const jouer = (nom, volume = 0.8) => {
    if (!actif || !lecteur?.jouer || lecteur.actif === false) return false;
    return Boolean(lecteur.jouer(`${dossier}${nom}.wav`, { volume }));
  };
  return {
    get actif() {
      return actif && Boolean(lecteur?.jouer) && lecteur.actif !== false;
    },
    basculer() {
      actif = !actif;
      return this.actif;
    },
    levier: () => jouer('levier'),
    rouleaux: () => jouer('rouleaux', 0.6),
    arret: (i) => jouer(`arret-${Math.min(2, Math.max(0, i)) + 1}`),
    jackpot: () => jouer('jackpot'),
    carte: () => jouer('carte', 0.6),
    jeton: () => jouer('jeton', 0.7),
  };
}
