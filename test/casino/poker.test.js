import { describe, expect, it } from 'vitest';
import { appliquer, CAVE, comparer, evaluer, gestesPoker, GROSSE_BLINDE, nouvellePartie, pots, TYPES_POKER, valeurPoker, vuePoker } from '../../www/musee/casino/regles/poker.js';

// « As♠ » → 0, « R♥ » → 25… : c = couleur × 13 + rang (0 = As).
const R = { A: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9, V: 10, D: 11, R: 12 };
const S = { p: 0, c: 1, k: 2, t: 3 };
const cartes = (texte) => texte.split(' ').map((m) => S[m.at(-1)] * 13 + R[m.slice(0, -1)]);

describe('évaluation des mains', () => {
  it.each([
    ['10p Vp Dp Rp Ap 2c 3c', 8, 'Quinte flush royale'],
    ['5c 6c 7c 8c 9c Ap Ak', 8, 'Quinte flush au 9'],
    ['9p 9c 9k 9t Ap 2c 3c', 7, 'Carré de 9'],
    ['Rp Rc Rk 4t 4p 2c 3c', 6, 'Full aux Roi par les 4'],
    ['2p 7p 9p Vp Rp Ac 3k', 5, 'Couleur au Roi'],
    ['Ap 2c 3k 4t 5p Rc Rk', 4, 'Quinte au 5'],
    ['10p Vc Dk Rt Ap 2c 2k', 4, 'Quinte au As'],
    ['7p 7c 7k Rt Ap 2c 4k', 3, 'Brelan de 7'],
    ['7p 7c Rk Rt Ap 2c 4k', 2, 'Double paire, Roi et 7'],
    ['7p 7c Rk 9t Ap 2c 4k', 1, 'Paire de 7'],
    ['7p 9c Rk 10t Ap 2c 4k', 0, 'Hauteur As'],
  ])('%s → %s', (texte, rang, nom) => {
    const m = evaluer(cartes(texte));
    expect(m.rang).toBe(rang);
    expect(m.nom).toBe(nom);
  });
  it('départage par les cartes hautes, et voit les égalités', () => {
    const board = '2p 5c 9k Vt Dp';
    const a = evaluer(cartes(`Ac Rk ${board}`));
    const b = evaluer(cartes(`Ak 8t ${board}`));
    expect(comparer(a, b)).toBeGreaterThan(0);
    expect(comparer(b, a)).toBeLessThan(0);
    expect(comparer(evaluer(cartes(`3c 4k ${board}`)), evaluer(cartes(`3k 4t ${board}`)))).toBe(0);
    // deux brelans : le full prend le plus haut et la meilleure paire
    expect(evaluer(cartes('7p 7c 7k 4t 4p 4c Ak')).valeurs).toEqual([7, 4]);
    expect(valeurPoker(0)).toBe(14);
    expect(comparer({ rang: 1, valeurs: [5] }, { rang: 1, valeurs: [5, 3] })).toBeLessThan(0);
  });
});

describe('les pots', () => {
  it('un pot principal et des annexes selon les tapis', () => {
    // A à tapis pour 5, B et C à 20 : principal 15 pour tous, annexe 30 pour B et C
    expect(pots([5, 20, 20], [true, true, true])).toEqual([{ montant: 15, ayants: [0, 1, 2] }, { montant: 30, ayants: [1, 2] }]);
    // un joueur couché laisse sa mise dans le pot
    expect(pots([10, 10, 4], [true, true, false])).toEqual([{ montant: 24, ayants: [0, 1] }]);
    // couché au-delà du dernier niveau : le reste va au dernier pot
    expect(pots([3, 10], [true, false])).toEqual([{ montant: 13, ayants: [0] }]);
  });
});

// Un sabot imposé : `ordre` est la suite des cartes données (la première d'abord).
function partie(n, ordre, tapis = CAVE) {
  let e = nouvellePartie();
  for (let i = 0; i < n; i += 1) e = appliquer(e, { type: 'assoir', place: i, id: `j${i}`, tapis, automate: i > 0 }).etat;
  // le sabot d'une seule donne est fixé en remplaçant le hasard : on rejoue la donne puis on impose les cartes
  const r = appliquer(e, { type: 'donner' }, () => 0);
  const e2 = r.etat;
  const restant = [...ordre];
  for (let k = 0; k < 2; k += 1) for (const j of e2.joueurs) if (j) j.cartes[k] = restant.shift();
  e2.sabot = [...restant].reverse();
  return { etat: e2, annonces: r.annonces };
}
const jouer = (e, ...actions) => actions.reduce((acc, a) => {
  const r = appliquer(acc, a);
  if (r.refus) throw new Error(`${a.type} ${a.place} : ${r.refus}`);
  return r.etat;
}, e);

describe('une main de Texas Hold’em', () => {
  it('les blindes, puis la parole au joueur après la grosse blinde', () => {
    const { etat, annonces } = partie(3, cartes('Ap Ac 2k 3k 7t 8t 2p 3p 4p 5c 9c'));
    expect(etat.bouton).toBe(0);
    expect(etat.joueurs[1]).toMatchObject({ mise: 1, tapis: CAVE - 1 });
    expect(etat.joueurs[2]).toMatchObject({ mise: 2, tapis: CAVE - 2 });
    expect(annonces.map((a) => a.voix)).toEqual(['petite-blinde', 'grosse-blinde', 'parole']);
    expect(etat.tour).toBe(0);
    expect(gestesPoker(vuePoker(etat, 0))).toEqual(['coucher', 'suivre', 'relancer', 'tapis']);
    expect(gestesPoker(vuePoker(etat, 1))).toEqual([]);
  });
  it('flop, tournant, rivière, abattage : la meilleure main prend le pot', () => {
    // j0 : As As ; j1 : 2 2 ; j2 : 6 7 ; tableau : 2 3 4 5 9
    let { etat } = partie(3, cartes('Ap 2k 6t Ac 2p 7t 2c 3c 4c 5k 9t'));
    etat = jouer(etat, { type: 'suivre', place: 0 }, { type: 'suivre', place: 1 }, { type: 'parole', place: 2 });
    expect(etat.phase).toBe('flop');
    expect(etat.board).toHaveLength(3);
    expect(etat.tour).toBe(1);
    etat = jouer(etat, { type: 'parole', place: 1 }, { type: 'parole', place: 2 }, { type: 'parole', place: 0 });
    expect(etat.phase).toBe('tournant');
    etat = jouer(etat, { type: 'parole', place: 1 }, { type: 'parole', place: 2 }, { type: 'parole', place: 0 });
    expect(etat.phase).toBe('riviere');
    const r = appliquer(jouer(etat, { type: 'parole', place: 1 }, { type: 'parole', place: 2 }), { type: 'parole', place: 0 });
    expect(r.etat.phase).toBe('abattage');
    expect(r.annonces.at(-1).voix).toBe('abattage');
    // j0 : quinte au 5 (l'As compte 1) ; j1 : brelan de 2 ; j2 : quinte au 7
    const v = vuePoker(r.etat, 0);
    expect(v.joueurs[0].main.nom).toBe('Quinte au 5');
    expect(v.joueurs[1].main.nom).toBe('Brelan de 2');
    expect(v.joueurs[2].main.nom).toBe('Quinte au 7');
    expect(r.etat.gagnants).toEqual([{ montant: 6, places: [2] }]);
    expect(r.etat.joueurs[2].tapis).toBe(CAVE + 4);
    expect(v.joueurs[1].cartes.every((c) => c !== null)).toBe(true);
  });
  it('tout le monde se couche : le dernier ramasse sans montrer', () => {
    const { etat } = partie(3, cartes('Ap 2k 7t Ac 2p 8t 2c 3c 4c 5k 9t'));
    const r = appliquer(jouer(etat, { type: 'coucher', place: 0 }), { type: 'coucher', place: 1 });
    expect(r.etat.phase).toBe('abattage');
    expect(r.annonces.at(-1).voix).toBe('gagne-sans-abattage');
    expect(r.etat.joueurs[2].tapis).toBe(CAVE + 1);
    expect(vuePoker(r.etat, 0).joueurs[2].main).toBeNull();
  });
  it('relance, sur-relance, et la relance minimale', () => {
    let { etat } = partie(3, cartes('Ap 2k 7t Ac 2p 8t 2c 3c 4c 5k 9t'));
    expect(appliquer(etat, { type: 'relancer', place: 0, montant: 3 }).refus).toMatch(/relance de 2/);
    expect(appliquer(etat, { type: 'relancer', place: 0, montant: 99 }).refus).toBe('pas assez de jetons');
    expect(appliquer(etat, { type: 'parole', place: 0 }).refus).toMatch(/suivre/);
    expect(appliquer(etat, { type: 'suivre', place: 1 }).refus).toBe('pas votre tour');
    etat = jouer(etat, { type: 'relancer', place: 0, montant: 6 });
    expect(etat).toMatchObject({ miseCourante: 6, relanceMin: 4, tour: 1 });
    etat = jouer(etat, { type: 'relancer', place: 1, montant: 10 }, { type: 'coucher', place: 2 });
    expect(etat.tour).toBe(0);
    etat = jouer(etat, { type: 'suivre', place: 0 });
    expect(etat.phase).toBe('flop');
    expect(appliquer(etat, { type: 'suivre', place: 1 }).refus).toBe('rien à suivre');
  });
  it('tapis à trois : pots annexes, le tableau se dévoile seul', () => {
    let e = nouvellePartie();
    e = jouer(e, { type: 'assoir', place: 0, tapis: 5 }, { type: 'assoir', place: 1, tapis: 20 }, { type: 'assoir', place: 2, tapis: 20 });
    const r0 = appliquer(e, { type: 'donner' }, () => 0);
    const etat = r0.etat;
    // j0 : As As, j1 : Roi Roi, j2 : 7 2 ; tableau sans rien
    [etat.joueurs[0].cartes, etat.joueurs[1].cartes, etat.joueurs[2].cartes] = [cartes('Ap Ac'), cartes('Rp Rc'), cartes('7t 2k')];
    etat.sabot = cartes('9c 10t 3k 4c 8p').reverse();
    let x = jouer(etat, { type: 'tapis', place: 0 }, { type: 'tapis', place: 1 }, { type: 'suivre', place: 2 });
    expect(x.phase).toBe('abattage');
    expect(x.board).toHaveLength(5);
    // j0 gagne le principal (15), j1 l'annexe (30)
    expect(x.gagnants).toEqual([{ montant: 15, places: [0] }, { montant: 30, places: [1] }]);
    expect(x.joueurs.slice(0, 3).map((j) => j.tapis)).toEqual([15, 30, 0]);
    // main suivante : le joueur sans jetons quitte la table
    x = jouer(x, { type: 'donner' });
    expect(x.joueurs[2]).toBeNull();
    expect(x.bouton).toBe(1);
  });
  it('à deux : le bouton est la petite blinde et parle le premier', () => {
    let e = nouvellePartie();
    e = jouer(e, { type: 'assoir', tapis: 10, pseudo: 'Moi' }, { type: 'assoir', tapis: 10, automate: true });
    const r = appliquer(e, { type: 'donner' });
    expect(r.etat.joueurs[0].mise).toBe(1);
    expect(r.etat.tour).toBe(0);
    expect(vuePoker(r.etat, 0).joueurs[1].cartes).toEqual([null, null]);
    expect(vuePoker(r.etat, 0).joueurs[0].cartes.every(Number.isInteger)).toBe(true);
  });
  it('partage d’un pot à égalité', () => {
    let { etat } = partie(2, cartes('3p 3c 4k 4t Ap Ac Rk Rt Dp'));
    etat = jouer(etat, { type: 'suivre', place: 0 }, { type: 'parole', place: 1 });
    for (let k = 0; k < 3; k += 1) etat = jouer(etat, { type: 'parole', place: 1 }, { type: 'parole', place: 0 });
    expect(etat.phase).toBe('abattage');
    expect(etat.gagnants[0].places).toEqual([0, 1]);
    expect(etat.joueurs.slice(0, 2).map((j) => j.tapis)).toEqual([CAVE, CAVE]);
  });
  it('se lever pendant la main se couche ; entre deux mains libère la place', () => {
    let { etat } = partie(3, cartes('Ap 2k 7t Ac 2p 8t 2c 3c 4c 5k 9t'));
    etat = jouer(etat, { type: 'lever', place: 0 });
    expect(etat.joueurs[0].etat).toBe('couche');
    expect(etat.tour).toBe(1);
    expect(appliquer(etat, { type: 'donner' }).refus).toBe('main en cours');
    etat = jouer(etat, { type: 'lever', place: 1 });
    expect(etat.phase).toBe('abattage');
    // les deux joueurs partis quittent la table : il n'en reste qu'un
    expect(appliquer(etat, { type: 'donner' }).refus).toBe('il faut deux joueurs');
    let f = nouvellePartie();
    f = jouer(f, { type: 'assoir', tapis: 10 });
    expect(appliquer(f, { type: 'donner' }).refus).toBe('il faut deux joueurs');
    f = jouer(f, { type: 'lever', place: 0 });
    expect(f.joueurs[0]).toBeNull();
    expect(appliquer(f, { type: 'lever', place: 0 }).refus).toBe('place vide');
  });
  it('refus : places, cave, action inconnue', () => {
    let e = nouvellePartie({ places: 2 });
    expect(appliquer(e, { type: 'assoir', tapis: 1 }).refus).toMatch(/au moins/);
    e = jouer(e, { type: 'assoir', tapis: 10 }, { type: 'assoir', tapis: 10 });
    expect(appliquer(e, { type: 'assoir', tapis: 10 }).refus).toBe('table complète');
    expect(appliquer(e, { type: 'assoir', place: 0, tapis: 10 }).refus).toBe('place prise');
    expect(appliquer(e, { type: 'bluffer' }).refus).toBe('action inconnue');
    expect(TYPES_POKER).toContain('tapis');
    expect(GROSSE_BLINDE).toBe(2);
  });
  it('un tapis plus court que la mise courante vaut un « suivre »', () => {
    let e = nouvellePartie();
    e = jouer(e, { type: 'assoir', place: 0, tapis: 20 }, { type: 'assoir', place: 1, tapis: 3 });
    const etat = appliquer(e, { type: 'donner' }, () => 0).etat;
    const x = jouer(etat, { type: 'relancer', place: 0, montant: 10 }, { type: 'tapis', place: 1 });
    expect(x.phase).toBe('abattage');
    // l'excédent de la relance revient à j0 par un pot annexe : aucun jeton ne se perd
    expect(x.joueurs[0].tapis + x.joueurs[1].tapis).toBe(23);
    expect(x.gagnants.at(-1)).toEqual({ montant: 7, places: [0] });
  });
});
