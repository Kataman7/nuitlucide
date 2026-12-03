import { describe, expect, it } from 'vitest';
import {
  actionsPossibles,
  appliquer,
  nomCarte,
  nouveauSabot,
  nouvelleTable,
  retour,
  SEUIL_MELANGE,
  TYPES_ACTIONS,
  valeur,
  vuePour,
} from '../../www/musee/casino/regles/blackjack.js';
import { entierAleatoire } from '../../www/musee/casino/regles/hasard.js';

// Cartes lisibles : As de pique = 0, Dix de pique = 9, Roi de pique = 12, Cinq de cœur = 17…
const C = { A: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9, V: 10, D: 11, R: 12 };

// Une table avec un sabot imposé : `ordre` est la suite des cartes tirées (la première d'abord).
function table(ordre, places = 1) {
  let e = nouvelleTable();
  for (let i = 0; i < places; i += 1) e = appliquer(e, { type: 'assoir', place: i, id: `j${i}` }).etat;
  for (let i = 0; i < places; i += 1) e = appliquer(e, { type: 'miser', place: i, montant: 2 }).etat;
  // Le sabot se pioche par la fin : on le remplit à l'envers, avec assez de cartes pour ne pas remélanger.
  const reserve = Array.from({ length: SEUIL_MELANGE }, () => C[2]);
  return { ...e, sabot: [...reserve, ...[...ordre].reverse()] };
}
const jouer = (e, ...actions) => actions.reduce((acc, a) => appliquer(acc, a).etat, e);
const croupierJusquauBout = (e) => {
  let x = e;
  for (let i = 0; i < 12 && x.phase === 'croupier'; i += 1) x = appliquer(x, { type: 'croupier' }).etat;
  return x;
};

describe('valeur d’une main', () => {
  it('compte l’As à 11 quand c’est possible, sinon à 1', () => {
    expect(valeur([C.A, C[6]])).toEqual({ total: 17, souple: true, blackjack: false });
    expect(valeur([C.A, C[6], C[9]])).toMatchObject({ total: 16, souple: false });
    expect(valeur([C.A, C.A, C[9]])).toMatchObject({ total: 21, souple: true, blackjack: false });
  });
  it('reconnaît le blackjack : un As et un dix en deux cartes', () => {
    expect(valeur([C.A, C.R]).blackjack).toBe(true);
    expect(valeur([C[7], C[7], C[7]]).blackjack).toBe(false);
  });
  it('figures à dix, cartes nommées en français', () => {
    expect(valeur([C.V, C.D]).total).toBe(20);
    expect(nomCarte(C.A)).toBe('As de pique');
    expect(nomCarte(13 + C.D)).toBe('Dame de cœur');
  });
});

describe('retour d’une main', () => {
  it('le blackjack paie 3 contre 2, arrondi au jeton supérieur', () => {
    expect(retour('blackjack', 2)).toBe(5);
    expect(retour('blackjack', 1)).toBe(3);
    expect(retour('gagne', 3)).toBe(6);
    expect(retour('egalite', 3)).toBe(3);
    expect(retour('perd', 3)).toBe(0);
    expect(retour('saute', 3)).toBe(0);
  });
});

describe('sabot', () => {
  it('deux paquets complets, mélangés par le hasard injecté', () => {
    const s = nouveauSabot(entierAleatoire);
    expect(s).toHaveLength(104);
    const compte = new Map();
    for (const c of s) compte.set(c, (compte.get(c) ?? 0) + 1);
    expect(compte.size).toBe(52);
    expect([...compte.values()].every((n) => n === 2)).toBe(true);
  });
  it('un hasard qui rend toujours 0 donne un mélange déterministe', () => {
    expect(nouveauSabot(() => 0, 1)).toEqual(nouveauSabot(() => 0, 1));
  });
});

describe('places et mises', () => {
  it('s’asseoir à la première place libre, refuser une place prise ou un joueur déjà assis', () => {
    let e = nouvelleTable({ places: 2 });
    e = appliquer(e, { type: 'assoir', id: 'a', pseudo: 'Ada' }).etat;
    expect(e.places[0].pseudo).toBe('Ada');
    expect(appliquer(e, { type: 'assoir', place: 0, id: 'b' }).refus).toBe('place prise');
    expect(appliquer(e, { type: 'assoir', id: 'a' }).refus).toBe('déjà assis');
    e = appliquer(e, { type: 'assoir', id: 'b' }).etat;
    expect(appliquer(e, { type: 'assoir', id: 'c' }).refus).toBe('table complète');
    expect(e.places[1].pseudo).toBe('Place 2');
  });
  it('mise bornée entre 1 et 10 jetons, seulement avant la donne', () => {
    let e = appliquer(nouvelleTable(), { type: 'assoir', id: 'a' }).etat;
    expect(appliquer(e, { type: 'miser', place: 0, montant: 11 }).refus).toMatch(/mise/);
    expect(appliquer(e, { type: 'miser', place: 0, montant: 1.5 }).refus).toMatch(/mise/);
    expect(appliquer(e, { type: 'miser', place: 1, montant: 1 }).refus).toBe('place vide');
    expect(appliquer(e, { type: 'distribuer' }).refus).toBe('aucune mise');
    e = appliquer(e, { type: 'miser', place: 0, montant: 4 }).etat;
    expect(e.places[0]).toMatchObject({ mise: 4, derniereMise: 4 });
    e = appliquer(e, { type: 'distribuer' }).etat;
    expect(appliquer(e, { type: 'miser', place: 0, montant: 2 }).refus).toBe('les jeux sont faits');
  });
  it('l’état reçu n’est jamais modifié, une action inconnue est refusée', () => {
    const e = nouvelleTable();
    const r = appliquer(e, { type: 'assoir', id: 'a' });
    expect(e.places[0]).toBeNull();
    expect(r.etat.places[0]).not.toBeNull();
    expect(appliquer(e, { type: 'tricher' })).toEqual({ etat: e, annonces: [], refus: 'action inconnue' });
    expect(TYPES_ACTIONS).toContain('doubler');
  });
});

describe('une manche', () => {
  it('donne deux cartes à chacun, une cachée au croupier, et annonce le tour du joueur', () => {
    // joueur 10, croupier 6, joueur 7, croupier 9 (cachée)
    const r = appliquer(table([C[10], C[6], C[7], C[9]]), { type: 'distribuer' });
    expect(r.etat.phase).toBe('jeu');
    expect(r.etat.places[0].cartes).toEqual([C[10], C[7]]);
    expect(r.etat.croupier.cartes).toEqual([C[6], C[9]]);
    expect(r.annonces.map((a) => a.voix)).toEqual(['rien-ne-va-plus', 'carte']);
    const vue = vuePour(r.etat, 0);
    expect(vue.croupier.cartes).toEqual([C[6], null]);
    expect(vue.croupier.total).toBe(6);
    expect(vue).not.toHaveProperty('sabot', expect.any(Array));
    expect(actionsPossibles(vue)).toEqual(['tirer', 'rester', 'doubler']);
  });
  it('le joueur tire, reste, le croupier retourne sa carte, tire jusqu’à 17 et paie', () => {
    // joueur 10+3, croupier 6+9 ; le joueur tire un 5 (18) ; le croupier tire un 8 (23) et saute
    let e = appliquer(table([C[10], C[6], C[3], C[9], C[5], C[8]]), { type: 'distribuer' }).etat;
    let r = appliquer(e, { type: 'tirer', place: 0 });
    expect(r.annonces).toEqual([{ voix: 'encore', place: 0 }]);
    expect(actionsPossibles(vuePour(r.etat, 0))).toEqual(['tirer', 'rester']);
    e = jouer(r.etat, { type: 'rester', place: 0 });
    expect(e.phase).toBe('croupier');
    e = appliquer(e, { type: 'croupier' }).etat;
    expect(vuePour(e, 0).croupier.cartes).toEqual([C[6], C[9]]);
    r = appliquer(e, { type: 'croupier' });
    expect(r.annonces).toEqual([{ voix: 'croupier-tire' }]);
    r = appliquer(r.etat, { type: 'croupier' });
    expect(r.annonces.map((a) => a.voix)).toEqual(['croupier-saute', 'gagne']);
    expect(r.etat.places[0]).toMatchObject({ resultat: 'gagne', retour: 4 });
    expect(actionsPossibles(vuePour(r.etat, 0))).toEqual(['nouvelleManche']);
  });
  it('le croupier reste sur 17 et gagne contre 16', () => {
    let e = appliquer(table([C[10], C[10], C[6], C[7]]), { type: 'distribuer' }).etat;
    e = croupierJusquauBout(jouer(e, { type: 'rester', place: 0 }));
    expect(e.places[0]).toMatchObject({ resultat: 'perd', retour: 0 });
  });
  it('égalité : la mise revient', () => {
    let e = appliquer(table([C[10], C[10], C[8], C[8]]), { type: 'distribuer' }).etat;
    e = croupierJusquauBout(jouer(e, { type: 'rester', place: 0 }));
    expect(e.places[0]).toMatchObject({ resultat: 'egalite', retour: 2 });
  });
  it('le joueur qui dépasse 21 saute, et le croupier ne tire pas pour rien', () => {
    let r = appliquer(appliquer(table([C[10], C[6], C[6], C[9], C.R]), { type: 'distribuer' }).etat, { type: 'tirer', place: 0 });
    expect(r.annonces.map((a) => a.voix)).toEqual(['joueur-saute']);
    const e = croupierJusquauBout(r.etat);
    expect(e.croupier.cartes).toHaveLength(2);
    expect(e.places[0]).toMatchObject({ resultat: 'saute', retour: 0 });
  });
  it('21 en tirant : le tour passe tout seul', () => {
    const r = appliquer(appliquer(table([C[10], C[6], C[5], C[9], C[6]]), { type: 'distribuer' }).etat, { type: 'tirer', place: 0 });
    expect(r.annonces[0].voix).toBe('vingt-et-un');
    expect(r.etat.phase).toBe('croupier');
  });
  it('doubler : mise doublée, une seule carte', () => {
    let r = appliquer(appliquer(table([C[6], C[6], C[5], C[10], C[10]]), { type: 'distribuer' }).etat, { type: 'doubler', place: 0 });
    expect(r.etat.places[0]).toMatchObject({ mise: 4, etat: 'double' });
    expect(r.etat.places[0].cartes).toHaveLength(3);
    expect(r.annonces[0].voix).toBe('double');
    const e = croupierJusquauBout(r.etat);
    // 21 contre 16 + tirage
    expect(e.places[0].retour).toBeGreaterThanOrEqual(4);
  });
  it('doubler puis sauter, et refuser de doubler sur trois cartes', () => {
    let e = appliquer(table([C[10], C[6], C[2], C[10], C[2]]), { type: 'distribuer' }).etat;
    e = jouer(e, { type: 'tirer', place: 0 });
    expect(appliquer(e, { type: 'doubler', place: 0 }).refus).toMatch(/deux cartes/);
    const r = appliquer(appliquer(table([C[10], C[6], C[2], C[10], C.R]), { type: 'distribuer' }).etat, { type: 'doubler', place: 0 });
    expect(r.annonces.map((a) => a.voix)).toEqual(['double', 'joueur-saute']);
  });
  it('blackjack du joueur : annoncé à la donne, payé 3 contre 2', () => {
    const r = appliquer(table([C.A, C[6], C.R, C[9]]), { type: 'distribuer' });
    expect(r.annonces).toContainEqual({ voix: 'blackjack', place: 0 });
    const e = croupierJusquauBout(r.etat);
    expect(e.croupier.cartes).toHaveLength(2);
    expect(e.places[0]).toMatchObject({ resultat: 'blackjack', retour: 5 });
  });
  it('blackjack du croupier : la manche se clôt tout de suite', () => {
    const r = appliquer(table([C[10], C.A, C[9], C.R]), { type: 'distribuer' });
    expect(r.etat.phase).toBe('reglement');
    expect(r.etat.places[0].resultat).toBe('perd');
    expect(vuePour(r.etat, 0).croupier.cartes).toEqual([C.A, C.R]);
  });
  it('deux blackjacks : égalité', () => {
    const r = appliquer(table([C.A, C.A, C.R, C.D]), { type: 'distribuer' });
    expect(r.etat.places[0]).toMatchObject({ resultat: 'egalite', retour: 2 });
  });
  it('refuse de jouer hors de son tour ou hors de la bonne phase', () => {
    const e = appliquer(table([C[10], C[6], C[7], C[9]], 2), { type: 'distribuer' }).etat;
    expect(appliquer(e, { type: 'tirer', place: 1 }).refus).toBe('pas votre tour');
    expect(appliquer(e, { type: 'rester', place: 1 }).refus).toBe('pas votre tour');
    expect(appliquer(e, { type: 'doubler', place: 1 }).refus).toBe('pas votre tour');
    expect(appliquer(e, { type: 'croupier' }).refus).toBe('pas au croupier');
    expect(appliquer(e, { type: 'distribuer' }).refus).toBe('manche en cours');
    expect(appliquer(e, { type: 'nouvelleManche' }).refus).toBe('manche en cours');
  });
  it('nouvelle manche : mains vidées, dernière mise gardée, phase des mises', () => {
    let e = appliquer(table([C[10], C[10], C[8], C[8]]), { type: 'distribuer' }).etat;
    e = croupierJusquauBout(jouer(e, { type: 'rester', place: 0 }));
    e = jouer(e, { type: 'nouvelleManche' });
    expect(e.phase).toBe('mises');
    expect(e.places[0]).toMatchObject({ mise: 0, derniereMise: 2, cartes: [], etat: 'attend' });
    expect(actionsPossibles(vuePour(e, 0))).toEqual(['miser']);
  });
  it('remélange un sabot trop court avant la donne', () => {
    const e = { ...table([]), sabot: [] };
    const r = appliquer(e, { type: 'distribuer' }, () => 0);
    expect(r.annonces[0].voix).toBe('melange');
    expect(r.etat.sabot.length).toBe(104 - 4);
  });
  it('un sabot vide en pleine main est remélangé', () => {
    let e = appliquer(table([C[2], C[6], C[2], C[9]]), { type: 'distribuer' }).etat;
    e = { ...e, sabot: [] };
    const r = appliquer(e, { type: 'tirer', place: 0 }, () => 0);
    expect(r.annonces[0].voix).toBe('melange');
    expect(r.etat.places[0].cartes).toHaveLength(3);
  });
});

describe('à plusieurs', () => {
  it('chaque place joue à son tour, de gauche à droite', () => {
    // j0 10, j1 9, croupier 6, j0 7, j1 8, croupier 9
    let r = appliquer(table([C[10], C[9], C[6], C[7], C[8], C[9]], 2), { type: 'distribuer' });
    expect(r.etat.tour).toBe(0);
    r = appliquer(r.etat, { type: 'rester', place: 0 });
    expect(r.etat.tour).toBe(1);
    expect(r.annonces).toEqual([{ voix: 'carte', place: 1 }]);
    expect(actionsPossibles(vuePour(r.etat, 0))).toEqual([]);
    r = appliquer(r.etat, { type: 'rester', place: 1 });
    expect(r.etat.phase).toBe('croupier');
  });
  it('une place sans mise regarde la manche sans jouer', () => {
    let e = nouvelleTable();
    e = jouer(e, { type: 'assoir', id: 'a' }, { type: 'assoir', id: 'b' }, { type: 'miser', place: 0, montant: 1 });
    e = appliquer(e, { type: 'distribuer' }).etat;
    expect(e.places[1]).toMatchObject({ cartes: [], etat: 'attend' });
  });
  it('se lever pendant sa main : la main reste, la place se libère à la manche suivante', () => {
    let e = appliquer(table([C[10], C[9], C[6], C[7], C[8], C[9]], 2), { type: 'distribuer' }).etat;
    const r = appliquer(e, { type: 'lever', place: 0 });
    expect(r.etat.places[0]).toMatchObject({ etat: 'reste', partira: true });
    expect(r.etat.tour).toBe(1);
    // l'autre joueur se lève aussi, hors de son tour : pareil
    e = croupierJusquauBout(jouer(r.etat, { type: 'lever', place: 1 }));
    e = jouer(e, { type: 'nouvelleManche' });
    expect(e.places).toEqual([null, null, null, null]);
  });
  it('se lever entre deux manches libère la place tout de suite ; une place vide ne se lève pas', () => {
    let e = appliquer(nouvelleTable(), { type: 'assoir', id: 'a' }).etat;
    e = appliquer(e, { type: 'lever', place: 0 }).etat;
    expect(e.places[0]).toBeNull();
    expect(appliquer(e, { type: 'lever', place: 0 }).refus).toBe('place vide');
  });
  it('se lever quand ce n’est pas son tour, main déjà jouée', () => {
    let e = appliquer(table([C[10], C[9], C[6], C[7], C[8], C[9]], 2), { type: 'distribuer' }).etat;
    e = jouer(e, { type: 'rester', place: 0 });
    const r = appliquer(e, { type: 'lever', place: 0 });
    expect(r.etat.tour).toBe(1);
    expect(r.etat.places[0].partira).toBe(true);
  });
  it('actions possibles d’une place vide : aucune', () => {
    expect(actionsPossibles(vuePour(nouvelleTable(), 2))).toEqual([]);
  });
});

describe('hasard', () => {
  it('rend un entier dans [0, n[ et rejette les valeurs biaisées', () => {
    const valeurs = [2 ** 32 - 1, 7];
    const source = { getRandomValues: (t) => { t[0] = valeurs.shift(); return t; } };
    // 2^32 - 1 dépasse la limite sans biais pour n = 3 : elle est rejetée, 7 % 3 = 1
    expect(entierAleatoire(3, source)).toBe(1);
    for (let i = 0; i < 50; i += 1) {
      const x = entierAleatoire(6);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(6);
    }
  });
  it('refuse une borne qui n’est pas un entier positif', () => {
    expect(() => entierAleatoire(0)).toThrow(RangeError);
    expect(() => entierAleatoire(2.5)).toThrow(RangeError);
  });
});
