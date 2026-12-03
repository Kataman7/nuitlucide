// Les sons du casino, synthétisés en Web Audio sur le contexte partagé du musée : le cliquetis des
// rouleaux, le cran de l'arrêt, trois notes de célesta au jackpot, le froissé d'une carte, le
// tintement d'un jeton. Courts, doux, jamais de sirène ; rien ne joue sans un geste du visiteur.

export function creerSons(contexte = null) {
  let actif = Boolean(contexte);
  const note = (freq, debut, duree, volume, type = 'triangle') => {
    const t = contexte.currentTime + debut;
    const osc = contexte.createOscillator();
    const env = contexte.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    osc.connect(env).connect(contexte.destination);
    osc.start(t);
    osc.stop(t + duree + 0.02);
  };
  const jouer = (f) => {
    if (!actif || !contexte) return false;
    try {
      f();
      return true;
    } catch {
      return false;
    }
  };
  return {
    get actif() {
      return actif;
    },
    basculer() {
      actif = Boolean(contexte) && !actif;
      return actif;
    },
    // Le contexte audio n'est créé qu'au premier geste du visiteur (s'asseoir) : on le branche alors.
    brancher(c) {
      contexte = c;
      actif = Boolean(c);
      return actif;
    },
    levier: () => jouer(() => note(110, 0, 0.18, 0.08, 'square')),
    // le défilement : une suite de petits clics qui ralentit
    rouleaux: () => jouer(() => {
      for (let i = 0; i < 10; i += 1) note(1800, i * 0.06 + i * i * 0.004, 0.02, 0.025, 'square');
    }),
    arret: (i) => jouer(() => note(660 + i * 110, 0, 0.08, 0.08)),
    jackpot: () => jouer(() => [1046.5, 1318.5, 1568].forEach((f, i) => note(f, i * 0.18, 1.2, 0.12))),
    carte: () => jouer(() => note(2400, 0, 0.03, 0.03, 'sawtooth')),
    jeton: () => jouer(() => {
      note(3100, 0, 0.06, 0.05);
      note(4200, 0.03, 0.05, 0.03);
    }),
  };
}
