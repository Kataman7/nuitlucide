// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AIDE, creerModuleCasino, debloquerPar, importerSucces, NOM, orientation, URL_SUCCES } from '../../www/musee/casino/casino.js';
import { chargerStyle, creerInterface, pluriel, typo, URL_STYLE } from '../../www/musee/casino/interface.js';
import { courseLevier, DUREE_JACKPOT, eclatJackpot, ECLAT } from '../../www/musee/casino/jeuMachines.js';
import { gagnerDans, ligneEtat, miserDans, valeurPile } from '../../www/musee/casino/jeuTable.js';
import { caisseMemoire, fauxCtx, fauxWS, MUSEE } from './aides.js';

const tourner = (c, secondes, pas = 0.1) => {
  for (let t = 0; t < secondes; t += pas) c.maj(pas);
};
const boutons = (ctx) => [...ctx.ui.querySelectorAll('.casino-action')].map((b) => b.dataset.action);

async function monter({ hasard = () => 0.5, caisse = caisseMemoire(10), ...options } = {}) {
  const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, demanderGuide: async () => ({ reponse: 'Un beau souvenir. Source : https://exemple.fr/x' }), hasard, reseau: false, style: null, ...options });
  const ctx = { ...fauxCtx(THREE, document), jetons: caisse };
  const c = await module.monter(ctx);
  return { module, ctx, c, caisse };
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('le module casino', () => {
  it('se branche : nom, salle dans la scène, neuf invitations à s’asseoir', async () => {
    const { module, ctx, c } = await monter();
    expect(module.nom).toBe(NOM);
    expect(module.zone).toBe('casino');
    expect(ctx.scene.getObjectByName('casino-salle')).toBeTruthy();
    expect(ctx.interactionsFaites).toHaveLength(9);
    expect(ctx.interactionsFaites[0]).toMatchObject({ id: 'casino-machine-1', libelle: expect.stringMatching(/asseoir/) });
    expect(module.etat).toBe(c);
    expect(module.surImage(0.016)).toBe(false);
    module.demonter();
    expect(ctx.scene.children).toHaveLength(0);
    expect(ctx.interactionsFaites).toHaveLength(0);
    expect(module.surImage(0.016)).toBe(false);
  });
  it('se pose dans la zone donnée par le moteur', async () => {
    const { c } = await monter({});
    expect(c.repere.angle).toBe(0);
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => { throw new Error('hors ligne'); }, reseau: false, style: null });
    const ctx = { ...fauxCtx(THREE, document), plan: { zone: { x0: -37, x1: -17, z0: -60, z1: -46, porte: { x: -17, z: -53 } } } };
    const d = await module.monter(ctx);
    expect(d.repere.cx).toBe(-27);
    expect(d.groupe.rotation.y).toBeCloseTo(Math.PI / 2);
    module.demonter();
  });
});

describe('les machines à sous', () => {
  it('s’asseoir, tirer le levier : les rouleaux tournent puis s’arrêtent sur une œuvre', async () => {
    const { ctx, c, caisse } = await monter();
    ctx.interactionsFaites[0].action();
    expect(ctx.assises[0].position.y).toBeGreaterThan(1);
    expect(c.assis).toEqual({ type: 'machine', i: 0 });
    // l'aide affichée suit la typographie française (insécable avant les deux-points)
    expect(ctx.ui.querySelector('.casino-aide').textContent).toBe(typo(AIDE.machine));
    expect(ctx.ui.querySelector('.casino-aide').textContent).toContain('Entrée\u00a0:');
    expect(boutons(ctx)).toEqual(['moins', 'tirer', 'plus']);
    // un second geste pendant qu'on est assis ne rassoit pas
    c.asseoirTable(0);
    expect(c.assis.type).toBe('machine');
    expect(c.agir('interagir')).toBe(true);
    expect(caisse.jetons).toBe(9);
    expect(ctx.ui.querySelector('.casino-message').textContent).toBe('Rien ne va plus.');
    // pendant que ça tourne, le levier ne se relance pas
    expect(c.machines.lancer()).toBe(false);
    tourner(c, 3);
    expect(ctx.mouvements).toBeGreaterThan(5);
    expect(caisse.album).toHaveLength(1);
    expect(ctx.ui.querySelector('.casino-oeuvre').textContent).toMatch(/^Œuvre/);
    await vi.waitFor(() => expect(ctx.ui.querySelector('.casino-commentaire').textContent).toBe('Un beau souvenir.'));
    expect(ctx.ui.querySelector('.casino-lien').getAttribute('href')).toMatch(/^\/musee\/#oeuvre-/);
    ctx.assises[0].surQuitter();
    expect(c.assis).toBeNull();
    expect(ctx.ui.querySelector('.casino-panneau').hidden).toBe(true);
    c.lever();
  });
  it('jackpot : une légendaire allume la machine, sans flash si le visiteur le demande', async () => {
    const debloques = [];
    const { ctx, c, caisse } = await monter({ hasard: () => 0.97, demanderGuide: async () => ({}), debloquer: (id) => debloques.push(id) });
    c.asseoirMachine(2);
    c.agir('valider');
    tourner(c, 3);
    expect(c.machines.etat(2).jackpot).toBeGreaterThanOrEqual(0);
    expect(caisse.jetons).toBe(9 + 3);
    expect(debloques).toEqual(['jackpot']);
    // le succès débloqué s'annonce au panneau
    document.dispatchEvent(new CustomEvent('succes-debloque', { detail: { id: 'jackpot', titre: 'Jackpot', jetons: 2 } }));
    expect(ctx.ui.querySelector('.casino-message').textContent).toBe('Succès «\u00a0Jackpot\u00a0»\u00a0: +2 jetons.');
    expect(ctx.ui.querySelector('.casino-resultat').dataset.rarete).toBe('Jackpot, légendaire');
    await vi.waitFor(() => expect(ctx.ui.querySelector('.casino-source').textContent).toMatch(/écrit à l’avance/));
    tourner(c, DUREE_JACKPOT + 0.5);
    expect(c.machines.etat(2).jackpot).toBe(-1);
    expect(eclatJackpot(0.3, true)).toBe(ECLAT.jackpot);
    expect(eclatJackpot(0)).toBeCloseTo(1);
    expect(courseLevier(0)).toBe(0);
    expect(courseLevier(0.175)).toBeCloseTo(1);
    expect(courseLevier(9)).toBe(0);
  });
  it('sans jeton, la machine dit comment en gagner', async () => {
    const { ctx, c } = await monter({ caisse: caisseMemoire(0) });
    c.asseoirMachine(1);
    expect(ctx.ui.querySelector('.casino-action[data-action="tirer"]').disabled).toBe(true);
    expect(c.machines.lancer()).toBe(false);
    expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/Réveille un souvenir/);
  });
  it('le guide qui ne répond pas : commentaire écrit à l’avance', async () => {
    const { ctx, c } = await monter({ demanderGuide: async () => { throw new Error('503'); } });
    c.asseoirMachine(0);
    c.agir('interagir');
    tourner(c, 3);
    await vi.waitFor(() => expect(ctx.ui.querySelector('.casino-source').textContent).toMatch(/dort/));
  });
});

describe('la table de blackjack', () => {
  it('s’asseoir, miser, jouer, demander conseil, rejouer', async () => {
    const { ctx, c, caisse } = await monter();
    ctx.interactionsFaites[5].action();
    expect(c.assis).toEqual({ type: 'table', i: 1 });
    expect(ctx.ui.querySelector('.casino-sous-titres').textContent).toMatch(/Bienvenue/);
    expect(boutons(ctx)).toEqual(['miser-1', 'miser-2', 'miser-5', 'miser-10']);
    c.agir('droite');
    c.agir('gauche');
    c.agir('bas');
    c.agir('haut');
    expect(c.agir('rien')).toBe(true);
    c.table.choisir('miser-2');
    c.maj(0.1);
    expect(caisse.jetons).toBe(8);
    tourner(c, 1.5);
    const vue = c.table.vue;
    expect(vue.places[1].cartes).toHaveLength(2);
    if (vue.phase === 'jeu') {
      c.table.choisir('conseil');
      expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/^Avec \d+/);
      expect(boutons(ctx)).toContain('rester');
      c.table.choisir('rester');
    }
    tourner(c, 6);
    expect(c.table.vue.phase).toBe('reglement');
    expect(boutons(ctx)).toEqual(['rejouer', 'changer']);
    c.table.choisir('changer');
    expect(boutons(ctx)).toEqual(['miser-1', 'miser-2', 'miser-5', 'miser-10']);
    c.table.choisir('rejouer');
    tourner(c, 1);
    expect(c.table.vue.manche).toBe(2);
    c.lever();
    expect(c.table.place).toBe(-1);
    // le croupier parle moins : « Au revoir » se tait, le panneau se ferme
    expect(ctx.ui.querySelector('.casino-panneau').hidden).toBe(true);
  });
  it('sans assez de jetons, le croupier le dit et rien n’est misé', async () => {
    const { ctx, c, caisse } = await monter({ caisse: caisseMemoire(1) });
    c.asseoirTable(0);
    c.table.choisir('miser-5');
    expect(caisse.jetons).toBe(1);
    c.maj(0.1);
    expect(ctx.ui.querySelector('.casino-sous-titres').textContent).toMatch(/Plus de jetons/);
  });
  it('au clavier : flèches pour choisir, Entrée pour valider', async () => {
    const { ctx, c } = await monter();
    c.asseoirTable(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(ctx.ui.querySelector('.casino-action.choisi').dataset.action).toBe('miser-2');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    c.maj(0.1);
    expect(c.table.vue.places[0].mise).toBeGreaterThan(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  });
  it('« Aller voir l’œuvre » relève le visiteur', async () => {
    const { ctx, c } = await monter();
    c.asseoirMachine(0);
    window.dispatchEvent(new Event('hashchange'));
    expect(c.assis).toBeNull();
    expect(ctx.assises).toContain('libere');
  });
  it('à plusieurs : le serveur donne une place, le visiteur y est déplacé', async () => {
    const WS = fauxWS();
    const { ctx, c } = await monter({ reseau: true, WS });
    c.asseoirTable(0);
    expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/cherche/);
    WS.instances[0].recevoir({ t: 'bienvenue', n: 3, nom: 'Luciole' });
    c.maj(0.1);
    expect(c.assis.i).toBe(2);
    expect(ctx.assises).toHaveLength(2);
    // le moteur a relevé puis rassis le visiteur : la table reste ouverte, la connexion aussi
    expect(ctx.ui.querySelector('.casino-panneau').hidden).toBe(false);
    expect(WS.instances[0].readyState).toBe(1);
    expect(c.table.place).toBe(2);
    WS.instances[0].recevoir({ t: 'etat', phase: 'mises', places: [{ n: 3, mise: 0, cartes: [], statut: 'attend' }] });
    c.maj(0.1);
    c.table.choisir('miser-1');
    expect(WS.instances[0].envoyes.at(-1)).toEqual({ t: 'miser', m: 1 });
    // la table se ferme : on rejoue seul contre le croupier
    WS.instances[0].onclose();
    c.maj(0.1);
    expect(c.table.source.solo).toBe(true);
    expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/seul/);
  });
});

describe('le carnet de succès', () => {
  it('débloque par le carnet chargé à la demande ; sans carnet, rend false sans erreur', async () => {
    const debloques = [];
    const carnet = { succes: { debloquer: (id) => debloques.push(id) > 0 } };
    expect(await debloquerPar(async (url) => (url === URL_SUCCES ? carnet : null))('blackjack')).toBe(true);
    expect(debloques).toEqual(['blackjack']);
    expect(await debloquerPar(async () => ({}))('jackpot')).toBe(false);
    expect(await debloquerPar(() => { throw new Error('absent'); })('jackpot')).toBe(false);
    // le vrai chargeur : le carnet n'existe pas pour les tests, l'échec est silencieux
    expect(await debloquerPar(importerSucces)('jackpot')).toBe(false);
  });
  it('sans carnet (fichier absent), débloquer ne casse rien ; debout, un succès n’est pas annoncé', async () => {
    const { ctx, c } = await monter({ debloquer: undefined });
    c.asseoirMachine(0);
    c.lever();
    document.dispatchEvent(new CustomEvent('succes-debloque', { detail: { titre: 'X', jetons: 1 } }));
    expect(ctx.ui.querySelector('.casino-message').textContent).toBe('');
    document.dispatchEvent(new CustomEvent('succes-debloque', { detail: null }));
  });
});

describe('la typographie française des textes affichés', () => {
  it('insécable avant « : ; ! ? », à l’intérieur des guillemets, sans toucher aux adresses ni aux heures', () => {
    const n = '\u00a0';
    expect(typo('Commune : Le pavé')).toBe(`Commune${n}: Le pavé`);
    expect(typo('Carte ?')).toBe(`Carte${n}?`);
    expect(typo('Vingt et un !')).toBe(`Vingt et un${n}!`);
    expect(typo('Rien ; fin')).toBe(`Rien${n}; fin`);
    expect(typo('Succès « Jackpot » : +2')).toBe(`Succès «${n}Jackpot${n}»${n}: +2`);
    expect(typo('Pot: 3')).toBe(`Pot${n}: 3`);
    expect(typo('https://nuitlucide.fr/musee/')).toBe('https://nuitlucide.fr/musee/');
    expect(typo('ouvert de 16:39 à 8:01')).toBe('ouvert de 16:39 à 8:01');
    expect(typo('?début')).toBe('?début');
    expect(typo(`déjà${n}: bon`)).toBe(`déjà${n}: bon`);
    expect(typo(null)).toBeNull();
  });
  it('le panneau l’applique à ses messages, résultats, commentaires et sous-titres', () => {
    const calque = document.createElement('div');
    const ui = creerInterface(calque);
    ui.message('Pot : 3');
    ui.resultat({ rarete: 'Commune', titre: 'Le pavé : un toit', gain: 'Nouveau !' });
    ui.commentaire('Pourquoi ? Parce que.', 'Source : le guide');
    ui.sousTitre('Carte ?');
    const textes = [...calque.querySelectorAll('p, h3')].map((e) => e.textContent).join(' | ');
    expect(textes).not.toMatch(/ [:;!?]/);
    expect(textes).toContain('Pot\u00a0: 3');
    expect(calque.querySelector('.casino-sous-titres').textContent).toBe('Carte\u00a0?');
  });
});

describe('petites règles de la table et de l’interface', () => {
  it('cap et inclinaison du regard, comme le moteur (cap 0 vers −z)', () => {
    const o = orientation({ x: 0, y: 1.5, z: 1 }, { x: 0, y: 1, z: 0 });
    expect(o.yaw).toBeCloseTo(0);
    expect(o.pitch).toBeLessThan(0);
    expect(orientation({ x: 0, z: 0 }, { x: 1, z: 0 }).yaw).toBeCloseTo(-Math.PI / 2);
    expect(orientation({ x: 0, z: 0 }, { x: 0, z: 1 }, { cx: 0, cz: 0, angle: Math.PI / 2 }).yaw).toBeCloseTo(-Math.PI / 2);
  });
  it('un moteur qui rend un id (ou rien) : le casino retire ses invitations par retirer(id), et se lève par rendre()', async () => {
    const retires = [];
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = { ...fauxCtx(THREE, document), interactions: { ajouter: () => undefined, retirer: (id) => retires.push(id) }, assise: { prendre() {}, rendre() { retires.push('rendu'); } } };
    const c = await module.monter(ctx);
    c.asseoirMachine(0);
    module.demonter();
    expect(retires).toHaveLength(10);
    expect(retires).toContain('casino-machine-1');
    expect(retires).toContain('rendu');
  });
  it('miser prend tout ou rien, avec ou sans miser() dans la caisse', () => {
    const c = caisseMemoire(3);
    expect(miserDans(c, 5)).toBe(false);
    expect(miserDans(c, 2)).toBe(true);
    expect(c.jetons).toBe(1);
    expect(miserDans({ miser: (n, motif) => n === 1 && motif === 'blackjack' }, 1)).toBe(true);
    expect(gagnerDans(c, 2)).toBe(3);
    expect(gagnerDans({ gagner: (n, motif) => `${n} ${motif}` }, 4)).toBe('4 blackjack');
  });
  it('couleur des piles et ligne d’état', () => {
    expect([1, 5, 10].map(valeurPile)).toEqual([0, 1, 2]);
    const vue = { phase: 'mises', moi: 0, croupier: { total: 0 }, places: [{ cartes: [] }] };
    expect(ligneEtat(vue)).toBe('Faites vos jeux.');
    expect(ligneEtat({ ...vue, phase: 'jeu' })).toBe('Croupier : —');
    expect(ligneEtat({ ...vue, croupier: { total: 19 }, places: [{ cartes: [1, 2], total: 20, resultat: 'gagne', retour: 4 }] })).toBe('Vous : 20 · Croupier : 19 · Gagné, +4 jetons');
    expect(ligneEtat({ ...vue, croupier: { total: 19 }, places: [{ cartes: [1, 2], total: 17, resultat: 'perd', retour: 0 }] })).toBe('Vous : 17 · Croupier : 19 · Perdu');
    expect(pluriel(1, 'jeton')).toBe('1 jeton');
  });
  it('l’interface : menu sans bouton actif, déplacement, style chargé une fois', () => {
    const liens = [];
    const doc = { head: { append: (l) => liens.push(l) }, querySelector: (q) => liens.find((l) => q.includes(l.href)) ?? null, createElement: () => ({}) };
    chargerStyle(doc);
    chargerStyle(doc);
    expect(liens).toEqual([{ rel: 'stylesheet', href: URL_STYLE }]);
    chargerStyle(null);
    const calque = document.createElement('div');
    const ui = creerInterface(calque);
    ui.deplacer(1);
    expect(ui.valider()).toBe(false);
    ui.menu([{ id: 'a', libelle: 'A', actif: false }, { id: 'b', libelle: 'B' }], () => {});
    expect(ui.choix).toBe('b');
    ui.deplacer(1);
    expect(ui.choix).toBe('b');
    ui.menu([{ id: 'a', libelle: 'A', actif: false }], () => {});
    expect(ui.valider()).toBe(false);
    ui.menu([], () => {});
    expect(ui.choix).toBeNull();
    ui.resultat();
    ui.message();
    ui.jeter();
    expect(calque.children).toHaveLength(0);
  });
});
