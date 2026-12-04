// @vitest-environment happy-dom
// La page du téléphone-manette (/m/<code>) : deux sticks et des boutons, avec un faux relais.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nettoyer } from '../src/manette/manette.js';
import { EMOTES } from '../www/musee/multi/protocole.js';
import { TEXTES_EMOTES } from '../www/musee/multi/calque.js';
import { brancherPleinEcran, cadencer, codeDepuisChemin, demarrerTelephone, vecteurJoystickTel } from '../www/telephone.js';

const page = readFileSync(path.resolve('www/manette.html'), 'utf8')
  .match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replaceAll(/<script[\s\S]*?<\/script>/g, '');

class FauxRelais {
  static ouverts = [];
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.envoyes = [];
    this.ecouteurs = {};
    FauxRelais.ouverts.push(this);
  }
  addEventListener(type, f) {
    (this.ecouteurs[type] ??= []).push(f);
  }
  send(d) {
    this.envoyes.push(d);
  }
  emettre(type, ev = {}) {
    for (const f of this.ecouteurs[type] ?? []) f(ev);
  }
  recevoir(m) {
    this.emettre('message', { data: typeof m === 'string' ? m : JSON.stringify(m) });
  }
  fermer() {
    this.readyState = 3;
    this.emettre('close');
  }
  messages() {
    return this.envoyes.map((d) => JSON.parse(d));
  }
}

const horloge = { Date, setTimeout: (...a) => setTimeout(...a), clearTimeout: (t) => clearTimeout(t) };

const montes = [];
function monter({ chemin = '/m/AB2C' } = {}) {
  document.body.innerHTML = page;
  const vibrations = [];
  const fenetre = Object.assign(new EventTarget(), { location: { pathname: chemin, protocol: 'https:', host: 'site.fr' }, navigator: { vibrate: (ms) => vibrations.push(ms), wakeLock: { request: () => Promise.resolve() } } });
  const telephone = demarrerTelephone(document, { fenetre, WebSocketImpl: FauxRelais, horloge });
  montes.push(telephone);
  const rejoindre = () => document.querySelector('#rejoindre').dispatchEvent(new Event('submit', { cancelable: true }));
  return { fenetre, vibrations, telephone, rejoindre, etat: () => document.querySelector('#etat').textContent };
}

function connecter(options) {
  const t = monter(options);
  t.rejoindre();
  const relais = FauxRelais.ouverts.at(-1);
  relais.recevoir({ t: 'pret', numero: 1 });
  return { ...t, relais };
}

const geste = (element, type, x, y, pointerId = 1) => element.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId, cancelable: true }));
function montrer(etat) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => etat });
  document.dispatchEvent(new Event('visibilitychange'));
}
function stick(id) {
  const element = document.querySelector(id);
  element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 });
  return element;
}

beforeEach(() => vi.useFakeTimers({ now: 10_000 }));
afterEach(() => {
  for (const telephone of montes.splice(0)) telephone.arreter();
  delete document.visibilityState;
  vi.useRealTimers();
  FauxRelais.ouverts = [];
  document.body.innerHTML = '';
});

describe('la connexion', () => {
  it('lit le code dans l’adresse, rejoint le salon et montre les commandes', () => {
    expect(codeDepuisChemin('/m/ab2c/')).toBe('AB2C');
    expect(codeDepuisChemin(undefined)).toBe('');
    const t = monter();
    expect(document.querySelector('#code').value).toBe('AB2C');
    t.rejoindre();
    const relais = FauxRelais.ouverts[0];
    expect(relais.url).toBe('wss://site.fr/manette/ws?role=telephone&code=AB2C');
    expect(t.etat()).toBe('Connexion…');
    relais.recevoir({ t: 'pret', numero: 1 });
    expect(document.querySelector('#commandes').hidden).toBe(false);
    expect(document.querySelector('#rejoindre').hidden).toBe(true);
    expect(t.etat()).toContain('tu marches');
    relais.recevoir({ t: 'v', ms: 80 });
    relais.recevoir('pas du json');
    expect(t.vibrations).toEqual([30, 80]);
  });

  it('explique les refus, les codes mal saisis et la fin de l’écran', () => {
    const t = connecter();
    t.relais.recevoir({ t: 'erreur', raison: 'salon-inconnu' });
    expect(t.etat()).toContain('aucun écran');
    t.relais.recevoir({ t: 'erreur', raison: 'autre' });
    expect(t.etat()).toBe('Connexion refusée.');
    t.relais.recevoir({ t: 'fin' });
    t.relais.fermer();
    expect(t.etat()).toContain('L’écran s’est fermé');
    expect(document.querySelector('#commandes').hidden).toBe(true);
    expect(document.querySelector('#rejoindre').hidden).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(FauxRelais.ouverts).toHaveLength(1); // rien à reprendre quand l'écran est fermé

    document.querySelector('#code').value = 'x';
    t.rejoindre();
    expect(t.etat()).toContain('4 caractères');
    expect(FauxRelais.ouverts).toHaveLength(1);
    t.telephone.envoyer({ t: 'b', id: 'a' });
    expect(t.relais.envoyes).toEqual([]);
    expect(t.telephone.socket()).toBe(t.relais);
  });

  it('reprend le même code toute seule quand la liaison tombe en pleine visite', () => {
    const t = connecter();
    t.relais.fermer();
    expect(document.querySelector('#commandes').hidden).toBe(true);
    expect(t.etat()).toContain('Liaison coupée');
    vi.advanceTimersByTime(1000);
    expect(FauxRelais.ouverts).toHaveLength(2);
    expect(FauxRelais.ouverts[1].url).toBe(t.relais.url);
    FauxRelais.ouverts[1].recevoir({ t: 'pret', numero: 2 });
    expect(document.querySelector('#commandes').hidden).toBe(false);
    t.relais.recevoir({ t: 'fin' }); // l'ancienne liaison ne commande plus rien
    t.relais.fermer();
    expect(document.querySelector('#commandes').hidden).toBe(false);
  });

  it('attend le retour sur la page pour reprendre, et rallume l’écran', () => {
    const t = connecter();
    let allumages = 0;
    t.fenetre.navigator.wakeLock.request = () => {
      allumages += 1;
      return Promise.reject(new Error('batterie faible'));
    };
    montrer('hidden');
    montrer('visible');
    expect(allumages).toBe(1);
    montrer('hidden');
    t.relais.fermer();
    vi.advanceTimersByTime(5000);
    expect(FauxRelais.ouverts).toHaveLength(1);
    montrer('visible');
    expect(FauxRelais.ouverts).toHaveLength(2);
  });

  it('dit quand la connexion n’aboutit pas, sans insister', () => {
    const t = monter();
    montrer('visible'); // rien à rallumer ni à reprendre avant la première connexion
    t.rejoindre();
    FauxRelais.ouverts[0].fermer();
    expect(t.etat()).toContain('Connexion impossible');
    vi.advanceTimersByTime(5000);
    expect(FauxRelais.ouverts).toHaveLength(1);
  });

  it('prend tout l’écran en jeu, sans jamais demander au téléphone de bouger', () => {
    const t = connecter();
    expect(document.body.classList.contains('en-jeu')).toBe(true);
    t.relais.fermer();
    expect(document.body.classList.contains('en-jeu')).toBe(false);
    const entiere = readFileSync(path.resolve('www/manette.html'), 'utf8') + readFileSync(path.resolve('www/telephone.js'), 'utf8');
    expect(entiere).toContain('@media (orientation: landscape)');
    expect(entiere).not.toMatch(/deviceorientation|DeviceOrientationEvent|devicemotion/i);
  });
});

describe('les deux sticks', () => {
  it('donne un vecteur dans le disque unité, avec un repos au centre', () => {
    expect(vecteurJoystickTel(0, -44, 88)).toEqual({ x: 0, y: -0.5 });
    expect(vecteurJoystickTel(300, 400, 88)).toEqual({ x: 0.6, y: 0.8 });
    expect(vecteurJoystickTel(5, 5, 100)).toEqual({ x: 0, y: 0 });
    expect(vecteurJoystickTel(10, 10, 0)).toEqual({ x: 0.71, y: 0.71 });
  });

  it('marche à gauche, regarde à droite, un doigt par stick', () => {
    const t = connecter();
    const marche = stick('#stick-marche');
    const regard = stick('#stick-regard');
    geste(marche, 'pointerdown', 100, 0, 1);
    geste(regard, 'pointerdown', 200, 100, 2);
    geste(marche, 'pointerdown', 0, 100, 3); // un deuxième doigt sur le même stick est ignoré
    geste(marche, 'pointermove', 0, 100, 3);
    expect(t.relais.messages()).toEqual([{ t: 'j', x: 0, y: -1 }, { t: 'p', x: 1, y: 0 }]);
    expect(marche.style.getPropertyValue('--jy')).toBe('-1');
    for (const d of t.relais.envoyes) expect(nettoyer(d)).not.toBeNull(); // le relais les accepte
  });

  it('revient au repos au relâchement, et le répète une fois', () => {
    const t = connecter();
    const marche = stick('#stick-marche');
    geste(marche, 'pointerdown', 100, 0);
    geste(marche, 'pointerup', 100, 0, 9); // un autre doigt ne relâche rien
    geste(marche, 'pointerup', 100, 0);
    vi.advanceTimersByTime(200);
    expect(t.relais.messages().slice(1)).toEqual([{ t: 'j', x: 0, y: 0 }, { t: 'j', x: 0, y: 0 }]);
    expect(marche.style.getPropertyValue('--jy')).toBe('0');
  });

  it('se pousse aussi avec les flèches du clavier, en diagonale comprise', () => {
    const t = connecter();
    const marche = stick('#stick-marche');
    const touche = (type, key) => {
      const e = new KeyboardEvent(type, { key, cancelable: true });
      marche.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(marche.tagName).toBe('BUTTON'); // il prend la main au clavier sans rien ajouter
    expect(touche('keydown', 'Tab')).toBe(false);
    expect(touche('keydown', 'ArrowUp')).toBe(true);
    touche('keydown', 'ArrowUp'); // répétition de la touche tenue
    vi.advanceTimersByTime(60);
    touche('keydown', 'ArrowRight');
    vi.advanceTimersByTime(60);
    touche('keyup', 'ArrowRight');
    vi.advanceTimersByTime(60);
    touche('keyup', 'ArrowUp');
    touche('keyup', 'ArrowDown'); // jamais enfoncée
    expect(t.relais.messages()).toEqual([
      { t: 'j', x: 0, y: -1 },
      { t: 'j', x: 0.71, y: -0.71 },
      { t: 'j', x: 0, y: -1 },
      { t: 'j', x: 0, y: 0 },
    ]);
    touche('keydown', 'ArrowLeft');
    vi.advanceTimersByTime(60);
    marche.dispatchEvent(new FocusEvent('blur'));
    expect(t.relais.messages().at(-1)).toEqual({ t: 'j', x: 0, y: 0 });
    expect(marche.style.getPropertyValue('--jx')).toBe('0');
  });

  it('lâche les sticks quand la liaison tombe', () => {
    const t = connecter();
    const regard = stick('#stick-regard');
    geste(regard, 'pointerdown', 200, 100);
    t.relais.fermer();
    expect(regard.style.getPropertyValue('--jx')).toBe('0');
  });
});

describe('la cadence des envois', () => {
  it('limite le débit sans jamais perdre la dernière valeur', () => {
    const partis = [];
    const c = cadencer((v) => partis.push(v), { frequence: 20, horloge });
    for (const v of [1, 2, 3]) c.proposer(v);
    expect(partis).toEqual([1]);
    vi.advanceTimersByTime(50);
    expect(partis).toEqual([1, 3]);
    c.proposer(4);
    c.imposer(0);
    vi.advanceTimersByTime(200);
    expect(partis).toEqual([1, 3, 0]);
  });

  it('reste sous la limite du relais avec les deux pouces en mouvement', () => {
    const t = connecter();
    const marche = stick('#stick-marche');
    const regard = stick('#stick-regard');
    geste(marche, 'pointerdown', 100, 0, 1);
    geste(regard, 'pointerdown', 200, 100, 2);
    for (let i = 0; i < 100; i++) {
      vi.advanceTimersByTime(10);
      geste(marche, 'pointermove', 100 + (i % 40), 10, 1);
      geste(regard, 'pointermove', 10, 100 + (i % 40), 2);
    }
    expect(t.relais.envoyes.length).toBeLessThanOrEqual(50);
  });
});

describe('les boutons', () => {
  it('envoie l’appui puis le relâchement', () => {
    const t = connecter();
    const lampe = document.querySelector('[data-bouton="lampe"]');
    geste(lampe, 'pointerdown', 0, 0);
    geste(lampe, 'pointerup', 0, 0);
    expect(t.relais.messages()).toEqual([{ t: 'b', id: 'lampe', appui: true }, { t: 'b', id: 'lampe', appui: false }]);
  });

  it('propose tout ce que la manette doit faire, avec les noms des signes du musée', () => {
    monter();
    const ids = [...document.querySelectorAll('[data-bouton]')].map((b) => b.dataset.bouton);
    expect(ids).toEqual(['lampe', 'a', 'courir', 'signe-1', 'signe-2', 'signe-3', 'signe-4', 'son', 'menu']);
    expect(EMOTES.map((_, i) => document.querySelector(`[data-bouton="signe-${i + 1}"]`).textContent)).toEqual(EMOTES.map((e) => TEXTES_EMOTES[e]));
    for (const id of ids) expect(nettoyer(JSON.stringify({ t: 'b', id, appui: true }))).toEqual({ t: 'b', id, appui: true });
  });

  it('garde « courir » enfoncé jusqu’à ce que le doigt le quitte, sans doublon', () => {
    const t = connecter();
    const courir = document.querySelector('[data-bouton="courir"]');
    geste(courir, 'pointerdown', 0, 0);
    geste(courir, 'pointerdown', 0, 0);
    expect(courir.hasAttribute('data-appui')).toBe(true);
    geste(courir, 'pointerleave', 0, 0);
    geste(courir, 'pointerup', 0, 0);
    expect(t.relais.messages().map((m) => m.appui)).toEqual([true, false]);
    expect(courir.hasAttribute('data-appui')).toBe(false);
  });

  it('se commande aussi au clavier, et lâche tout quand la liaison tombe', () => {
    const t = connecter();
    const a = document.querySelector('[data-bouton="a"]');
    const touche = (type, key) => a.dispatchEvent(new KeyboardEvent(type, { key, cancelable: true }));
    touche('keydown', 'Tab');
    touche('keydown', 'Enter');
    touche('keydown', 'Enter'); // répétition de la touche tenue
    touche('keyup', 'Enter');
    touche('keydown', ' ');
    t.relais.fermer();
    expect(t.relais.messages().map((m) => m.appui)).toEqual([true, false, true]);
    expect(a.hasAttribute('data-appui')).toBe(false);
  });

  it('ne laisse rien enfoncé quand la page se cache ou perd la main', () => {
    const t = connecter();
    const marche = stick('#stick-marche');
    const courir = document.querySelector('[data-bouton="courir"]');
    geste(marche, 'pointerdown', 100, 0);
    geste(courir, 'pointerdown', 0, 0);
    montrer('visible'); // revenir sur la page ne lâche rien
    expect(t.relais.envoyes).toHaveLength(2);
    montrer('hidden');
    expect(t.relais.messages().slice(2)).toEqual([{ t: 'j', x: 0, y: 0 }, { t: 'b', id: 'courir', appui: false }]);
    geste(courir, 'pointerdown', 0, 0);
    t.fenetre.dispatchEvent(new Event('blur'));
    expect(t.relais.messages().at(-1)).toEqual({ t: 'b', id: 'courir', appui: false });
    const a = document.querySelector('[data-bouton="a"]');
    a.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    a.dispatchEvent(new FocusEvent('blur'));
    expect(t.relais.messages().at(-1)).toEqual({ t: 'b', id: 'a', appui: false });
  });

  it('n’ouvre pas le menu du téléphone sur un appui long', () => {
    connecter();
    const appui = new Event('contextmenu', { bubbles: true, cancelable: true });
    document.querySelector('[data-bouton="courir"]').dispatchEvent(appui);
    expect(appui.defaultPrevented).toBe(true);
  });
});

describe('le confort de la manette', () => {
  it('répond sous le pouce à chaque appui, pas au relâchement', () => {
    const { vibrations } = connecter();
    vibrations.length = 0;
    const lampe = document.querySelector('[data-bouton="lampe"]');
    lampe.dispatchEvent(new Event('pointerdown'));
    lampe.dispatchEvent(new Event('pointerup'));
    expect(vibrations).toEqual([12]);
  });

  it('passe en plein écran et en sort, et suit l’état du navigateur', async () => {
    let plein = null;
    const racine = document.documentElement;
    racine.requestFullscreen = vi.fn(() => Promise.reject(new Error('refusé')));
    document.exitFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => plein });
    try {
      connecter();
      const bouton = document.querySelector('#plein-ecran');
      expect(bouton.hidden).toBe(false);
      bouton.click();
      expect(racine.requestFullscreen).toHaveBeenCalledWith({ navigationUI: 'hide' });
      plein = racine;
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(bouton.getAttribute('aria-pressed')).toBe('true');
      bouton.click();
      expect(document.exitFullscreen).toHaveBeenCalled();
      await Promise.resolve();
    } finally {
      delete racine.requestFullscreen;
      delete document.exitFullscreen;
      delete document.fullscreenElement;
    }
  });

  it('cache le bouton là où le plein écran n’existe pas', () => {
    document.body.innerHTML = page;
    const bouton = document.querySelector('#plein-ecran');
    brancherPleinEcran(bouton, { documentElement: {} })();
    brancherPleinEcran(null, document)();
    expect(bouton.hidden).toBe(true);
  });
});
