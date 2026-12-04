import { describe, expect, it } from 'vitest';
import { creerTableReseau, traduire, urlTable, actionsReseau } from '../../www/musee/casino/tableReseau.js';
import { creerTableSolo } from '../../www/musee/casino/tableSolo.js';
import { fauxWS } from './aides.js';

// Un hasard qui rend toujours 0 : le sabot est déterministe.
const zero = () => 0;
const types = (evs) => evs.map((e) => (e.type === 'annonce' ? e.voix : e.type));

describe('table solo', () => {
  it('miser lance la donne, la mise sort de la caisse', () => {
    const t = creerTableSolo({ place: 1, hasard: zero });
    expect(t.vue().phase).toBe('mises');
    expect(t.actions()).toEqual(['miser']);
    expect(t.envoyer({ type: 'miser', montant: 3 })).toBe(true);
    const evs = t.evenements();
    expect(evs).toContainEqual({ type: 'debit', n: 3 });
    expect(types(evs)).toContain('rien-ne-va-plus');
    expect(t.evenements()).toEqual([]);
    expect(['jeu', 'croupier', 'reglement']).toContain(t.vue().phase);
  });
  it('le croupier joue seul, un pas par pause, puis la table paie', () => {
    const t = creerTableSolo({ hasard: zero, pause: 0.5 });
    t.envoyer({ type: 'miser', montant: 2 });
    if (t.vue().phase === 'jeu') t.envoyer({ type: 'rester' });
    expect(t.maj(0.1)).toBe(t.vue().phase === 'croupier');
    for (let i = 0; i < 20 && t.vue().phase === 'croupier'; i += 1) t.maj(0.5);
    expect(t.vue().phase).toBe('reglement');
    expect(t.maj(0.1)).toBe(false);
    const evs = t.evenements();
    const credit = evs.find((e) => e.type === 'credit');
    expect(credit === undefined || credit.n > 0).toBe(true);
    expect(t.actions()).toEqual(['nouvelleManche']);
    // rejouer : une nouvelle manche part directement
    expect(t.envoyer({ type: 'miser', montant: 1 })).toBe(true);
    expect(t.vue().manche).toBe(2);
  });
  it('refuse une mise hors bornes, et doubler sort la seconde mise', () => {
    const t = creerTableSolo({ hasard: zero });
    expect(t.envoyer({ type: 'miser', montant: 50 })).toBe(false);
    expect(t.evenements()[0].type).toBe('refus');
    // cherche une donne où l'on peut doubler
    t.envoyer({ type: 'miser', montant: 2 });
    t.evenements();
    if (t.vue().phase === 'jeu') {
      t.envoyer({ type: 'doubler' });
      expect(t.evenements()).toContainEqual({ type: 'debit', n: 2 });
    }
    t.fermer();
  });
});

describe('table à plusieurs : traduction de l’état du serveur', () => {
  const etat = {
    t: 'etat',
    phase: 'jeu',
    manche: 3,
    tour: 2,
    reste: 12,
    croupier: [9],
    croupierCache: true,
    places: [
      { n: 1, nom: 'Luciole', mise: 2, cartes: [0, 12], total: 21, statut: 'blackjack' },
      { n: 2, nom: 'Moi', mise: 4, cartes: [5, 6], total: 13, statut: 'joue' },
    ],
  };
  it('met la vue dans la forme de la table solo', () => {
    const v = traduire(etat, 1);
    expect(v).toMatchObject({ phase: 'jeu', tour: 1, moi: 1, reste: 12, croupier: { cartes: [9, null], total: 10 } });
    expect(v.places[1]).toMatchObject({ pseudo: 'Moi', mise: 4, etat: 'joue' });
    expect(v.places[2]).toBeNull();
    expect(actionsReseau(v)).toEqual(['tirer', 'rester', 'doubler']);
    expect(traduire({ phase: 'fin', places: [{ n: 9 }] }, 0)).toMatchObject({ phase: 'reglement', tour: -1, croupier: { cartes: [], total: 0 } });
    expect(actionsReseau(traduire({ phase: 'mises', places: [{ n: 1, mise: 0 }] }, 0))).toEqual(['miser']);
    expect(actionsReseau(traduire({ phase: 'mises', places: [{ n: 1, mise: 2 }] }, 0))).toEqual([]);
    expect(actionsReseau(traduire({ phase: 'mises', places: [] }, 0))).toEqual([]);
    expect(actionsReseau({ ...v, tour: 0 })).toEqual([]);
  });
  it('construit l’adresse de la table', () => {
    expect(urlTable(3, { protocol: 'https:', host: 'nuitlucide.fr' })).toBe('wss://nuitlucide.fr/casino/ws?table=3');
    expect(urlTable(1, { protocol: 'http:', host: 'localhost:3000' })).toBe('ws://localhost:3000/casino/ws?table=1');
  });
});

describe('table à plusieurs : la ligne de résultat', () => {
  it('le résultat reçu après l’état de fin change la vue, et survit au compte à rebours', () => {
    const WS = fauxWS();
    const t = creerTableReseau({ url: 'ws://x', WS });
    const ws = WS.instances[0];
    ws.recevoir({ t: 'bienvenue', n: 2 });
    const fin = { t: 'etat', phase: 'fin', manche: 4, croupier: [9, 12, 5], places: [{ n: 2, mise: 2, cartes: [9, 1], total: 12, statut: 'reste' }] };
    ws.recevoir(fin);
    const avant = t.vue();
    ws.recevoir({ t: 'resultat', gains: { 2: 2 } });
    expect(t.vue()).not.toBe(avant);
    expect(t.vue().places[1]).toMatchObject({ resultat: 'gagne', retour: 4 });
    expect(avant.places[1].resultat).toBeNull();
    // le serveur renvoie son état pendant la fin (compte à rebours) : le résultat reste
    ws.recevoir({ ...fin, reste: 3 });
    expect(t.vue().places[1]).toMatchObject({ resultat: 'gagne', retour: 4 });
    // manche suivante : on repart de zéro
    ws.recevoir({ t: 'etat', phase: 'mises', manche: 5, places: [{ n: 2, mise: 0, cartes: [], statut: 'attend' }] });
    expect(t.vue().places[1].resultat).toBeNull();
  });
});

describe('table à plusieurs : la partie', () => {
  it('bienvenue, mise acceptée, doublé, résultat payé', () => {
    const WS = fauxWS();
    const t = creerTableReseau({ table: 2, url: 'ws://x/casino/ws?table=2', WS });
    const ws = WS.instances[0];
    expect(t.envoyer({ type: 'miser', montant: 2 })).toBe(false);
    ws.recevoir({ t: 'bienvenue', n: 2, nom: 'Moi' });
    expect(t.place).toBe(1);
    expect(types(t.evenements())).toEqual(['place', 'accueil']);
    expect(t.envoyer({ type: 'miser', montant: 2 })).toBe(true);
    expect(ws.envoyes.at(-1)).toEqual({ t: 'miser', m: 2 });
    expect(t.envoyer({ type: 'nouvelleManche' })).toBe(false);
    ws.recevoir({ t: 'etat', phase: 'mises', places: [{ n: 2, mise: 2, cartes: [], statut: 'attend' }] });
    expect(t.evenements()).toEqual([{ type: 'debit', n: 2 }]);
    ws.recevoir({ t: 'etat', phase: 'jeu', tour: 2, croupier: [3], croupierCache: true, places: [{ n: 2, mise: 2, cartes: [4, 5], statut: 'joue' }] });
    expect(types(t.evenements())).toEqual(['rien-ne-va-plus', 'a-vous']);
    expect(t.actions()).toEqual(['tirer', 'rester', 'doubler']);
    t.envoyer({ type: 'doubler' });
    expect(ws.envoyes.at(-1)).toEqual({ t: 'doubler' });
    ws.recevoir({ t: 'etat', phase: 'jeu', tour: 2, croupier: [3], croupierCache: true, places: [{ n: 2, mise: 4, doublee: true, cartes: [4, 5, 20], statut: 'reste' }] });
    expect(t.evenements()).toEqual([{ type: 'debit', n: 2 }]);
    ws.recevoir({ t: 'etat', phase: 'fin', croupier: [3, 9, 10], places: [{ n: 2, mise: 4, doublee: true, cartes: [4, 5, 20], statut: 'reste' }] });
    ws.recevoir({ t: 'resultat', gains: { 2: 4 } });
    expect(t.evenements()).toEqual([{ type: 'credit', n: 8 }, { type: 'annonce', voix: 'gagne' }]);
    expect(t.vue().places[1]).toMatchObject({ resultat: 'gagne', retour: 8 });
    ws.recevoir({ t: 'etat', phase: 'mises', places: [{ n: 2, mise: 0, cartes: [], statut: 'attend' }] });
    expect(types(t.evenements())).toEqual(['mise']);
  });
  it('perte et égalité, messages illisibles ignorés', () => {
    const WS = fauxWS();
    const t = creerTableReseau({ url: 'ws://x', WS });
    const ws = WS.instances[0];
    ws.recevoir({ t: 'bienvenue', n: 1 });
    t.evenements();
    ws.onmessage({ data: 'pas du json' });
    ws.recevoir({ t: 'resultat', gains: { 1: 0 } });
    expect(t.evenements()).toEqual([]);
    ws.recevoir({ t: 'etat', phase: 'jeu', tour: 1, croupier: [1], places: [{ n: 1, mise: 3, cartes: [9, 12], statut: 'joue' }] });
    t.evenements();
    ws.recevoir({ t: 'etat', phase: 'jeu', tour: 1, croupier: [1], places: [{ n: 1, mise: 3, cartes: [9, 12, 11], statut: 'saute' }] });
    expect(types(t.evenements())).toEqual(['joueur-saute']);
    ws.recevoir({ t: 'resultat', gains: { 1: -3 } });
    expect(t.evenements()).toEqual([{ type: 'annonce', voix: 'perd' }]);
    ws.recevoir({ t: 'resultat', gains: { 1: 0 } });
    expect(t.evenements()).toEqual([{ type: 'credit', n: 3 }, { type: 'annonce', voix: 'egalite' }]);
    expect(t.maj(1)).toBe(false);
    t.fermer();
    expect(types(t.evenements())).toEqual([]);
  });
  it('serveur absent : hors ligne (après le délai, ou à l’erreur), une seule fois', () => {
    const WS = fauxWS();
    const t = creerTableReseau({ url: 'ws://x', WS, delai: 1 });
    expect(t.vue()).toBeNull();
    expect(t.actions()).toEqual([]);
    t.maj(0.6);
    expect(t.evenements()).toEqual([]);
    t.maj(0.6);
    expect(types(t.evenements())).toEqual(['hors-ligne']);
    WS.instances[0].onerror();
    expect(t.evenements()).toEqual([]);
    const u = creerTableReseau({ url: 'ws://x', WS: class { constructor() { throw new Error('bloqué'); } } });
    expect(types(u.evenements())).toEqual(['hors-ligne']);
  });
  it('table fermée en cours de partie : déconnecté', () => {
    const WS = fauxWS();
    const t = creerTableReseau({ url: 'ws://x', WS });
    WS.instances[0].recevoir({ t: 'bienvenue', n: 1 });
    t.evenements();
    WS.instances[0].onclose();
    expect(types(t.evenements())).toEqual(['deconnecte']);
    // fermer une seconde fois ne lève rien
    WS.instances[0].close = () => { throw new Error('déjà'); };
    t.fermer();
  });
});
