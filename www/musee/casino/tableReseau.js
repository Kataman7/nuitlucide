// La table de blackjack à plusieurs : le serveur des tables (edge, un Durable Object par table)
// mélange le sabot par crypto, tient les tours et la carte cachée ; le navigateur n'affiche que ce
// qu'il reçoit. Même interface que la table solo : vue(), envoyer(action), maj(dt), evenements().
// Contrat : `{ t:'bienvenue', n }`, `{ t:'etat', phase, tour, croupier, croupierCache, places }`,
// `{ t:'resultat', gains }` reçus ; `{ t:'miser', m }`, `{ t:'tirer'|'rester'|'doubler' }` envoyés.

import { valeur } from './regles/blackjack.js';

const PHASES = { mises: 'mises', jeu: 'jeu', fin: 'reglement' };
const AUCUN = Object.freeze([]);

export function urlTable(table, lieu = globalThis.location) {
  const proto = lieu?.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${lieu?.host ?? 'localhost'}/casino/ws?table=${table}`;
}

// Traduit l'état du serveur dans la vue de la table 3D (même forme que vuePour des règles solo).
export function traduire(m, moi) {
  const places = [null, null, null, null];
  for (const p of m.places ?? []) {
    if (p.n >= 1 && p.n <= 4) places[p.n - 1] = { pseudo: p.nom, mise: p.mise ?? 0, cartes: p.cartes ?? [], total: p.total ?? 0, etat: p.statut, doublee: Boolean(p.doublee), resultat: null, retour: 0 };
  }
  const visibles = m.croupier ?? [];
  return {
    phase: PHASES[m.phase] ?? 'mises',
    manche: m.manche ?? 0,
    tour: Number.isInteger(m.tour) ? m.tour - 1 : -1,
    moi,
    reste: m.reste ?? null,
    croupier: { cartes: m.croupierCache ? [...visibles, null] : [...visibles], total: visibles.length ? valeur(visibles).total : 0 },
    places,
  };
}

export function actionsReseau(vue) {
  const p = vue.places[vue.moi];
  if (!p) return [];
  if (vue.phase === 'mises') return p.mise > 0 ? [] : ['miser'];
  if (vue.phase === 'jeu' && vue.tour === vue.moi && p.etat === 'joue') return p.cartes.length === 2 ? ['tirer', 'rester', 'doubler'] : ['tirer', 'rester'];
  return [];
}

export function creerTableReseau({ table = 1, url = urlTable(table), WS = globalThis.WebSocket, delai = 2.5 } = {}) {
  let file = [];
  let moi = -1;
  let vue = null;
  let ouvert = false;
  let attente = 0;
  let fini = false;
  let ws = null;
  const pousser = (e) => file.push(e);
  const horsLigne = () => {
    if (!fini && !ouvert) pousser({ type: 'hors-ligne' });
    fini = true;
  };

  function surEtat(m) {
    const avant = vue;
    vue = traduire(m, moi);
    const p0 = avant?.places[moi];
    // pendant la fin de manche, le serveur renvoie son état (le compte à rebours) : le résultat déjà reçu reste affiché
    if (p0?.resultat && vue.phase === 'reglement' && avant.phase === 'reglement' && vue.places[moi]) {
      vue.places[moi] = { ...vue.places[moi], resultat: p0.resultat, retour: p0.retour };
    }
    const p1 = vue.places[moi];
    if (!p1) return;
    // la mise acceptée sort de la caisse ; la moitié d'un doublé aussi
    if (p1.mise > 0 && !(p0?.mise > 0)) pousser({ type: 'debit', n: p1.doublee ? p1.mise / 2 : p1.mise });
    if (p1.doublee && p0 && !p0.doublee && p0.mise > 0) pousser({ type: 'debit', n: p1.mise - p0.mise });
    // les répliques du croupier, déduites des changements de l'état
    if (avant?.phase !== 'jeu' && vue.phase === 'jeu') pousser({ type: 'annonce', voix: 'rien-ne-va-plus' });
    if (vue.phase === 'jeu' && vue.tour === moi && avant?.tour !== moi && p1.etat === 'joue') pousser({ type: 'annonce', voix: 'a-vous' });
    if (p0 && p0.etat !== p1.etat) {
      const voix = { saute: 'joueur-saute', blackjack: 'blackjack' }[p1.etat];
      if (voix) pousser({ type: 'annonce', voix });
    }
    if (avant?.phase === 'reglement' && vue.phase === 'mises') pousser({ type: 'annonce', voix: 'mise' });
  }

  function surResultat(m) {
    const avant = vue?.places[moi];
    const g = m.gains?.[String(moi + 1)];
    if (!avant || g === undefined) return;
    // une nouvelle vue (et non la même modifiée) : la table voit le changement et réécrit sa ligne d'état,
    // même quand le résultat arrive après l'état de fin de manche
    const p = { ...avant, resultat: g > 0 ? 'gagne' : g === 0 ? 'egalite' : 'perd', retour: g >= 0 ? avant.mise + g : 0 };
    vue = { ...vue, places: vue.places.map((q, i) => (i === moi ? p : q)) };
    if (g >= 0) pousser({ type: 'credit', n: p.retour });
    pousser({ type: 'annonce', voix: { gagne: 'gagne', egalite: 'egalite', perd: 'perd' }[p.resultat] });
  }

  try {
    ws = new WS(url);
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === 'bienvenue') {
        ouvert = true;
        moi = m.n - 1;
        pousser({ type: 'place', place: moi, nom: m.nom });
        pousser({ type: 'annonce', voix: 'accueil' });
      } else if (m.t === 'etat') surEtat(m);
      else if (m.t === 'resultat') surResultat(m);
    };
    ws.onerror = horsLigne;
    ws.onclose = () => {
      if (ouvert && !fini) pousser({ type: 'deconnecte' });
      horsLigne();
    };
  } catch {
    horsLigne();
  }

  const envoyer = (o) => {
    if (!ouvert || ws?.readyState !== 1) return false;
    ws.send(JSON.stringify(o));
    return true;
  };

  return {
    solo: false,
    get place() {
      return moi;
    },
    vue: () => vue,
    actions: () => (vue ? actionsReseau(vue) : []),
    envoyer(action) {
      if (action.type === 'miser') return envoyer({ t: 'miser', m: action.montant });
      if (['tirer', 'rester', 'doubler'].includes(action.type)) return envoyer({ t: action.type });
      return false;
    },
    maj(dt) {
      // sans bienvenue du serveur au bout du délai : on joue seul
      if (!ouvert && !fini) {
        attente += dt;
        if (attente > delai) horsLigne();
      }
      return false;
    },
    evenements() {
      if (!file.length) return AUCUN;
      const f = file;
      file = [];
      return f;
    },
    fermer() {
      fini = true;
      try {
        ws?.close();
      } catch {
        // déjà fermée
      }
    },
  };
}
