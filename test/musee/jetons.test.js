// @vitest-environment happy-dom
// La caisse des jetons (www/jetons.js) : départ, gains, dépenses, album, garantie.
import { afterEach, describe, expect, it } from 'vitest';
import { CLE, creerCaisse, ecouterReveils, HISTORIQUE_MAX, JETONS_DEPART } from '../../www/jetons.js';

afterEach(() => localStorage.clear());

describe('la caisse', () => {
  it('offre trois jetons au départ et les garde entre deux pages', () => {
    const c = creerCaisse();
    expect(c.jetons).toBe(JETONS_DEPART);
    c.ajouter(2);
    expect(creerCaisse().jetons).toBe(JETONS_DEPART + 2);
  });

  it('ne dépense pas un jeton qu’on n’a pas', () => {
    const c = creerCaisse();
    for (let i = 0; i < JETONS_DEPART; i += 1) expect(c.depenser()).toBe(true);
    expect(c.depenser()).toBe(false);
    expect(c.jetons).toBe(0);
  });

  it('donne un jeton par souvenir réveillé, une seule fois par œuvre', () => {
    const c = creerCaisse();
    expect(c.reveil('a')).toBe(true);
    expect(c.reveil('a')).toBe(false);
    expect(c.reveil(undefined)).toBe(false);
    expect(c.jetons).toBe(JETONS_DEPART + 1);
    expect(c.reveilles).toEqual(['a']);
  });

  it('range les tirages dans l’album et compte les tirages sans légendaire', () => {
    const c = creerCaisse();
    expect(c.collecter('x')).toBe(true);
    expect(c.collecter('x')).toBe(false);
    expect(c.sansLegendaire).toBe(2);
    c.collecter('y', true);
    expect(c.sansLegendaire).toBe(0);
    expect(c.album).toEqual(['x', 'y']);
  });

  it('repart de zéro si le stockage est illisible', () => {
    localStorage.setItem(CLE, '{pas du json');
    expect(creerCaisse().jetons).toBe(JETONS_DEPART);
    localStorage.setItem(CLE, JSON.stringify({ jetons: 'beaucoup', album: 'non' }));
    expect(creerCaisse().album).toEqual([]);
  });

  it('tient en mémoire quand le stockage est bloqué', () => {
    const bloque = { getItem: () => null, setItem: () => { throw new Error('bloqué'); } };
    const c = creerCaisse(bloque);
    c.ajouter(1);
    expect(c.jetons).toBe(JETONS_DEPART + 1);
  });
});

describe('la monnaie du jeu', () => {
  it('mise plusieurs jetons d’un coup, ou rien si le solde ne suffit pas', () => {
    const c = creerCaisse();
    expect(c.miser(2, 'blackjack')).toBe(true);
    expect(c.solde).toBe(JETONS_DEPART - 2);
    expect(c.miser(5)).toBe(false);
    expect(c.miser(0)).toBe(false);
    expect(c.miser(1.5)).toBe(false);
    expect(c.solde).toBe(JETONS_DEPART - 2);
  });

  it('gagne des jetons avec un motif, et ignore un gain qui n’est pas un entier positif', () => {
    const c = creerCaisse();
    expect(c.gagner(3, 'trois contre deux')).toBe(JETONS_DEPART + 3);
    expect(c.gagner(-4)).toBe(JETONS_DEPART + 3);
    expect(c.ajouter(0)).toBe(JETONS_DEPART + 3);
  });

  it('tient l’historique des mouvements, borné aux plus récents', () => {
    const c = creerCaisse();
    c.reveil('a');
    c.miser(2, 'poker');
    c.depenser();
    expect(c.historique).toEqual([{ n: 1, motif: 'réveil' }, { n: -2, motif: 'poker' }, { n: -1, motif: 'tirage' }]);
    for (let i = 0; i < HISTORIQUE_MAX + 5; i += 1) c.gagner(1);
    expect(c.historique).toHaveLength(HISTORIQUE_MAX);
    expect(creerCaisse().historique).toHaveLength(HISTORIQUE_MAX);
  });

  it('donne un jeton par luciole retrouvée, une seule fois par édition', () => {
    const c = creerCaisse();
    expect(c.luciole(2016)).toBe(true);
    expect(c.luciole('2016')).toBe(false);
    expect(c.luciole('pas une année')).toBe(false);
    expect(c.luciole(undefined)).toBe(false);
    expect(c.lucioles).toEqual(['2016']);
    expect(c.solde).toBe(JETONS_DEPART + 1);
  });

  it('prévient ses abonnés à chaque changement, puis les oublie', () => {
    const c = creerCaisse();
    const vus = [];
    const arreter = c.ecouter((n) => vus.push(n));
    c.gagner(1);
    c.miser(2);
    c.reveil('x');
    c.collecter('x');
    arreter();
    c.gagner(1);
    expect(vus).toEqual([JETONS_DEPART + 1, JETONS_DEPART - 1, JETONS_DEPART, JETONS_DEPART]);
  });

  it('suit un autre onglet qui dépense ou gagne des jetons', () => {
    const fenetre = new EventTarget();
    const c = creerCaisse(localStorage, { fenetre });
    const vus = [];
    const arreter = c.ecouter((n) => vus.push(n));
    creerCaisse(localStorage, { fenetre: null }).gagner(4);
    fenetre.dispatchEvent(Object.assign(new Event('storage'), { key: 'autre' }));
    fenetre.dispatchEvent(Object.assign(new Event('storage'), { key: CLE }));
    expect(vus).toEqual([JETONS_DEPART + 4]);
    expect(c.solde).toBe(JETONS_DEPART + 4);
    arreter();
    creerCaisse(localStorage, { fenetre: null }).gagner(1);
    fenetre.dispatchEvent(Object.assign(new Event('storage'), { key: CLE }));
    expect(vus).toHaveLength(1);
  });
});

describe('les réveils rapportent des jetons', () => {
  it('écoute souvenir-reveille et prévient quand un jeton tombe', () => {
    const cible = new EventTarget();
    const c = creerCaisse();
    const gains = [];
    const arreter = ecouterReveils(cible, c, (n) => gains.push(n));
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));
    expect(gains).toEqual([JETONS_DEPART + 1]);
    arreter();
    cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'b' } }));
    expect(c.jetons).toBe(JETONS_DEPART + 1);
  });

  it('fonctionne avec ses valeurs par défaut', () => {
    const arreter = ecouterReveils();
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'z' } }));
    expect(creerCaisse().jetons).toBe(JETONS_DEPART + 1);
    arreter();
  });
});
