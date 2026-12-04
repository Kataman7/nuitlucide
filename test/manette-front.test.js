// @vitest-environment happy-dom
// Manette côté navigateur : www/manette.js (écran) ; la page du téléphone a ses propres tests (telephone.test.js),
// avec un faux WebSocket qui enregistre ce qui part et simule ce qui arrive.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inclinaison, lisseur, monterPanneau, ouvrirEcran, urlSocket } from '../www/manette.js';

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
    ws.recevoir({ t: 'aller', oeuvre: 'tuile-mer-2034', n: 1 });
    ws.recevoir({ t: 'r', sens: 1.5, n: 1 });
    ws.recevoir({ t: 'inconnu' });
    ws.recevoir('{cassé');
    ws.recevoir({ t: 'telephone', numero: 1, etat: 'parti' });

    expect(liaison.etat.code).toBe('AB2C');
    expect(etats.map((e) => e.type)).toEqual(['salon', 'telephone', 'telephone']);
    expect(etats[2].nombre).toBe(0);
    // l'orientation du téléphone (« o ») n'agit plus : seul le stick droit (« p ») tourne le regard
    expect(evenements).toEqual([
      { type: 'inclinaison', numero: 1, x: 0.2, y: -0.4 },
      { type: 'bouton', numero: 1, id: 'a', appui: true },
      { type: 'aller', numero: 1, oeuvre: 'tuile-mer-2034' },
      { type: 'sensibilite', numero: 1, sens: 1.5 },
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
    expect(element.querySelector('.manette-etat').textContent).toContain('à toi de jouer');
    ws.recevoir({ t: 'telephone', numero: 2, etat: 'connecte' });
    expect(element.querySelector('.manette-etat').textContent).toBe('2 téléphones connectés.');
    // un souvenir réveillé fait vibrer les téléphones
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'x' } }));
    expect(ws.envoyes.at(-1)).toEqual({ t: 'v', ms: 80 });
    // le jeu choisit la manette affichée sur le téléphone
    document.dispatchEvent(new CustomEvent('manette-contexte', { detail: { mode: 'assis', titre: 'Banc', actions: [{ id: 'menu', libelle: 'Se lever' }] } }));
    expect(ws.envoyes.at(-1)).toEqual({ t: 'ctx', mode: 'assis', titre: 'Banc', actions: [{ id: 'menu', libelle: 'Se lever' }] });
    expect(element.dataset.telephones).toBe('2');
    ws.recevoir({ t: 'telephone', numero: 1, etat: 'parti' });
    ws.recevoir({ t: 'telephone', numero: 2, etat: 'parti' });
    expect(element.querySelector('.manette-etat').textContent).toContain('déconnecté');
    ws.close();
    expect(element.querySelector('.manette-etat').textContent).toContain('Recharge la page');
    expect(element.dataset.telephones).toBe('0');
  });
});
