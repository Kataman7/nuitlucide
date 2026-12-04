// Doublures des tests du casino : un contexte 2D qui n'affiche rien, un faux contexte audio,
// un faux WebSocket et un faux ctx de module du moteur.
export function faux2D() {
  const appels = [];
  const g = new Proxy(
    { appels, font: '10px x', measureText: (t) => ({ width: String(t).length * (Number.parseInt(g.font.split(' ')[1], 10) || 10) * 0.55 }) },
    {
      get(cible, nom) {
        if (nom in cible) return cible[nom];
        if (nom === 'createLinearGradient' || nom === 'createRadialGradient') return () => ({ addColorStop() {} });
        return (...args) => appels.push([nom, ...args]);
      },
      set(cible, nom, v) {
        cible[nom] = v;
        return true;
      },
    },
  );
  return g;
}

export const fauxCanvas = (l, h) => ({ width: l, height: h, contexte: faux2D(), getContext() { return this.contexte; } });

export function fauxAudio() {
  const noeud = () => ({ connect: (x) => x ?? noeud(), start() {}, stop() {}, frequency: { value: 0 }, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '' });
  return {
    currentTime: 0,
    destination: {},
    createOscillator: noeud,
    createGain: noeud,
    createBufferSource: () => ({ ...noeud(), buffer: null, connect() {} }),
    decodeAudioData: async () => ({ tampon: true }),
  };
}

export function fauxWS() {
  const instances = [];
  class WS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.envoyes = [];
      instances.push(this);
    }
    send(m) {
      this.envoyes.push(JSON.parse(m));
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
    recevoir(o) {
      this.readyState = 1;
      this.onmessage?.({ data: JSON.stringify(o) });
    }
  }
  WS.instances = instances;
  return WS;
}

// Musée minimal : deux salles thématiques, trois œuvres (une de chaque rareté).
export const MUSEE = {
  salles: [
    { id: 'hall', nom: 'Hall', type: 'accueil' },
    { id: 'sante', nom: 'Santé', type: 'theme' },
    { id: 'espace', nom: 'Espace', type: 'theme' },
  ],
  oeuvres: [
    { id: 'a', titre: 'Œuvre A', annee: 2031, salle: 'sante', rarete: 'commune', qui: 'Une équipe', texte: 'Première phrase. Suite.', resume: 'r' },
    { id: 'b', titre: 'Œuvre B', annee: 2038, salle: 'espace', rarete: 'rare', qui: 'Un collectif', texte: 'Phrase B.', resume: 'r' },
    { id: 'c', titre: 'Œuvre C', annee: 2044, salle: 'espace', rarete: 'légendaire', qui: 'Tout le monde', texte: 'Phrase C.', resume: 'r' },
  ],
};

export function fauxCtx(THREE, doc) {
  const interactions = [];
  const assises = [];
  const ui = doc.createElement('div');
  doc.body.append(ui);
  return {
    scene: new THREE.Scene(),
    ui,
    creerCanvas: fauxCanvas,
    interactions: {
      ajouter(o) {
        interactions.push(o);
        return () => interactions.splice(interactions.indexOf(o), 1);
      },
    },
    assise: {
      // comme www/musee/moteur/modules.js : s'asseoir en étant assis relève d'abord, et appelle surQuitter
      courante: null,
      prendre(o) {
        if (this.courante) this.rendre();
        // comme le vrai : une copie des actions (7 au plus)
        this.courante = { ...o, actions: Array.isArray(o.actions) ? o.actions.slice(0, 7) : [] };
        assises.push(o);
      },
      get actions() {
        return this.courante?.actions ?? [];
      },
      action(id) {
        return this.courante?.surAction ? this.courante.surAction(id) !== false : false;
      },
      rendre() {
        const c = this.courante;
        this.courante = null;
        c?.surQuitter?.();
      },
      liberer() {
        assises.push('libere');
        this.rendre();
      },
    },
    signalerMouvement() {
      this.mouvements = (this.mouvements ?? 0) + 1;
    },
    interactionsFaites: interactions,
    assises,
  };
}

// Une caisse en mémoire, avec miser et écouter comme celle de jetons.js à venir.
export function caisseMemoire(jetons = 10) {
  const e = { jetons, album: [], reveilles: [], sansLegendaire: 0 };
  return {
    get jetons() { return e.jetons; },
    get album() { return [...e.album]; },
    get reveilles() { return [...e.reveilles]; },
    get sansLegendaire() { return e.sansLegendaire; },
    ajouter(n = 1) { e.jetons += n; return e.jetons; },
    depenser() { if (e.jetons < 1) return false; e.jetons -= 1; return true; },
    collecter(id, legendaire) { e.sansLegendaire = legendaire ? 0 : e.sansLegendaire + 1; const n = !e.album.includes(id); if (n) e.album.push(id); return n; },
  };
}
