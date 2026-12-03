// @vitest-environment happy-dom
// Manette côté navigateur : www/manette.js (écran) et www/telephone.js (page /m/<code>),
// avec un faux WebSocket qui enregistre ce qui part et simule ce qui arrive.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inclinaison, lisseur, monterPanneau, ouvrirEcran, urlSocket } from '../www/manette.js';
import { codeDepuisChemin, demanderCapteurs, demarrerTelephone, limiter } from '../www/telephone.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const pageTelephone = readFileSync(path.join(ici, '..', 'www', 'manette.html'), 'utf8')
  .match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replaceAll(/<script[\s\S]*?<\/script>/g, '');

const flush = () => new Promise((r) => setTimeout(r, 0));

class FauxSocket {
  static derniers = [];
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.envoyes = [];
    this.ecouteurs = {};
    FauxSocket.derniers.push(this);
  }
  addEventListener(type, f) {
    (this.ecouteurs[type] ??= []).push(f);
  }
  send(d) {
    this.envoyes.push(JSON.parse(d));
  }
  close() {
    this.readyState = 3;
    this.emettre('close', {});
  }
  emettre(type, ev) {
    for (const f of this.ecouteurs[type] ?? []) f(ev);
  }
  recevoir(m) {
    this.emettre('message', { data: typeof m === 'string' ? m : JSON.stringify(m) });
  }
}

afterEach(() => {
  FauxSocket.derniers = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('manette côté écran', () => {
  it('choisit ws ou wss selon la page', () => {
    expect(urlSocket({ protocol: 'https:', host: 'site.fr' })).toBe('wss://site.fr/manette/ws');
    expect(urlSocket({ protocol: 'http:', host: 'localhost:3000' })).toBe('ws://localhost:3000/manette/ws');
  });

  it('traduit l’orientation en x, y bornés et lisse les secousses', () => {
    expect(inclinaison({ b: 35, g: 0 })).toEqual({ x: 0, y: 0 });
    expect(inclinaison({ b: 200, g: -90 })).toEqual({ x: -1, y: 1 });
    expect(inclinaison()).toEqual({ x: 0, y: -0.875 });
    const lisser = lisseur(0.5);
    expect(lisser({ x: 1, y: -1 })).toEqual({ x: 0.5, y: -0.5 });
    expect(lisser({ x: 1, y: -1 })).toEqual({ x: 0.75, y: -0.75 });
  });

  it('ouvre un salon, suit les téléphones et diffuse leurs gestes en événements', () => {
    const etats = [];
    const evenements = [];
    window.addEventListener('manette', (e) => evenements.push(e.detail));
    const liaison = ouvrirEcran({ url: 'wss://site.fr/manette/ws', WebSocketImpl: FauxSocket, surEtat: (e) => etats.push(e) });
    const ws = FauxSocket.derniers[0];
    expect(ws.url).toBe('wss://site.fr/manette/ws?role=ecran');

    ws.recevoir({ t: 'salon', code: 'AB2C' });
    ws.recevoir({ t: 'telephone', numero: 1, etat: 'connecte' });
    ws.recevoir({ t: 'o', a: 0, b: 75, g: 20, n: 1 });
    ws.recevoir({ t: 'p', x: 0.2, y: -0.4, n: 1 });
    ws.recevoir({ t: 'b', id: 'a', appui: true, n: 1 });
    ws.recevoir({ t: 'inconnu' });
    ws.recevoir('{cassé');
    ws.recevoir({ t: 'telephone', numero: 1, etat: 'parti' });

    expect(liaison.etat.code).toBe('AB2C');
    expect(etats.map((e) => e.type)).toEqual(['salon', 'telephone', 'telephone']);
    expect(etats[2].nombre).toBe(0);
    expect(evenements).toEqual([
      { type: 'inclinaison', numero: 1, x: 0.5, y: 1 },
      { type: 'inclinaison', numero: 1, x: 0.2, y: -0.4 },
      { type: 'bouton', numero: 1, id: 'a', appui: true },
    ]);

    liaison.vibrer();
    liaison.vibrer(120);
    expect(ws.envoyes).toEqual([{ t: 'v', ms: 60 }, { t: 'v', ms: 120 }]);
    liaison.fermer();
    liaison.vibrer();
    expect(ws.envoyes).toHaveLength(2);
    expect(etats.at(-1)).toEqual({ type: 'ferme' });
  });

  it('pose un panneau : bouton, puis QR, adresse et état', () => {
    const element = document.createElement('div');
    document.body.append(element);
    monterPanneau(element, { base: 'https://site.fr', ouvrir: (o) => ouvrirEcran({ ...o, url: 'wss://x', WebSocketImpl: FauxSocket }) });
    const bouton = element.querySelector('.manette-ouvrir');
    bouton.click();
    bouton.click(); // un seul salon, même si on clique deux fois
    expect(FauxSocket.derniers).toHaveLength(1);
    const ws = FauxSocket.derniers[0];

    ws.recevoir({ t: 'salon', code: 'AB2C' });
    expect(element.querySelector('.manette-qr').getAttribute('src')).toBe('/manette/qr.svg?code=AB2C');
    expect(element.querySelector('.manette-qr').alt).toContain('https://site.fr/m/AB2C');
    expect(element.querySelector('.manette-adresse').textContent).toBe('site.fr/m/AB2C · code AB2C');
    expect(element.querySelector('.manette-salon').hidden).toBe(false);
    expect(bouton.hidden).toBe(true);

    ws.recevoir({ t: 'telephone', numero: 1, etat: 'connecte' });
    expect(element.querySelector('.manette-etat').textContent).toContain('inclinez');
    ws.recevoir({ t: 'telephone', numero: 2, etat: 'connecte' });
    expect(element.querySelector('.manette-etat').textContent).toBe('2 téléphones connectés.');
    expect(element.dataset.telephones).toBe('2');
    ws.recevoir({ t: 'telephone', numero: 1, etat: 'parti' });
    ws.recevoir({ t: 'telephone', numero: 2, etat: 'parti' });
    expect(element.querySelector('.manette-etat').textContent).toContain('déconnecté');
    ws.close();
    expect(element.querySelector('.manette-etat').textContent).toContain('Rechargez');
    expect(element.dataset.telephones).toBe('0');
  });
});

describe('manette côté téléphone', () => {
  it('lit le code dans l’adresse', () => {
    expect(codeDepuisChemin('/m/ab2c')).toBe('AB2C');
    expect(codeDepuisChemin('/m/AB2C/')).toBe('AB2C');
    expect(codeDepuisChemin('/m')).toBe('');
    expect(codeDepuisChemin(undefined)).toBe('');
  });

  it('limite la fréquence d’envoi', () => {
    let t = 0;
    const autorise = limiter(10, () => t);
    expect(autorise()).toBe(true);
    t = 50;
    expect(autorise()).toBe(false);
    t = 100;
    expect(autorise()).toBe(true);
  });

  it('demande l’accès au gyroscope seulement quand il le faut', async () => {
    expect(await demanderCapteurs({})).toBe('indisponible');
    expect(await demanderCapteurs({ DeviceOrientationEvent: class {} })).toBe('accorde');
    const ios = (reponse) => ({ DeviceOrientationEvent: { requestPermission: reponse } });
    expect(await demanderCapteurs(ios(async () => 'granted'))).toBe('accorde');
    expect(await demanderCapteurs(ios(async () => 'denied'))).toBe('refuse');
    expect(await demanderCapteurs(ios(async () => { throw new Error('hors geste'); }))).toBe('refuse');
  });

  function fenetreTelephone({ chemin = '/m/AB2C', gyroscope = true } = {}) {
    const vibrations = [];
    const ecouteurs = {};
    const fenetre = {
      location: { pathname: chemin, protocol: 'https:', host: 'site.fr' },
      navigator: { vibrate: (ms) => vibrations.push(ms), wakeLock: { request: () => Promise.resolve() } },
      addEventListener: (type, f) => {
        ecouteurs[type] = f;
      },
    };
    if (gyroscope) fenetre.DeviceOrientationEvent = class {};
    return { fenetre, vibrations, ecouteurs };
  }

  async function rejoindre(options) {
    document.body.innerHTML = pageTelephone;
    const t = fenetreTelephone(options);
    const telephone = demarrerTelephone(document, { fenetre: t.fenetre, WebSocketImpl: FauxSocket });
    document.querySelector('#rejoindre').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    return { ...t, telephone, ws: FauxSocket.derniers[0], etat: () => document.querySelector('#etat').textContent };
  }

  it('se connecte avec le code de l’adresse et envoie l’inclinaison', async () => {
    const t = await rejoindre();
    expect(document.querySelector('#code').value).toBe('AB2C');
    expect(t.ws.url).toBe('wss://site.fr/manette/ws?role=telephone&code=AB2C');
    expect(t.etat()).toBe('Connexion…');

    t.ws.recevoir({ t: 'pret', numero: 1 });
    expect(document.querySelector('#commandes').hidden).toBe(false);
    expect(document.querySelector('#rejoindre').hidden).toBe(true);
    expect(t.etat()).toContain('Inclinez');
    expect(t.vibrations).toEqual([30]);

    vi.spyOn(performance, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1005).mockReturnValueOnce(1100);
    t.ecouteurs.deviceorientation({ alpha: 10, beta: 40, gamma: -5 });
    t.ecouteurs.deviceorientation({ alpha: 11, beta: 41, gamma: -6 }); // trop tôt : ignoré
    t.ecouteurs.deviceorientation({ alpha: null, beta: 42, gamma: null });
    t.ecouteurs.deviceorientation({ beta: null });
    expect(t.ws.envoyes).toEqual([
      { t: 'o', a: 10, b: 40, g: -5 },
      { t: 'o', a: 0, b: 42, g: 0 },
    ]);

    const a = document.querySelector('[data-bouton="a"]');
    a.dispatchEvent(new Event('pointerdown'));
    a.dispatchEvent(new Event('pointerup'));
    expect(t.ws.envoyes.slice(-2)).toEqual([{ t: 'b', id: 'a', appui: true }, { t: 'b', id: 'a', appui: false }]);

    t.ws.recevoir({ t: 'v', ms: 80 });
    t.ws.recevoir('pas du json');
    expect(t.vibrations).toEqual([30, 80]);
    t.ws.recevoir({ t: 'fin' });
    expect(t.etat()).toContain('L’écran s’est fermé');
    t.ws.close();
    expect(document.querySelector('#commandes').hidden).toBe(false);
    expect(document.querySelector('#rejoindre').hidden).toBe(false);
  });

  it('passe au pavé tactile sans gyroscope', async () => {
    const t = await rejoindre({ gyroscope: false });
    t.ws.recevoir({ t: 'pret', numero: 1 });
    const pave = document.querySelector('#pave');
    expect(pave.hidden).toBe(false);
    expect(t.etat()).toContain('pavé');
    pave.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
    const geste = (x, y) => Object.assign(new Event('pointermove'), { clientX: x, clientY: y });
    const gestes = [geste(150, 25), geste(0, 0)]; // créés avant l'horloge truquée (un Event lit l'heure)
    vi.spyOn(performance, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1001);
    for (const e of gestes) pave.dispatchEvent(e); // le second arrive trop tôt : ignoré
    expect(t.ws.envoyes).toEqual([{ t: 'p', x: 0.5, y: -0.5 }]);
  });

  it('explique les refus et les codes mal saisis', async () => {
    const t = await rejoindre();
    t.ws.recevoir({ t: 'erreur', raison: 'salon-inconnu' });
    expect(t.etat()).toContain('aucun écran');
    t.ws.recevoir({ t: 'erreur', raison: 'autre' });
    expect(t.etat()).toBe('Connexion refusée.');
    t.ws.close();
    expect(document.querySelector('#commandes').hidden).toBe(true);

    document.querySelector('#code').value = 'x';
    document.querySelector('#rejoindre').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(t.etat()).toContain('4 caractères');
    expect(FauxSocket.derniers).toHaveLength(1);
    t.telephone.envoyer({ t: 'b', id: 'a' }); // socket fermée : rien ne part
    expect(t.telephone.socket()).toBe(t.ws);
  });
});
