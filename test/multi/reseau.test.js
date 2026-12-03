import { describe, expect, it } from 'vitest';
import { ATTENTES, ouvrirReseau, urlMulti } from '../../www/musee/multi/reseau.js';

class FauxWs {
  static crees = [];
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.ecouteurs = {};
    this.envoyes = [];
    FauxWs.crees.push(this);
  }
  addEventListener(type, f) {
    (this.ecouteurs[type] ??= []).push(f);
  }
  emettre(type, e = {}) {
    for (const f of this.ecouteurs[type] ?? []) f(e);
  }
  ouvrir() {
    this.readyState = 1;
    this.emettre('open');
  }
  send(d) {
    this.envoyes.push(JSON.parse(d));
  }
  close() {
    this.readyState = 3;
    this.emettre('close');
  }
}

function monter() {
  FauxWs.crees = [];
  const minuteries = [];
  const recus = [];
  const etats = [];
  const lien = ouvrirReseau({
    url: 'wss://x/multi/ws',
    WebSocketImpl: FauxWs,
    surMessage: (m) => recus.push(m),
    surEtat: (e) => etats.push(e),
    minuterie: (f, ms) => minuteries.push({ f, ms }) && minuteries.length,
    annuler: () => {},
  });
  return { lien, minuteries, recus, etats };
}

describe('réseau du musée partagé', () => {
  it('construit l’adresse depuis la page', () => {
    expect(urlMulti({ protocol: 'https:', host: 'nuitlucide.fr' })).toBe('wss://nuitlucide.fr/multi/ws');
    expect(urlMulti({ protocol: 'http:', host: 'localhost:3000' })).toBe('ws://localhost:3000/multi/ws');
  });

  it('envoie une fois ouvert, transmet les messages valides', () => {
    const { lien, recus, etats } = monter();
    expect(lien.envoyer({ t: 'p' })).toBe(false);
    const ws = FauxWs.crees[0];
    ws.ouvrir();
    expect(lien.ouvert).toBe(true);
    expect(lien.envoyer({ t: 'e', e: 'salut' })).toBe(true);
    expect(ws.envoyes).toEqual([{ t: 'e', e: 'salut' }]);
    ws.emettre('message', { data: '{"t":"n","n":2}' });
    ws.emettre('message', { data: 'cassé' });
    ws.emettre('message', { data: '{"x":1}' });
    ws.emettre('error');
    expect(recus).toEqual([{ t: 'n', n: 2 }]);
    expect(etats).toEqual(['ouvert']);
  });

  it('retente avec une attente croissante, sans fin, et s’arrête quand on ferme', () => {
    const { lien, minuteries, etats } = monter();
    for (let k = 0; k < 8; k++) {
      FauxWs.crees.at(-1).close();
      minuteries.at(-1).f();
    }
    expect(minuteries.map((m) => m.ms)).toEqual([...ATTENTES, 30000, 30000]);
    expect(etats.filter((e) => e === 'ferme')).toHaveLength(8);
    FauxWs.crees.at(-1).ouvrir();
    FauxWs.crees.at(-1).close();
    expect(minuteries.at(-1).ms).toBe(ATTENTES[0]);
    const avant = FauxWs.crees.length;
    lien.fermer();
    minuteries.at(-1).f();
    expect(FauxWs.crees.length).toBe(avant);
  });

  it('suspend sans retenter (place rendue), puis reprend tout de suite', () => {
    const { lien, minuteries } = monter();
    FauxWs.crees[0].ouvrir();
    lien.suspendre();
    expect(FauxWs.crees[0].readyState).toBe(3);
    expect(minuteries).toEqual([]); // pas de nouvel essai pendant la pause
    lien.suspendre(); // déjà en pause : rien
    lien.reprendre();
    expect(FauxWs.crees).toHaveLength(2);
    lien.reprendre(); // pas en pause : rien
    expect(FauxWs.crees).toHaveLength(2);
    lien.fermer();
    lien.suspendre();
    lien.reprendre();
    expect(FauxWs.crees).toHaveLength(2);
  });

  it('reste silencieux sans WebSocket ou si sa création échoue', () => {
    expect(ouvrirReseau({ WebSocketImpl: undefined, url: 'x' }).envoyer({})).toBe(false);
    const minuteries = [];
    const casse = function () {
      throw new Error('bloqué');
    };
    ouvrirReseau({ WebSocketImpl: casse, url: 'x', minuterie: (f, ms) => minuteries.push(ms) });
    expect(minuteries).toEqual([ATTENTES[0]]);
  });
});
