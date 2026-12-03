import { describe, expect, it } from 'vitest';
import { ABUS_MAX, ATTENTE_COMMUN, BUDGET_JOUR, InstanceMusee } from '../../edge/multi/instance.js';
import { NOMS } from '../../www/musee/multi/protocole.js';

class FausseSocket {
  constructor() {
    this.recus = [];
    this.readyState = 1;
    this.piece = null;
    this.fermeture = null;
  }
  send(texte) {
    if (this.readyState !== 1) throw new Error('fermée');
    this.recus.push(JSON.parse(texte));
  }
  close(code, raison) {
    if (this.readyState === 3) throw new Error('déjà fermée');
    this.readyState = 3;
    this.fermeture = { code, raison };
  }
  serializeAttachment(v) {
    this.piece = structuredClone(v);
  }
  deserializeAttachment() {
    return this.piece;
  }
  dernier(type) {
    return this.recus.filter((m) => m.t === type).at(-1);
  }
}

function instance() {
  const sockets = [];
  let maintenant = Date.UTC(2026, 11, 3, 21);
  const ctx = {
    acceptWebSocket(ws) {
      sockets.push(ws);
    },
    getWebSockets: () => sockets.filter((ws) => ws.readyState !== 3),
  };
  let derniere = null;
  const salle = new InstanceMusee(ctx, {}, {
    paire: () => {
      derniere = new FausseSocket();
      return [{ client: true }, derniere];
    },
    repondre: (client) => ({ status: 101, client }),
    horloge: () => maintenant,
    hasard: () => 0,
  });
  const entrer = async () => {
    const r = await salle.fetch(new Request('https://instance/'));
    return r.status === 101 ? derniere : r;
  };
  const partir = (ws) => {
    ws.readyState = 3;
    salle.webSocketClose(ws, 1001, '', true);
  };
  return { salle, entrer, partir, avancer: (ms) => (maintenant += ms), sockets, hiberner: () => salle.vivants.clear() };
}

const pos = (x, z = 0, lampe = 1) => JSON.stringify({ t: 'p', v: [x, 1.62, z, 0.5, 0, lampe] });

describe('instance du musée partagé (Durable Object)', () => {
  it('accueille avec un numéro, un nom, les autres déjà là, et prévient les autres', async () => {
    const { entrer, salle } = instance();
    const a = await entrer();
    expect(a.recus[0]).toMatchObject({ t: 'bienvenue', i: 1, nom: NOMS[0], autres: [], hz: 10 });
    salle.webSocketMessage(a, pos(3));
    const b = await entrer();
    expect(b.recus[0]).toMatchObject({ t: 'bienvenue', i: 2, nom: NOMS[1], autres: [{ i: 1, nom: NOMS[0], v: [3, 1.62, 0, 0.5, 0, 1] }] });
    expect(a.dernier('arrive')).toEqual({ t: 'arrive', i: 2, nom: NOMS[1] });
    expect(a.dernier('n')).toEqual({ t: 'n', n: 2 });
    expect(b.dernier('n')).toEqual({ t: 'n', n: 2 });
  });

  it('relaie positions et emotes aux autres seulement, bornées', async () => {
    const { entrer, salle } = instance();
    const a = await entrer();
    const b = await entrer();
    salle.webSocketMessage(a, JSON.stringify({ t: 'p', v: [1.23456, 1.6, 2, 0, 9, 1] }));
    salle.webSocketMessage(a, JSON.stringify({ t: 'p', v: [999, 1.6, 2, 0, 0, 1] }));
    salle.webSocketMessage(a, '{"t":"e","e":"salut"}');
    salle.webSocketMessage(a, '{"t":"e","e":"gros-mot"}');
    salle.webSocketMessage(a, '{"t":"inconnu"}');
    salle.webSocketMessage(a, 'ordure');
    expect(b.recus.filter((m) => m.t === 'p')).toEqual([{ t: 'p', i: 1, v: [1.23, 1.6, 2, 0, 1.6, 1] }]);
    expect(b.dernier('e')).toEqual({ t: 'e', i: 1, e: 'salut' });
    expect(a.recus.some((m) => m.t === 'p' || m.t === 'e')).toBe(false);
  });

  it('refuse le treizième visiteur (409 : le Worker essaie l’instance suivante)', async () => {
    const { entrer } = instance();
    for (let k = 0; k < 12; k++) await entrer();
    const r = await entrer();
    expect(r.status).toBe(409);
  });

  it('réveil commun quand deux lampes visent la même œuvre, une fois par 30 s', async () => {
    const { entrer, salle, avancer } = instance();
    const a = await entrer();
    const b = await entrer();
    const c = await entrer();
    salle.webSocketMessage(a, '{"t":"vise","o":"trou-noir"}');
    expect(a.dernier('commun')).toBeUndefined();
    salle.webSocketMessage(b, '{"t":"vise","o":"trou-noir"}');
    expect(c.dernier('commun')).toEqual({ t: 'commun', o: 'trou-noir', i: [1, 2] });
    salle.webSocketMessage(b, '{"t":"vise","o":null}');
    salle.webSocketMessage(b, '{"t":"vise","o":"trou-noir"}');
    expect(c.recus.filter((m) => m.t === 'commun')).toHaveLength(1);
    avancer(ATTENTE_COMMUN);
    salle.webSocketMessage(b, '{"t":"vise","o":null}');
    salle.webSocketMessage(b, '{"t":"vise","o":"trou-noir"}');
    expect(c.recus.filter((m) => m.t === 'commun')).toHaveLength(2);
    salle.webSocketMessage(a, '{"t":"vise","o":"<b>"}');
    expect(salle.etat(a).vise).toBe('trou-noir');
  });

  it('annonce le départ et libère le numéro', async () => {
    const { entrer, partir } = instance();
    const a = await entrer();
    const b = await entrer();
    partir(a);
    expect(b.dernier('part')).toEqual({ t: 'part', i: 1 });
    expect(b.dernier('n')).toEqual({ t: 'n', n: 1 });
    const c = await entrer();
    expect(c.recus[0].i).toBe(1);
  });

  it('retrouve numéros, noms et positions après hibernation (pièces jointes)', async () => {
    const { entrer, salle, hiberner, avancer } = instance();
    const a = await entrer();
    avancer(2000);
    salle.webSocketMessage(a, pos(5));
    hiberner();
    const b = await entrer();
    expect(b.recus[0].autres).toEqual([{ i: 1, nom: NOMS[0], v: [5, 1.62, 0, 0.5, 0, 1] }]);
    expect(b.recus[0].i).toBe(2);
  });

  it('limite le débit, coupe les abus et les messages trop gros', async () => {
    const { entrer, salle } = instance();
    const a = await entrer();
    const b = await entrer();
    for (let k = 0; k < 20; k++) salle.webSocketMessage(a, pos(k));
    expect(b.recus.filter((m) => m.t === 'p')).toHaveLength(12);
    for (let k = 0; k < ABUS_MAX; k++) salle.webSocketMessage(a, pos(k));
    expect(a.fermeture).toEqual({ code: 1008, raison: 'trop de messages' });
    salle.webSocketMessage(b, 'x'.repeat(300));
    expect(b.fermeture).toEqual({ code: 1009, raison: 'message trop gros' });
    const c = await entrer();
    salle.webSocketMessage(c, new TextEncoder().encode('{"t":"e","e":"bravo"}'));
  });

  it('au-delà du budget du jour, demande aux clients de ralentir', async () => {
    const { entrer, salle, avancer } = instance();
    const a = await entrer();
    salle.budget.jour = new Date(Date.UTC(2026, 11, 3)).toISOString().slice(0, 10);
    salle.budget.recus = BUDGET_JOUR;
    salle.webSocketMessage(a, '{"t":"e","e":"salut"}');
    expect(a.dernier('hz')).toEqual({ t: 'hz', hz: 2 });
    const b = await entrer();
    expect(b.recus[0].hz).toBe(2);
    avancer(24 * 3600 * 1000);
    salle.webSocketMessage(a, '{"t":"e","e":"salut"}');
    expect(salle.budget.recus).toBe(1);
  });

  it('charge : 12 visiteurs, 10 positions par seconde pendant 5 s, chacun reçoit tous les autres', async () => {
    const { entrer, salle, avancer } = instance();
    const visiteurs = [];
    for (let k = 0; k < 12; k++) visiteurs.push(await entrer());
    const debut = performance.now();
    for (let tic = 0; tic < 50; tic++) {
      for (const [k, v] of visiteurs.entries()) salle.webSocketMessage(v, pos(k + tic / 100, tic / 10));
      avancer(100);
    }
    const duree = performance.now() - debut;
    for (const v of visiteurs) expect(v.recus.filter((m) => m.t === 'p')).toHaveLength(11 * 50);
    // 600 messages reçus, 6 600 relayés : bien en dessous d'une milliseconde par message reçu
    expect(duree / 600).toBeLessThan(1);
  });
});
