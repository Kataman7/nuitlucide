import { describe, expect, it } from 'vitest';
import { codeValide as codeServeur, nettoyer, nettoyerEcran } from '../../src/manette/manette.js';
import { ACTIONS_MAX, ALPHABET, LIBELLE_MAX, TAILLE_MAX_ECRAN, TITRE_MAX, codeValide, debit, lireEcran, lireTelephone, origineAcceptee, tirerCode, tropGros } from '../../edge/manette/protocole.js';

// Messages variés, valides ou piégés : l'edge doit répondre exactement comme le serveur.
const ECHANTILLONS = [
  { t: 'o', a: 10, b: 35.123, g: -12.5 },
  { t: 'o', a: 400, b: -200, g: 95 },
  { t: 'o', a: -1, b: 0, g: 0 },
  { t: 'o', a: 1, b: 2 },
  { t: 'o', a: '1', b: 2, g: 3 },
  { t: 'o', a: null, b: 2, g: 3 },
  { t: 'o', a: 1e400, b: 2, g: 3 },
  { t: 'p', x: 0.333333, y: -0.5 },
  { t: 'p', x: 3, y: -3 },
  { t: 'p', x: true, y: 0 },
  { t: 'j', x: 0.123, y: -0.987 },
  { t: 'j', x: 2, y: -2 },
  { t: 'j', x: 0, y: 0 },
  { t: 'j', x: '0.5', y: 0 },
  { t: 'j', x: 0.5 },
  { t: 'b', id: 'a' },
  { t: 'b', id: 'lampe', appui: false },
  { t: 'b', id: 'lampe', appui: 0 },
  { t: 'b', id: 'A' },
  { t: 'b', id: 'x'.repeat(21) },
  { t: 'b', id: 5 },
  { t: 'constructor', a: 1 },
  { t: '__proto__' },
  { t: 'v', ms: 50 },
  { t: 'r', sens: 1.234 },
  { t: 'r', sens: 0.1 },
  { t: 'r', sens: 12 },
  { t: 'r', sens: '1' },
  { t: 'r', sens: null },
  { t: 'r' },
  { t: 'aller', oeuvre: 'trou-noir' },
  { t: 'aller', oeuvre: 'x'.repeat(80) },
  { t: 'aller', oeuvre: 'x'.repeat(81) },
  { t: 'aller', oeuvre: 'Trou-Noir' },
  { t: 'aller', oeuvre: '../admin' },
  { t: 'aller', oeuvre: '' },
  { t: 'aller', oeuvre: 7 },
  { t: 'aller' },
  { t: 'x' },
  {},
  [],
  null,
  5,
  'texte',
];
const BRUTS = [
  ...ECHANTILLONS.map((m) => JSON.stringify(m)),
  'pas du json',
  '',
  '{"t":"o","a":1,"b":2,"g":3,"remplissage":"' + 'x'.repeat(300) + '"}',
  undefined,
];

// Ce que l'écran envoie aux téléphones : vibration et manette contextuelle, valides ou piégées.
const action = (id, libelle, style) => (style === undefined ? { id, libelle } : { id, libelle, style });
const ECRAN = [
  { t: 'v', ms: 60 },
  { t: 'v', ms: 1 },
  { t: 'v', ms: 9999 },
  { t: 'v', ms: 10.495 },
  { t: 'v', ms: '60' },
  { t: 'v' },
  { t: 'ctx', mode: 'libre' },
  { t: 'ctx', mode: 'question', titre: 'Le guide propose : aller voir « Trou noir »', actions: [action('a', 'Y aller'), action('menu', 'Non merci')] },
  { t: 'ctx', mode: 'assis', titre: 'Table de blackjack', actions: [action('miser-plus', 'Miser +', 'principal'), action('se-lever', 'Se lever', 'discret')], pirate: 1 },
  { t: 'ctx', mode: 'casino', actions: [{ id: 'tirer', libelle: 'Tirer', onclick: 'x' }] },
  { t: 'ctx', mode: 'marche', titre: 'x'.repeat(40) },
  { t: 'ctx', mode: 'marche', titre: 'x'.repeat(41) },
  { t: 'ctx', mode: 'marche', titre: 7 },
  { t: 'ctx', mode: 'Marche' },
  { t: 'ctx', mode: 'x'.repeat(21) },
  { t: 'ctx', mode: 5 },
  { t: 'ctx' },
  { t: 'ctx', mode: 'poker', actions: Array.from({ length: 8 }, (_, k) => action(`a${k}`, 'é'.repeat(24))) },
  { t: 'ctx', mode: 'poker', actions: Array.from({ length: 9 }, (_, k) => action(`a${k}`, 'A')) },
  { t: 'ctx', mode: 'poker', actions: 'tirer' },
  { t: 'ctx', mode: 'poker', actions: [action('x'.repeat(20), 'A')] },
  { t: 'ctx', mode: 'poker', actions: [action('x'.repeat(21), 'A')] },
  { t: 'ctx', mode: 'poker', actions: [action('Tirer', 'A')] },
  { t: 'ctx', mode: 'poker', actions: [action('tirer', '')] },
  { t: 'ctx', mode: 'poker', actions: [action('tirer', 'x'.repeat(25))] },
  { t: 'ctx', mode: 'poker', actions: [action('tirer', 3)] },
  { t: 'ctx', mode: 'poker', actions: [action('tirer', 'A', 'Gras')] },
  { t: 'ctx', mode: 'poker', actions: [action('tirer', 'A', 5)] },
  { t: 'ctx', mode: 'poker', actions: [null] },
  { t: 'o', a: 1, b: 2, g: 3 },
  {},
  null,
  'texte',
];

describe('protocole de la manette (contrat avec le serveur)', () => {
  it('relaie ce que l’écran envoie exactement comme src/manette/manette.js', () => {
    for (const brut of [...ECRAN.map((m) => JSON.stringify(m)), 'pas du json', '', undefined]) expect(lireEcran(brut), String(brut)).toEqual(nettoyerEcran(brut));
  });

  it('nettoie chaque message du téléphone exactement comme src/manette/manette.js', () => {
    for (const brut of BRUTS) expect(lireTelephone(brut), String(brut)).toEqual(nettoyer(brut));
  });

  it('relaie « aller » vers une œuvre, avec un identifiant borné', () => {
    expect(lireTelephone('{"t":"aller","oeuvre":"trou-noir-2019"}')).toEqual({ t: 'aller', oeuvre: 'trou-noir-2019' });
    expect(lireTelephone(JSON.stringify({ t: 'aller', oeuvre: 'a'.repeat(80) }))).toEqual({ t: 'aller', oeuvre: 'a'.repeat(80) });
    for (const oeuvre of ['a'.repeat(81), '', 'Trou-Noir', '../admin', '<b>', 42, null]) expect(lireTelephone(JSON.stringify({ t: 'aller', oeuvre }))).toBeNull();
    expect(lireTelephone('{"t":"aller"}')).toBeNull();
  });

  it('lit aussi les messages binaires', () => {
    const octets = new TextEncoder().encode('{"t":"p","x":0.5,"y":0.25}');
    expect(lireTelephone(octets.buffer)).toEqual({ t: 'p', x: 0.5, y: 0.25 });
    expect(lireTelephone(octets)).toEqual({ t: 'p', x: 0.5, y: 0.25 });
  });

  it('accepte les mêmes codes que le serveur', () => {
    for (const code of ['ABCD', 'AB2D', 'abcd', 'ABC', 'ABCDE', 'ABCI', 'AB0D', 42, null]) expect(codeValide(code)).toBe(codeServeur(code));
  });

  it('tire des codes valides avec le hasard cryptographique', () => {
    for (let i = 0; i < 50; i++) expect(codeValide(tirerCode())).toBe(true);
    expect(tirerCode(() => 0)).toBe('AAAA');
    expect(tirerCode(() => ALPHABET.length - 1)).toBe('9999');
  });

  it('ne laisse passer de l’écran qu’une vibration bornée', () => {
    expect(lireEcran('{"t":"v","ms":60}')).toEqual({ t: 'v', ms: 60 });
    expect(lireEcran('{"t":"v","ms":1}')).toEqual({ t: 'v', ms: 10 });
    expect(lireEcran('{"t":"v","ms":9999}')).toEqual({ t: 'v', ms: 400 });
    expect(lireEcran('{"t":"v","ms":10.495}')).toEqual({ t: 'v', ms: 10 });
    expect(lireEcran('{"t":"v","ms":"60"}')).toBeNull();
    expect(lireEcran('{"t":"o","a":1}')).toBeNull();
    expect(lireEcran('cassé')).toBeNull();
  });

  it('relaie la manette contextuelle de l’écran, tout ou rien, sans champ en trop', () => {
    const blackjack = {
      t: 'ctx',
      mode: 'blackjack',
      titre: 'Table de blackjack',
      actions: [
        { id: 'miser-plus', libelle: 'Miser +', style: 'principal' },
        { id: 'tirer', libelle: 'Tirer', pirate: '<b>' },
        { id: 'se-lever', libelle: 'Se lever' },
      ],
      cache: 'x',
    };
    expect(lireEcran(JSON.stringify(blackjack))).toEqual({
      t: 'ctx',
      mode: 'blackjack',
      titre: 'Table de blackjack',
      actions: [
        { id: 'miser-plus', libelle: 'Miser +', style: 'principal' },
        { id: 'tirer', libelle: 'Tirer' },
        { id: 'se-lever', libelle: 'Se lever' },
      ],
    });
    // retour à la manette normale
    expect(lireEcran('{"t":"ctx","mode":"libre"}')).toEqual({ t: 'ctx', mode: 'libre', titre: '', actions: [] });
    // huit actions accentuées tiennent dans un message d'écran
    const huit = { t: 'ctx', mode: 'poker', titre: 'é'.repeat(TITRE_MAX), actions: Array.from({ length: ACTIONS_MAX }, (_, k) => ({ id: `action-${k}`.padEnd(20, 'x'), libelle: 'é'.repeat(LIBELLE_MAX), style: 'secondaire' })) };
    expect(tropGros(JSON.stringify(huit), TAILLE_MAX_ECRAN)).toBe(false);
    expect(tropGros(JSON.stringify(huit))).toBe(true);
    expect(lireEcran(JSON.stringify(huit)).actions).toHaveLength(ACTIONS_MAX);
    // une seule pièce fausse et rien ne part
    const faux = [
      { mode: 'Blackjack' },
      { mode: 'x'.repeat(21) },
      { mode: 5 },
      {},
      { mode: 'casino', titre: 'x'.repeat(TITRE_MAX + 1) },
      { mode: 'casino', titre: 3 },
      { mode: 'casino', actions: 'tirer' },
      { mode: 'casino', actions: Array.from({ length: ACTIONS_MAX + 1 }, (_, k) => ({ id: `a${k}`, libelle: 'A' })) },
      { mode: 'casino', actions: [{ id: 'x'.repeat(21), libelle: 'Trop long pour revenir' }] }, // { t: 'b' } n'accepte que 20
      { mode: 'casino', actions: [{ id: 'Tirer', libelle: 'Tirer' }] },
      { mode: 'casino', actions: [{ id: 'tirer', libelle: 'x'.repeat(LIBELLE_MAX + 1) }] },
      { mode: 'casino', actions: [{ id: 'tirer', libelle: '' }] },
      { mode: 'casino', actions: [{ id: 'tirer', libelle: 7 }] },
      { mode: 'casino', actions: [{ id: 'tirer', libelle: 'Tirer', style: 'Gras' }] },
      { mode: 'casino', actions: [null] },
    ];
    for (const m of faux) expect(lireEcran(JSON.stringify({ t: 'ctx', ...m })), JSON.stringify(m)).toBeNull();
  });

  it('relaie la sensibilité du regard réglée sur le téléphone, bornée de 0,3 à 3', () => {
    expect(lireTelephone('{"t":"r","sens":1.234}')).toEqual({ t: 'r', sens: 1.23 });
    expect(lireTelephone('{"t":"r","sens":0.1}')).toEqual({ t: 'r', sens: 0.3 });
    expect(lireTelephone('{"t":"r","sens":12}')).toEqual({ t: 'r', sens: 3 });
    for (const sens of ['1', null, true]) expect(lireTelephone(JSON.stringify({ t: 'r', sens }))).toBeNull();
    expect(lireTelephone('{"t":"r"}')).toBeNull();
  });

  it('mesure la taille des messages', () => {
    expect(tropGros('x'.repeat(1024))).toBe(false);
    expect(tropGros('é'.repeat(600))).toBe(true);
    expect(tropGros(new Uint8Array(2000))).toBe(true);
    expect(tropGros(new ArrayBuffer(10))).toBe(false);
    expect(tropGros(undefined)).toBe(false);
  });

  it('limite le débit par seconde d’horloge', () => {
    let maintenant = 1000;
    const autorise = debit(3, () => maintenant);
    expect([autorise(), autorise(), autorise(), autorise()]).toEqual([true, true, true, false]);
    maintenant = 2000;
    expect(autorise()).toBe(true);
  });

  it('vérifie l’origine de la page comme le serveur', () => {
    expect(origineAcceptee(null, 'nuitlucide.fr')).toBe(true);
    expect(origineAcceptee('https://nuitlucide.fr', 'nuitlucide.fr')).toBe(true);
    expect(origineAcceptee('https://ailleurs.example', 'nuitlucide.fr')).toBe(false);
    expect(origineAcceptee('pas une url', 'nuitlucide.fr')).toBe(false);
  });
});
