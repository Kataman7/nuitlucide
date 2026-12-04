import { describe, expect, it } from 'vitest';
import { FausseSocket } from './outils/fausse-socket.js';
import { SalonManette } from '../../edge/manette/salon.js';


function salon() {
  const acceptees = [];
  const ctx = {
    acceptWebSocket(ws, etiquettes) {
      ws.readyState = 1;
      acceptees.push({ ws, etiquettes });
    },
    getWebSockets(etiquette) {
      return acceptees.filter((a) => a.etiquettes.includes(etiquette) && a.ws.readyState === 1).map((a) => a.ws);
    },
  };
  let derniere = null;
  let maintenant = 0;
  const s = new SalonManette(ctx, {}, {
    paire: () => {
      derniere = new FausseSocket();
      return [{ client: true }, derniere];
    },
    repondre: (client) => ({ status: 101, client }),
    horloge: () => maintenant,
  });
  const ouvrir = async (params) => {
    const r = await s.fetch(new Request(`https://salon/?${new URLSearchParams(params)}`));
    return { r, ws: derniere };
  };
  return { s, ouvrir, avancer: (ms) => (maintenant += ms) };
}

describe('salon de manette (Durable Object)', () => {
  it('ouvre un salon pour l’écran et lui donne son code', async () => {
    const { ouvrir } = salon();
    const { r, ws } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    expect(r.status).toBe(101);
    expect(ws.recus).toEqual([{ t: 'salon', code: 'ABCD' }]);
  });

  it('refuse un deuxième écran sur le même code (409 : on tire un autre code)', async () => {
    const { ouvrir } = salon();
    await ouvrir({ role: 'ecran', code: 'ABCD' });
    const { r } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    expect(r.status).toBe(409);
  });

  it('relie un téléphone, relaie ses gestes nettoyés et les vibrations', async () => {
    const { s, ouvrir } = salon();
    const { ws: ecran } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    const { ws: tel } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    expect(tel.recus).toEqual([{ t: 'pret', numero: 1 }]);
    expect(ecran.recus.at(-1)).toEqual({ t: 'telephone', numero: 1, etat: 'connecte' });

    s.webSocketMessage(tel, '{"t":"o","a":10.123,"b":500,"g":0}');
    s.webSocketMessage(tel, '{"t":"b","id":"lampe"}');
    s.webSocketMessage(tel, 'ordure');
    s.webSocketMessage(tel, '{"t":"j","x":0.456,"y":-1.5}');
    s.webSocketMessage(tel, '{"t":"aller","oeuvre":"trou-noir"}');
    expect(ecran.recus.slice(-4)).toEqual([
      { t: 'o', a: 10.12, b: 180, g: 0, n: 1 },
      { t: 'b', id: 'lampe', appui: true, n: 1 },
      { t: 'j', x: 0.46, y: -1, n: 1 },
      { t: 'aller', oeuvre: 'trou-noir', n: 1 },
    ]);

    s.webSocketMessage(ecran, '{"t":"v","ms":60}');
    s.webSocketMessage(ecran, '{"t":"o","a":1,"b":1,"g":1}');
    expect(tel.recus.slice(1)).toEqual([{ t: 'v', ms: 60 }]);
  });

  it('manette contextuelle : les boutons de l’écran vont à chaque téléphone, la sensibilité revient à l’écran', async () => {
    const { s, ouvrir } = salon();
    const { ws: ecran } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    const { ws: tel1 } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    const { ws: tel2 } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    // le plus gros contexte permis : 8 actions, titre et libellés accentués au maximum
    const actions = Array.from({ length: 8 }, (_, k) => ({ id: `action-${k}`.padEnd(20, 'x'), libelle: `${k} `.padEnd(24, 'é'), style: 'secondaire-discrete' }));
    const titre = 'Table '.padEnd(40, 'é');
    const contexte = JSON.stringify({ t: 'ctx', mode: 'poker-des-automates', titre, actions });
    expect(new TextEncoder().encode(contexte).length).toBeGreaterThan(1024); // plus qu'un message de téléphone
    s.webSocketMessage(ecran, contexte);
    for (const tel of [tel1, tel2]) expect(tel.recus.at(-1)).toEqual({ t: 'ctx', mode: 'poker-des-automates', titre, actions });
    expect(ecran.fermeture).toBeNull();
    s.webSocketMessage(tel2, '{"t":"r","sens":2.5}');
    s.webSocketMessage(tel1, '{"t":"b","id":"action-3xxxxxxxxxxxx"}');
    expect(ecran.recus.slice(-2)).toEqual([
      { t: 'r', sens: 2.5, n: 2 },
      { t: 'b', id: 'action-3xxxxxxxxxxxx', appui: true, n: 1 }, // une action revient comme un bouton
    ]);
    // au-delà de 2 Ko, même l'écran est coupé
    s.webSocketMessage(ecran, 'x'.repeat(2049));
    expect(ecran.fermeture).toEqual({ code: 1009, raison: 'message trop gros' });
  });

  it('numérote les téléphones et en accepte quatre au plus', async () => {
    const { ouvrir } = salon();
    await ouvrir({ role: 'ecran', code: 'ABCD' });
    const numeros = [];
    for (let i = 0; i < 4; i++) numeros.push((await ouvrir({ role: 'telephone', code: 'ABCD' })).ws.recus[0].numero);
    expect(numeros).toEqual([1, 2, 3, 4]);
    const { ws } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    expect(ws.recus).toEqual([{ t: 'erreur', raison: 'salon-plein' }]);
    expect(ws.fermeture).toEqual({ code: 1008, raison: 'salon-plein' });
  });

  it('dit au téléphone quand le code est inconnu ou invalide, et refuse un rôle inconnu', async () => {
    const { ouvrir } = salon();
    const inconnu = (await ouvrir({ role: 'telephone', code: 'ABCD' })).ws;
    expect(inconnu.recus).toEqual([{ t: 'erreur', raison: 'salon-inconnu' }]);
    const invalide = (await ouvrir({ role: 'telephone', code: 'AB' })).ws;
    expect(invalide.recus).toEqual([{ t: 'erreur', raison: 'code-invalide' }]);
    const role = (await ouvrir({ role: 'pirate' })).ws;
    expect(role.recus).toEqual([]);
    expect(role.fermeture).toEqual({ code: 1008, raison: 'role inconnu' });
  });

  it('limite le téléphone à 60 messages par seconde et coupe les messages trop gros', async () => {
    const { s, ouvrir, avancer } = salon();
    const { ws: ecran } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    const { ws: tel } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    const avant = ecran.recus.length;
    for (let i = 0; i < 70; i++) s.webSocketMessage(tel, '{"t":"p","x":0,"y":0}');
    expect(ecran.recus.length - avant).toBe(60);
    avancer(1000);
    s.webSocketMessage(tel, '{"t":"p","x":0,"y":0}');
    expect(ecran.recus.length - avant).toBe(61);
    s.webSocketMessage(tel, 'x'.repeat(2000));
    expect(tel.fermeture).toEqual({ code: 1009, raison: 'message trop gros' });
  });

  it('prévient l’écran quand un téléphone part, et les téléphones quand l’écran part', async () => {
    const { s, ouvrir } = salon();
    const { ws: ecran } = await ouvrir({ role: 'ecran', code: 'ABCD' });
    const { ws: tel1 } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    const { ws: tel2 } = await ouvrir({ role: 'telephone', code: 'ABCD' });
    tel1.readyState = 3;
    s.webSocketClose(tel1, 1001, '', true);
    expect(ecran.recus.at(-1)).toEqual({ t: 'telephone', numero: 1, etat: 'parti' });
    ecran.readyState = 3;
    s.webSocketError(ecran);
    expect(tel2.recus.at(-1)).toEqual({ t: 'fin' });
    expect(tel2.fermeture).toEqual({ code: 1000, raison: 'ecran parti' });
  });

  it('ignore une socket sans pièce jointe', () => {
    const { s } = salon();
    const orpheline = new FausseSocket();
    expect(() => s.webSocketClose(orpheline)).not.toThrow();
    expect(() => s.webSocketMessage(orpheline, '{"t":"p","x":0,"y":0}')).not.toThrow();
  });
});
