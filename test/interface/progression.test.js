// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLE, creerProgression, DUREE_MAX, lireVisite, monterReprise, PERIODE, vautReprise } from '../../www/musee/interface/progression.js';
import { creerInterface } from '../../www/musee/interface/interface.js';

const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const suiviFactice = () => ({ zone: 'sante', visitees: new Set(['hall', 'sante']), reveillees: new Set(['a']) });
const gardee = (extra = {}) => JSON.stringify({ v: 1, quand: 1000, x: -8, z: -15, cap: 1.2, zone: 'sante', visitees: ['hall', 'sante'], reveillees: ['a', 'b'], ...extra });

describe('la visite gardée', () => {
  it('relit une visite valide, refuse une visite abîmée ou trop vieille', () => {
    const v = lireVisite(memoire({ [CLE]: gardee() }), 2000);
    expect(v).toMatchObject({ x: -8, z: -15, cap: 1.2, zone: 'sante', reveillees: ['a', 'b'] });
    expect(lireVisite(memoire({ [CLE]: gardee() }), 1000 + DUREE_MAX + 1)).toBeNull();
    expect(lireVisite(memoire({ [CLE]: gardee({ v: 9 }) }), 2000)).toBeNull();
    expect(lireVisite(memoire({ [CLE]: gardee({ x: 'loin' }) }), 2000)).toBeNull();
    expect(lireVisite(memoire({ [CLE]: '{abîmé' }), 2000)).toBeNull();
    expect(lireVisite(memoire(), 2000)).toBeNull();
    const nettoyee = lireVisite(memoire({ [CLE]: gardee({ cap: null, zone: 4, visitees: 'non', reveillees: ['ok', 3] }) }), 2000);
    expect(nettoyee).toMatchObject({ cap: 0, zone: null, visitees: [], reveillees: ['ok'] });
  });

  it('ne propose de reprendre qu’une vraie visite', () => {
    expect(vautReprise(null)).toBe(false);
    expect(vautReprise({ reveillees: [], visitees: ['hall'] })).toBe(false);
    expect(vautReprise({ reveillees: [], visitees: ['hall', 'galerie'] })).toBe(true);
    expect(vautReprise({ reveillees: ['a'], visitees: [] })).toBe(true);
  });

  it('écrit toutes les 5 s si l’on a bougé, garde la place debout quand on est assis', () => {
    const stockage = memoire();
    const p = creerProgression({ stockage, suivi: suiviFactice(), maintenant: () => 42 });
    expect(p.maj(1, 1, 2, 0.5)).toBe(false);
    expect(p.maj(PERIODE, 1, 2, 0.5)).toBe(true);
    expect(JSON.parse(stockage.getItem(CLE))).toMatchObject({ x: 1, z: 2, cap: 0.5, quand: 42, zone: 'sante', reveillees: ['a'] });
    // rien de neuf : rien d'écrit
    expect(p.maj(PERIODE, 1.1, 2, 0.5)).toBe(false);
    // assis à la machine : la place reste celle d'avant
    expect(p.maj(PERIODE, 9, 9, 0, true)).toBe(false);
    p.suspendre(true);
    expect(p.maj(PERIODE, 5, 5, 0)).toBe(false);
    p.suspendre(false);
    expect(p.ecrire()).toBe(true);
    p.effacer();
    expect(stockage.getItem(CLE)).toBeNull();
    const bloque = creerProgression({ stockage: { setItem: () => { throw new Error('plein'); }, removeItem: () => { throw new Error('bloqué'); } }, suivi: suiviFactice() });
    expect(bloque.ecrire()).toBe(false);
    bloque.maj(0, 1, 1, 0);
    expect(bloque.ecrire()).toBe(false);
    bloque.effacer();
  });
});

describe('la question « Reprendre ta visite ? »', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  const visite = { x: -8, z: -15, cap: 1, zone: 'sante', visitees: ['hall', 'sante'], reveillees: ['a', 'b'] };

  it('dit où l’on était et combien de souvenirs, puis reprend', () => {
    document.exitPointerLock = vi.fn();
    Object.defineProperty(document, 'pointerLockElement', { value: document.body, configurable: true });
    const surReprendre = vi.fn();
    const r = monterReprise({ doc: document, visite, nomDe: () => 'Santé', surReprendre });
    Object.defineProperty(document, 'pointerLockElement', { value: null, configurable: true });
    expect(document.exitPointerLock).toHaveBeenCalled();
    expect(r.dialogue.querySelector('.nl-reprise-texte').textContent).toContain('« Santé », avec 2 souvenirs réveillés');
    r.dialogue.querySelector('[data-reprendre]').click();
    r.dialogue.querySelector('[data-reprendre]').click();
    expect(surReprendre).toHaveBeenCalledTimes(1);
    expect(r.repondu).toBe(true);
    expect(document.querySelector('.nl-reprise')).toBeNull();
  });

  it('Nouvelle visite, ou Échap, gardent la visite neuve', () => {
    const surNouvelle = vi.fn();
    const r = monterReprise({ doc: document, visite: { ...visite, zone: null, reveillees: ['a'] }, surNouvelle });
    expect(r.dialogue.querySelector('.nl-reprise-texte').textContent).toContain('Ta visite t’attend, avec 1 souvenir réveillé.');
    r.dialogue.dispatchEvent(new Event('cancel'));
    expect(surNouvelle).toHaveBeenCalledTimes(1);
    const r2 = monterReprise({ doc: document, visite, surNouvelle });
    r2.dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    r2.dialogue.querySelector('[data-nouvelle]').click();
    expect(surNouvelle).toHaveBeenCalledTimes(2);
  });

  it('se replie sans <dialog> natif', () => {
    const d = document.createElement('dialog');
    const creer = document.createElement.bind(document);
    const doc = Object.create(document, {
      createElement: { value: (t) => (t === 'dialog' ? Object.assign(d, { showModal: undefined, close: undefined }) : creer(t)) },
      body: { value: document.body },
      pointerLockElement: { value: null },
    });
    const r = monterReprise({ doc, visite });
    expect(r.dialogue.hasAttribute('open')).toBe(true);
    r.dialogue.querySelector('[data-nouvelle]').click();
    expect(r.repondu).toBe(true);
  });
});

describe('la reprise dans le module', () => {
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = '<div id="voile"></div><canvas id="scene"></canvas><div class="calque-modules"></div>';
  });

  it('propose la visite gardée au lever du rideau, et la reprend', () => {
    const stockage = memoire({ [CLE]: gardee({ quand: Date.now() }), 'nl-didacticiel': '1' });
    const aller = vi.fn();
    const restaurer = vi.fn();
    const ctx = { ui: document.querySelector('.calque-modules'), joueur: { position: { x: 0, z: 5 }, cap: 0 }, aller, reveil: { restaurer } };
    const i = creerInterface({ doc: document, fenetre: window, stockage });
    i.monter(ctx);
    i.surImage(PERIODE + 1, ctx);
    // pas encore répondu : la visite d'avant n'est pas écrasée
    expect(JSON.parse(stockage.getItem(CLE)).x).toBe(-8);
    expect(i.reprise).toBeNull();
    document.querySelector('#voile').classList.add('leve');
    i.surImage(0.1, ctx);
    expect(i.reprise).not.toBeNull();
    document.querySelector('[data-reprendre]').click();
    expect(aller).toHaveBeenCalledWith({ x: -8, z: -15, yaw: 1.2 });
    expect(restaurer).toHaveBeenCalledWith(['a', 'b']);
    expect([...i.suivi.reveillees]).toEqual(['a', 'b']);
    i.demonter();
  });

  it('Nouvelle visite efface l’ancienne ; une visite sans intérêt n’est pas proposée', () => {
    const stockage = memoire({ [CLE]: gardee({ quand: Date.now() }) });
    const ctx = { joueur: { position: { x: 0, z: 5 }, cap: 0 } };
    const i = creerInterface({ doc: document, fenetre: window, stockage });
    i.monter(ctx);
    document.querySelector('#voile').classList.add('leve');
    i.surImage(0.1, ctx);
    document.querySelector('[data-nouvelle]').click();
    expect(stockage.getItem(CLE)).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(stockage.getItem(CLE)).x).toBe(0);
    i.demonter();
    const vide = memoire({ [CLE]: gardee({ quand: Date.now(), visitees: ['hall'], reveillees: [] }) });
    const j = creerInterface({ doc: document, fenetre: window, stockage: vide });
    j.monter(ctx);
    j.surImage(0.1, ctx);
    expect(j.reprise).toBeNull();
    j.demonter();
  });
});
