// Liaison avec l'instance du musée partagé. Toute panne est silencieuse : le visiteur
// continue en solo, et on retente plus tard (1 s, 2 s, 4 s… 30 s au plus).
import { CHEMIN } from './protocole.js';

export const ATTENTES = [1000, 2000, 4000, 8000, 15000, 30000];

export const urlMulti = (loc = globalThis.location) => `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${CHEMIN}`;

export function ouvrirReseau({
  url = urlMulti(),
  WebSocketImpl = globalThis.WebSocket,
  surMessage = () => {},
  surEtat = () => {},
  minuterie = globalThis.setTimeout?.bind(globalThis),
  annuler = globalThis.clearTimeout?.bind(globalThis),
} = {}) {
  let ws = null;
  let essais = 0;
  let attente = null;
  let fini = false;
  let enPause = false; // onglet caché longtemps : la place est rendue, on revient au retour

  function connecter() {
    if (fini || typeof WebSocketImpl !== 'function') return;
    try {
      ws = new WebSocketImpl(url);
    } catch {
      return relancer();
    }
    ws.addEventListener('open', () => {
      essais = 0;
      surEtat('ouvert');
    });
    ws.addEventListener('message', (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m && typeof m.t === 'string') surMessage(m);
    });
    ws.addEventListener('close', () => {
      surEtat('ferme');
      relancer();
    });
    ws.addEventListener('error', () => {});
  }

  function relancer() {
    if (fini || enPause) return;
    const delai = ATTENTES[Math.min(essais, ATTENTES.length - 1)];
    essais += 1;
    attente = minuterie(connecter, delai);
  }

  connecter();
  return {
    envoyer(message) {
      if (ws?.readyState !== 1) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
    get ouvert() {
      return ws?.readyState === 1;
    },
    /** Ferme sans retenter : la place dans l'instance est libérée pour un autre visiteur. */
    suspendre() {
      if (fini || enPause) return;
      enPause = true;
      annuler?.(attente);
      ws?.close();
    },
    /** Revient tout de suite après une pause. */
    reprendre() {
      if (fini || !enPause) return;
      enPause = false;
      essais = 0;
      connecter();
    },
    fermer() {
      fini = true;
      annuler?.(attente);
      ws?.close();
    },
  };
}
