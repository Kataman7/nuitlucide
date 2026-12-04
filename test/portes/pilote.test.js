// Guider une visite à distance : le passage par le vrai relais de la manette, puis les pannes.
import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { chargerMusee } from '../../src/mcp/musee.js';
import { adresseRelais, creerPilote, REFUS_PILOTE } from '../../src/mcp/pilote.js';
import { creerManette } from '../../src/manette/manette.js';

const ouverts = [];
const ecouter = (serveur) => new Promise((resolve) => serveur.listen(0, '127.0.0.1', () => resolve(`ws://127.0.0.1:${serveur.address().port}`)));

let relais;
let manette;

beforeAll(async () => {
  manette = creerManette();
  const serveur = createServer();
  serveur.on('upgrade', (req, socket, tete) => manette.upgrade(req, socket, tete));
  relais = `${await ecouter(serveur)}/manette/ws`;
  ouverts.push(() => (manette.fermer(), serveur.close()));
});

afterAll(() => {
  for (const fermer of ouverts) fermer();
});

// Un écran (ou un téléphone) qui garde tout ce qu'il reçoit.
function brancher(parametres) {
  const ws = new WebSocket(`${relais}?${parametres}`);
  const recus = [];
  ws.on('message', (d) => recus.push(JSON.parse(String(d))));
  ouverts.push(() => ws.terminate());
  return { ws, recus };
}

async function ecran() {
  const e = brancher('role=ecran');
  await vi.waitFor(() => expect(e.recus[0]?.t).toBe('salon'));
  return { ...e, code: e.recus[0].code };
}

// Un faux relais, pour les réponses que le vrai ne donne pas.
async function faux(surConnexion) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise((resolve) => wss.once('listening', resolve));
  wss.on('connection', surConnexion);
  ouverts.push(() => {
    for (const c of wss.clients) c.terminate();
    wss.close();
  });
  return `ws://127.0.0.1:${wss.address().port}`;
}

describe('guider une visite à distance', () => {
  it('propose l’œuvre à l’écran du code donné, puis se retire', async () => {
    const e = await ecran();
    const proposer = creerPilote({ relais });
    expect(await proposer({ code: ` ${e.code.toLowerCase()} `, oeuvre: 'trou-noir-2019' }, { visiteur: 'a' })).toEqual({ code: e.code });
    await vi.waitFor(() => expect(e.recus.at(-1)).toMatchObject({ t: 'telephone', etat: 'parti' }));
    expect(e.recus.slice(1)).toEqual([
      { t: 'telephone', numero: 1, etat: 'connecte' },
      { t: 'aller', oeuvre: 'trou-noir-2019', n: 1 },
      { t: 'telephone', numero: 1, etat: 'parti' },
    ]);
  });

  it('dit pourquoi : code mal formé, écran absent, manettes au complet', async () => {
    const proposer = creerPilote({ relais });
    expect(await proposer({ code: 'O0', oeuvre: 'x' })).toEqual({ refus: 'code-invalide' });
    expect(await proposer({ oeuvre: 'x' })).toEqual({ refus: 'code-invalide' });
    expect(await proposer({ code: 'ZZZZ', oeuvre: 'x' })).toEqual({ refus: 'salon-inconnu' });
    const e = await ecran();
    const manettes = [1, 2, 3, 4].map(() => brancher(`role=telephone&code=${e.code}`));
    await vi.waitFor(() => expect(manettes.every((m) => m.recus[0]?.t === 'pret')).toBe(true));
    expect(await proposer({ code: e.code, oeuvre: 'x' })).toEqual({ refus: 'salon-plein' });
    expect(Object.keys(REFUS_PILOTE)).toEqual(expect.arrayContaining(['code-invalide', 'salon-inconnu', 'salon-plein', 'rythme', 'injoignable']));
  });

  it('laisse au visiteur le temps de répondre, et limite chaque assistant', async () => {
    const e = await ecran();
    let t = 1_000_000;
    const proposer = creerPilote({ relais, parVisiteur: 3, pauseMs: 8000, maintenant: () => t });
    const demander = (visiteur) => proposer({ code: e.code, oeuvre: 'x' }, { visiteur });
    expect(await demander('a')).toEqual({ code: e.code });
    expect(await demander('b')).toEqual({ refus: 'rythme' });
    t += 8001;
    expect(await demander('a')).toEqual({ code: e.code });
    t += 8001;
    expect(await demander('a')).toEqual({ code: e.code });
    t += 8001;
    expect(await demander('a')).toEqual({ refus: 'rythme' });
    expect(await demander('b')).toEqual({ code: e.code });
  });

  it('ne reste jamais suspendu à un relais muet, coupé, bavard ou absent', async () => {
    const cas = [
      await faux(() => {}),
      await faux((ws) => ws.close()),
      await faux((ws) => {
        ws.send('pas du JSON');
        ws.send(JSON.stringify({ t: 'erreur', raison: '__proto__' }));
      }),
      'ws://127.0.0.1:9',
    ];
    for (const adresse of cas) {
      const proposer = creerPilote({ relais: adresse, delaiMs: 300 });
      expect(await proposer({ code: 'ABCD', oeuvre: 'x' })).toEqual({ refus: 'injoignable' });
    }
  });

  it('vise le relais du site, et tous les identifiants du musée y passent', () => {
    expect(adresseRelais('https://nuitlucide.fr')).toBe('wss://nuitlucide.fr/manette/ws');
    expect(adresseRelais('http://localhost:3000')).toBe('ws://localhost:3000/manette/ws');
    const { oeuvres } = chargerMusee();
    expect(oeuvres.filter((o) => !/^[a-z0-9-]{1,80}$/.test(o.id))).toEqual([]);
  });
});
