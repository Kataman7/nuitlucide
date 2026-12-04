// Manette côté serveur : règles pures, puis vrai serveur HTTP + vrais WebSockets sur un port libre.
import { createServer } from 'node:http';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import {
  codeValide,
  creerManette,
  creerSalons,
  limiteurDebit,
  nettoyer,
  nettoyerEcran,
  nouveauCode,
  origineAutorisee,
  qrSvg,
  qrTexte,
  urlTelephone,
} from '../src/manette/manette.js';
import { start } from '../src/server.js';

describe('règles de la manette', () => {
  it('fabrique des codes lisibles et les valide', () => {
    expect(nouveauCode()).toMatch(/^[A-HJKMNP-Z2-9]{4}$/);
    expect(codeValide('AB2C')).toBe(true);
    expect(codeValide('ABCI')).toBe(false); // I exclu : se confond avec 1
    expect(codeValide('abc')).toBe(false);
    expect(codeValide(42)).toBe(false);
  });

  it('évite les codes déjà pris et abandonne s’il n’y en a plus', () => {
    const pris = new Set(['AAAA']);
    let tirage = 0;
    expect(nouveauCode((c) => pris.has(c), () => (tirage++ < 4 ? 0 : 1))).toBe('BBBB');
    expect(() => nouveauCode(() => true)).toThrow(/aucun code libre/);
  });

  it('borne et arrondit l’orientation, refuse le reste', () => {
    expect(nettoyer('{"t":"o","a":400,"b":-200,"g":12.3456}')).toEqual({ t: 'o', a: 360, b: -180, g: 12.35 });
    expect(nettoyer('{"t":"o","a":"x","b":0,"g":0}')).toBeNull();
    expect(nettoyer('{"t":"p","x":3,"y":-0.5}')).toEqual({ t: 'p', x: 1, y: -0.5 });
    expect(nettoyer('{"t":"p","x":null,"y":0}')).toBeNull();
    expect(nettoyer('{"t":"aller","oeuvre":"tuile-mer-2034","x":1}')).toEqual({ t: 'aller', oeuvre: 'tuile-mer-2034' });
    expect(nettoyer('{"t":"aller","oeuvre":"../secret"}')).toBeNull();
    expect(nettoyer('{"t":"aller"}')).toBeNull();
    expect(nettoyer('{"t":"b","id":"a"}')).toEqual({ t: 'b', id: 'a', appui: true });
    expect(nettoyer('{"t":"b","id":"a","appui":false}')).toEqual({ t: 'b', id: 'a', appui: false });
    expect(nettoyer('{"t":"b","id":"<script>"}')).toBeNull();
    expect(nettoyer('{"t":"z"}')).toBeNull();
    expect(nettoyer('pas du json')).toBeNull();
    expect(nettoyer('x'.repeat(301))).toBeNull();
    expect(nettoyer(undefined)).toBeNull();
  });

  it('limite le débit par seconde', () => {
    let t = 0;
    const autorise = limiteurDebit(2, () => t);
    expect([autorise(), autorise(), autorise()]).toEqual([true, true, false]);
    t = 1000;
    expect(autorise()).toBe(true);
  });

  it('gère les salons : ouverture, places, départs, fermeture', () => {
    const salons = creerSalons({ maxSalons: 1, maxTelephones: 1 });
    const code = salons.ouvrir('ecran');
    expect(salons.ouvrir('autre')).toBeNull();
    expect(salons.rejoindre('ZZZZ', 't')).toEqual({ erreur: 'salon-inconnu' });
    expect(salons.rejoindre(code, 't1').numero).toBe(1);
    expect(salons.rejoindre(code, 't2')).toEqual({ erreur: 'salon-plein' });
    expect(salons.telephones(code)).toEqual(['t1']);
    salons.quitter(code, 't1');
    expect(salons.rejoindre(code, 't3').numero).toBe(2);
    expect(salons.fermer(code)).toEqual(['t3']);
    expect(salons.fermer(code)).toEqual([]);
    expect(salons.taille()).toBe(0);
    expect(salons.telephones(code)).toEqual([]);
  });

  it('n’accepte que la même origine', () => {
    expect(origineAutorisee({ headers: { host: 'site.fr' } })).toBe(true);
    expect(origineAutorisee({ headers: { host: 'site.fr', origin: 'https://site.fr' } })).toBe(true);
    expect(origineAutorisee({ headers: { host: 'site.fr', origin: 'https://pirate.example' } })).toBe(false);
    expect(origineAutorisee({ headers: { host: 'site.fr', origin: 'n importe quoi' } })).toBe(false);
  });

  it('dessine le QR en SVG et en caractères', () => {
    expect(urlTelephone('https://site.fr/', 'AB2C')).toBe('https://site.fr/m/AB2C');
    expect(qrSvg('https://site.fr/m/AB2C')).toMatch(/^<svg/);
    expect(qrTexte('https://site.fr').split('\n').length).toBeGreaterThan(10);
  });
});

describe('ce que l’écran envoie aux téléphones', () => {
  it('une vibration bornée, ou la manette contextuelle tout ou rien', () => {
    expect(nettoyerEcran('{"t":"v","ms":999}')).toEqual({ t: 'v', ms: 400 });
    expect(nettoyerEcran('{"t":"v","ms":"x"}')).toBeNull();
    const ctx = { t: 'ctx', mode: 'assis', titre: 'Machine à sous', actions: [{ id: 'a', libelle: 'Tirer le levier', style: 'principal', autre: 1 }, { id: 'menu', libelle: 'Se lever' }], extra: 'x' };
    expect(nettoyerEcran(JSON.stringify(ctx))).toEqual({ t: 'ctx', mode: 'assis', titre: 'Machine à sous', actions: [{ id: 'a', libelle: 'Tirer le levier', style: 'principal' }, { id: 'menu', libelle: 'Se lever' }] });
    expect(nettoyerEcran('{"t":"ctx","mode":"marche"}')).toEqual({ t: 'ctx', mode: 'marche', titre: '', actions: [] });
    const faux = [
      { t: 'ctx', mode: 'Assis' },
      { t: 'ctx', mode: 'assis', titre: 'x'.repeat(41) },
      { t: 'ctx', mode: 'assis', titre: 3 },
      { t: 'ctx', mode: 'assis', actions: 'a' },
      { t: 'ctx', mode: 'assis', actions: Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, libelle: 'x' })) },
      { t: 'ctx', mode: 'assis', actions: [{ id: 'x'.repeat(21), libelle: 'x' }] },
      { t: 'ctx', mode: 'assis', actions: [{ id: 'a', libelle: '' }] },
      { t: 'ctx', mode: 'assis', actions: [{ id: 'a', libelle: 'x'.repeat(25) }] },
      { t: 'ctx', mode: 'assis', actions: [{ id: 'a', libelle: 'x', style: 'Gras!' }] },
      { t: 'autre' },
    ];
    for (const f of faux) expect(nettoyerEcran(JSON.stringify(f))).toBeNull();
    expect(nettoyerEcran('{cassé')).toBeNull();
  });

  it('le téléphone règle la sensibilité du regard, bornée et arrondie', () => {
    expect(nettoyer('{"t":"r","sens":1.234}')).toEqual({ t: 'r', sens: 1.23 });
    expect(nettoyer('{"t":"r","sens":9}')).toEqual({ t: 'r', sens: 3 });
    expect(nettoyer('{"t":"r","sens":0}')).toEqual({ t: 'r', sens: 0.3 });
    expect(nettoyer('{"t":"r","sens":"x"}')).toBeNull();
  });
});

describe('routes HTTP de la manette', () => {
  const app = createApp({ publicUrl: 'https://site.fr' });

  it('sert le QR d’un code valide, refuse les autres', async () => {
    const ok = await request(app).get('/manette/qr.svg?code=ab2c');
    expect(ok.status).toBe(200);
    expect(ok.type).toBe('image/svg+xml');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect((await request(app).get('/manette/qr.svg?code=nope')).status).toBe(400);
  });

  it('sert la page du téléphone au navigateur et un QR à curl', async () => {
    const page = await request(app).get('/m/AB2C').set('Accept', 'text/html');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Prendre le contrôle');
    const texte = await request(app).get('/m').set('User-Agent', 'curl/8.0');
    expect(texte.type).toBe('text/plain');
    expect(texte.text).toContain('MANETTE');
    expect(texte.text).toMatch(/[█▀▄]{10}/);
  });
});

// ---------- WebSockets réels ----------
let serveur;
let manette;
let clients = [];

function lancer(options) {
  manette = creerManette(options);
  serveur = createServer((_req, res) => res.end('ok'));
  serveur.on('upgrade', (req, socket, tete) => {
    if (!manette.upgrade(req, socket, tete)) socket.destroy();
  });
  return new Promise((r) => serveur.listen(0, '127.0.0.1', () => r(`ws://127.0.0.1:${serveur.address().port}`)));
}

function connecter(url, options) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.messages = [];
    ws.on('message', (d) => ws.messages.push(JSON.parse(String(d))));
    ws.once('open', () => resolve(ws));
    ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.once('error', reject);
    clients.push(ws);
  });
}

async function attendre(condition, delai = 2000) {
  const debut = Date.now();
  while (Date.now() - debut < delai) {
    const r = condition();
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 5));
  }
  throw new Error('délai dépassé');
}

const fermeture = (ws) => new Promise((r) => (ws.readyState === WebSocket.CLOSED ? r() : ws.once('close', (code) => r(code))));

afterEach(async () => {
  for (const ws of clients) ws.terminate();
  clients = [];
  manette?.fermer();
  if (serveur) await new Promise((r) => serveur.close(r));
  serveur = null;
  manette = null;
});

describe('liaison écran ↔ téléphone', () => {
  it('relaie inclinaison, pavé et boutons vers l’écran, et les vibrations vers le téléphone', async () => {
    const base = await lancer();
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    const { code } = await attendre(() => ecran.messages.find((m) => m.t === 'salon'));
    const tel = await connecter(`${base}/manette/ws?role=telephone&code=${code.toLowerCase()}`);
    await attendre(() => tel.messages.find((m) => m.t === 'pret'));
    await attendre(() => ecran.messages.find((m) => m.t === 'telephone' && m.etat === 'connecte'));

    tel.send(JSON.stringify({ t: 'o', a: 10, b: 45, g: -20 }));
    tel.send(JSON.stringify({ t: 'p', x: 0.5, y: 0.5 }));
    tel.send(JSON.stringify({ t: 'b', id: 'a' }));
    tel.send('n’importe quoi');
    await attendre(() => ecran.messages.find((m) => m.t === 'b'));
    expect(ecran.messages.filter((m) => ['o', 'p', 'b'].includes(m.t))).toEqual([
      { t: 'o', a: 10, b: 45, g: -20, n: 1 },
      { t: 'p', x: 0.5, y: 0.5, n: 1 },
      { t: 'b', id: 'a', appui: true, n: 1 },
    ]);

    ecran.send(JSON.stringify({ t: 'v', ms: 5000 }));
    ecran.send(JSON.stringify({ t: 'v', ms: 'beaucoup' }));
    ecran.send('{');
    expect(await attendre(() => tel.messages.find((m) => m.t === 'v'))).toEqual({ t: 'v', ms: 400 });

    tel.close();
    await attendre(() => ecran.messages.find((m) => m.etat === 'parti'));
  });

  it('prévient les téléphones quand l’écran part', async () => {
    const base = await lancer();
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    const { code } = await attendre(() => ecran.messages.find((m) => m.t === 'salon'));
    const tel = await connecter(`${base}/manette/ws?role=telephone&code=${code}`);
    await attendre(() => tel.messages.find((m) => m.t === 'pret'));
    ecran.close();
    await attendre(() => tel.messages.find((m) => m.t === 'fin'));
    await fermeture(tel);
    expect(manette.salons.taille()).toBe(0);
  });

  it('refuse un code inconnu, un code mal formé et un rôle inconnu', async () => {
    const base = await lancer();
    const inconnu = await connecter(`${base}/manette/ws?role=telephone&code=ZZZZ`);
    await attendre(() => inconnu.messages.find((m) => m.raison === 'salon-inconnu'));
    const mal = await connecter(`${base}/manette/ws?role=telephone`);
    await attendre(() => mal.messages.find((m) => m.raison === 'code-invalide'));
    const role = await connecter(`${base}/manette/ws?role=pirate`);
    expect(await fermeture(role)).toBe(1008);
  });

  it('refuse un écran de plus quand tout est plein', async () => {
    const base = await lancer({ salons: creerSalons({ maxSalons: 0 }) });
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    expect(await fermeture(ecran)).toBe(1013);
  });

  it('refuse une page d’un autre site et ignore les autres chemins', async () => {
    const base = await lancer();
    await expect(connecter(`${base}/manette/ws?role=ecran`, { origin: 'https://pirate.example' })).rejects.toThrow('403');
    await expect(connecter(`${base}/autre`)).rejects.toThrow();
  });

  it('coupe un téléphone trop bavard au-delà du débit permis', async () => {
    const base = await lancer({ debitMax: 2 });
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    const { code } = await attendre(() => ecran.messages.find((m) => m.t === 'salon'));
    const tel = await connecter(`${base}/manette/ws?role=telephone&code=${code}`);
    await attendre(() => tel.messages.find((m) => m.t === 'pret'));
    for (let i = 0; i < 10; i++) tel.send(JSON.stringify({ t: 'b', id: 'a' }));
    await new Promise((r) => setTimeout(r, 100));
    expect(ecran.messages.filter((m) => m.t === 'b').length).toBeLessThanOrEqual(2);
  });

  it('coupe les connexions qui ne répondent plus au ping', async () => {
    const base = await lancer({ intervallePing: 30 });
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    await attendre(() => manette.salons.taille() === 1);
    ecran._socket.pause(); // le client ne lit plus rien : il ne répond plus aux pings
    await attendre(() => manette.salons.taille() === 0);
  });
});

describe('serveur complet', () => {
  it('accepte la manette et coupe toute autre demande de WebSocket', async () => {
    const lance = start({ port: 0, host: '127.0.0.1', handleProcessErrors: false });
    await new Promise((r) => lance.server.once('listening', r));
    const base = `ws://127.0.0.1:${lance.server.address().port}`;
    const ecran = await connecter(`${base}/manette/ws?role=ecran`);
    await attendre(() => ecran.messages.find((m) => m.t === 'salon'));
    await expect(connecter(`${base}/ailleurs`)).rejects.toThrow();
    lance.manette.fermer();
    await new Promise((r) => lance.server.close(r));
  });
});
