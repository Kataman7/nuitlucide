import { describe, expect, it } from 'vitest';
import { DELAIS, PLACES, TableBlackjack } from '../../edge/casino/table.js';
import { creerSite } from '../../edge/site.js';
import { FausseSocket } from '../edge/outils/fausse-socket.js';

// cartes de pique : as 0, 2 = 1 … 10 = 9, roi 12
const AS = 0;
const SIX = 5;
const SEPT = 6;
const HUIT = 7;
const NEUF = 8;
const DIX = 9;
const ROI = 12;

function table(sabot = []) {
  const sockets = [];
  const stock = new Map();
  let alarme = null;
  let maintenant = 1_000_000;
  const ctx = {
    acceptWebSocket: (ws) => sockets.push(ws),
    getWebSockets: () => sockets.filter((ws) => ws.readyState !== 3),
    storage: {
      get: async (k) => structuredClone(stock.get(k)),
      put: async (k, v) => stock.set(k, structuredClone(v)),
      setAlarm: async (t) => (alarme = t),
      deleteAlarm: async () => (alarme = null),
    },
  };
  let derniere = null;
  const t = new TableBlackjack(ctx, {}, {
    paire: () => {
      derniere = new FausseSocket({ ouverte: true });
      return [{}, derniere];
    },
    repondre: () => ({ status: 101 }),
    horloge: () => maintenant,
    hasard: () => 0,
  });
  const asseoir = async () => {
    const r = await t.fetch(new Request('https://table/'));
    return r.status === 101 ? derniere : r;
  };
  // le sabot se pioche par la fin : on l'écrit dans l'ordre de distribution
  const preparer = async (cartes) => {
    await t.charger();
    t.etat.sabot = [...new Array(60).fill(HUIT), ...[...cartes].reverse()];
  };
  const jouer = (ws, m) => t.webSocketMessage(ws, JSON.stringify(m));
  const sonner = async (apres) => {
    maintenant += apres;
    await t.alarm();
  };
  return { t, asseoir, preparer, jouer, sonner, stock, alarme: () => alarme, partir: (ws) => ((ws.readyState = 3), t.webSocketClose(ws)) };
}

const etat = (ws) => ws.dernier('etat');

describe('table de blackjack (Durable Object)', () => {
  it('assoit 4 joueurs au plus, avec un numéro et un nom', async () => {
    const { asseoir } = table();
    const a = await asseoir();
    expect(a.recus[0]).toMatchObject({ t: 'bienvenue', n: 1, places: PLACES });
    expect(etat(a)).toMatchObject({ phase: 'mises', places: [{ n: 1, mise: 0, statut: 'attend' }] });
    for (let k = 0; k < 3; k++) await asseoir();
    expect((await asseoir()).status).toBe(409);
  });

  it('une manche à deux : mises, distribution, tours, croupier à 17, gains', async () => {
    const { asseoir, preparer, jouer, sonner } = table();
    const a = await asseoir();
    const b = await asseoir();
    // A : 10 + 6, B : as + roi (blackjack), croupier : 10 + 7 ; A tirera un 4… non : un 8 → 24
    await preparer([DIX, SIX, AS, ROI, DIX, SEPT, HUIT]);
    await jouer(a, { t: 'miser', m: 5 });
    expect(etat(a)).toMatchObject({ phase: 'mises', reste: DELAIS.mises / 1000 });
    await jouer(b, { t: 'miser', m: 4 });
    let e = etat(a);
    expect(e).toMatchObject({ phase: 'jeu', tour: 1, croupier: [DIX], croupierCache: true });
    expect(e.places[1]).toMatchObject({ statut: 'blackjack', total: 21 });
    expect(e.places[0]).toMatchObject({ statut: 'joue', total: 16 });
    // B ne peut pas jouer hors de son tour, A tire et saute
    await jouer(b, { t: 'tirer' });
    await jouer(a, { t: 'tirer' });
    const resultat = a.dernier('resultat');
    expect(resultat).toMatchObject({ croupier: [DIX, SEPT], total: 17, gains: { 1: -5, 2: 6 } });
    expect(etat(b).phase).toBe('fin');
    await sonner(DELAIS.fin);
    e = etat(a);
    expect(e).toMatchObject({ phase: 'mises', croupier: [] });
    expect(e.places.every((p) => p.mise === 0 && p.cartes.length === 0)).toBe(true);
  });

  it('doubler, rester, et le croupier tire jusqu’à 17', async () => {
    const { asseoir, preparer, jouer } = table();
    const a = await asseoir();
    const b = await asseoir();
    // A : 5 + 6 → double avec un 10 (21) ; B : 10 + 8 reste ; croupier 10 + 6, tire un 2 → 18
    await preparer([4, SIX, DIX, HUIT, DIX, SIX, DIX, 1]);
    await jouer(a, { t: 'miser', m: 3 });
    await jouer(b, { t: 'miser', m: 2 });
    await jouer(a, { t: 'doubler' });
    expect(etat(a).places[0]).toMatchObject({ mise: 6, statut: 'reste', total: 21, doublee: true });
    expect(etat(a).places[1].doublee).toBe(false);
    await jouer(a, { t: 'tirer' }); // plus son tour : ignoré
    await jouer(b, { t: 'rester' });
    expect(a.dernier('resultat')).toMatchObject({ croupier: [DIX, SIX, 1], total: 18, gains: { 1: 6, 2: 0 } });
  });

  it('un joueur trop lent reste ; sans mise, rien ne part ; mauvaises intentions ignorées', async () => {
    const { asseoir, preparer, jouer, sonner, t } = table();
    const a = await asseoir();
    const b = await asseoir();
    await preparer([DIX, SIX, DIX, SEPT, DIX, HUIT]);
    await jouer(a, { t: 'miser', m: 99 });
    await jouer(a, { t: 'miser', m: 2 });
    await jouer(a, { t: 'miser', m: 3 }); // déjà misé
    await jouer(a, { t: 'tricher' });
    await t.webSocketMessage(a, 'pas du json');
    await t.webSocketMessage(a, new TextEncoder().encode('{"t":"rester"}'));
    expect(etat(a).places[0].mise).toBe(2);
    // B ne mise pas : à l'échéance, la donne part avec A seul
    await sonner(DELAIS.mises);
    expect(etat(a)).toMatchObject({ phase: 'jeu', tour: 1 });
    expect(etat(a).places[1].statut).toBe('attend');
    await sonner(DELAIS.tour);
    expect(a.dernier('resultat').gains).toEqual({ 1: -2 });
    await jouer(b, { t: 'miser', m: 1 }); // pas en phase de mises
    expect(etat(b).places[1].mise).toBe(0);
  });

  it('à l’échéance sans aucune mise, la table reste aux mises ; une alarme périmée ne fait rien', async () => {
    const { asseoir, preparer, jouer, sonner, t } = table();
    const a = await asseoir();
    await preparer([DIX, SIX, DIX, SEPT]);
    t.etat.echeance = 1_000_000 + 10;
    await sonner(10);
    expect(etat(a).phase).toBe('mises');
    await jouer(a, { t: 'miser', m: 1 });
    expect(etat(a).phase).toBe('jeu');
    await t.alarm(); // trop tôt
    expect(etat(a).phase).toBe('jeu');
  });

  it('coupe les messages trop gros et limite le débit', async () => {
    const { asseoir, t } = table();
    const a = await asseoir();
    await t.webSocketMessage(a, 'x'.repeat(100));
    expect(a.fermeture).toEqual({ code: 1009, raison: 'message trop gros' });
    const b = await asseoir();
    const n = b.recus[0].n;
    for (let k = 0; k < 8; k++) await t.webSocketMessage(b, '{"t":"miser","m":1}');
    expect(etat(b).places.find((p) => p.n === n).mise).toBe(1);
  });

  it('départ : la mise est perdue, le tour passe, la table vide se remet à zéro', async () => {
    const { asseoir, preparer, jouer, partir, stock, alarme } = table();
    const a = await asseoir();
    const b = await asseoir();
    await preparer([DIX, SIX, DIX, SEPT, DIX, HUIT, 1, 1]);
    await jouer(a, { t: 'miser', m: 2 });
    await jouer(b, { t: 'miser', m: 2 });
    expect(etat(b).tour).toBe(1);
    await partir(a);
    expect(etat(b)).toMatchObject({ tour: 2 });
    expect(etat(b).places).toHaveLength(1);
    await partir(b);
    expect(stock.get('table').places).toEqual({});
    expect(alarme()).toBeNull();
  });

  it('un départ pendant les mises lance la donne si tous les autres ont misé', async () => {
    const { asseoir, preparer, jouer, partir } = table();
    const a = await asseoir();
    const b = await asseoir();
    await preparer([DIX, SEPT, DIX, HUIT]);
    await jouer(a, { t: 'miser', m: 2 });
    await partir(b);
    expect(etat(a).phase).toBe('jeu');
  });
});

describe('le Worker répartit les joueurs entre les tables', () => {
  const NAVIGATEUR = { accept: 'text/html', 'user-agent': 'Mozilla/5.0', upgrade: 'websocket', origin: 'https://nuitlucide.fr' };
  const servir = creerSite({ versOrigine: async () => new Response('origine'), cacheSecours: () => ({ match: async () => undefined, put: async () => {} }) });
  const tables = (statuts) => {
    const appels = [];
    return { appels, idFromName: (n) => n, get: (n) => ({ fetch: async () => (appels.push(n), new Response(null, { status: statuts[n] ?? 200 })) }) };
  };
  const demander = (adresse, env, entetes = NAVIGATEUR) => servir(new Request(adresse, { headers: entetes }), env, { waitUntil: () => {} });

  it('remplit dans l’ordre, ou vise la table demandée', async () => {
    const TABLES = tables({ 'table-1': 409 });
    expect((await demander('https://nuitlucide.fr/casino/ws', { TABLES })).status).toBe(200);
    expect(TABLES.appels).toEqual(['table-1', 'table-2']);
    const precise = tables({ 'table-3': 409 });
    expect((await demander('https://nuitlucide.fr/casino/ws?table=3', { TABLES: precise })).status).toBe(503);
    expect(precise.appels).toEqual(['table-3']);
    expect((await demander('https://nuitlucide.fr/casino/ws?table=99', { TABLES: tables({}), CASINO_TABLES: '2' })).status).toBe(200);
  });

  it('refuse sans WebSocket, depuis un autre site, ou sans tables', async () => {
    expect((await demander('https://nuitlucide.fr/casino/ws', { TABLES: tables({}) }, { accept: 'text/html' })).status).toBe(426);
    expect((await demander('https://nuitlucide.fr/casino/ws', { TABLES: tables({}) }, { ...NAVIGATEUR, origin: 'https://ailleurs.example' })).status).toBe(403);
    expect((await demander('https://nuitlucide.fr/casino/ws', {})).status).toBe(503);
  });
});
