import { describe, expect, it } from 'vitest';
import { AUTOMATES, conseilPoker, cote, decider, equite, montantRelance } from '../../www/musee/casino/regles/automates.js';

const R = { A: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9, V: 10, D: 11, R: 12 };
const S = { p: 0, c: 1, k: 2, t: 3 };
const cartes = (texte) => (texte ? texte.split(' ').map((m) => S[m.at(-1)] * 13 + R[m.slice(0, -1)]) : []);
// un hasard déterministe (suite congruentielle), pour des tests reproductibles
function suite(graine = 7) {
  let x = graine;
  return (n) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
}

const vue = (moi, board, { miseCourante = 0, pot = 4, mise = 0, tapis = 20, adversaires = 1 } = {}) => ({
  board: cartes(board),
  miseCourante,
  relanceMin: 2,
  pot,
  joueurs: [{ cartes: cartes(moi), mise, tapis, etat: 'actif' }, ...Array.from({ length: adversaires }, () => ({ cartes: [null, null], mise: miseCourante, tapis: 20, etat: 'actif' })), null],
});

describe('chances de gagner', () => {
  it('une paire d’As gagne souvent, un 7-2 dépareillé rarement', () => {
    const as = equite(cartes('Ap Ac'), [], 1, suite(), 400);
    const sept = equite(cartes('7p 2c'), [], 1, suite(), 400);
    expect(as).toBeGreaterThan(0.75);
    expect(sept).toBeLessThan(0.45);
    expect(equite(cartes('Ap Ac'), [], 3, suite(), 400)).toBeLessThan(as);
  });
  it('une main faite au tableau complet : presque certaine', () => {
    expect(equite(cartes('Ap Ac'), cartes('Ak At 2c 7t 9p'), 1, suite(), 100)).toBeGreaterThan(0.98);
    expect(equite(cartes('2p 3c'), [], 0)).toBe(1);
  });
});

describe('cote et relance', () => {
  it('ce qu’il faut pour suivre, et sa part du pot', () => {
    expect(cote(vue('Ap Ac', '', { miseCourante: 4, pot: 6 }), 0)).toEqual({ aSuivre: 4, cote: 0.4 });
    expect(cote(vue('Ap Ac', ''), 0).aSuivre).toBe(0);
    expect(cote(vue('Ap Ac', '', { miseCourante: 30, pot: 30, tapis: 5 }), 0).aSuivre).toBe(5);
  });
  it('une relance aux trois quarts du pot, bornée par le tapis', () => {
    expect(montantRelance(vue('Ap Ac', '', { pot: 20 }), 0)).toBe(15);
    expect(montantRelance(vue('Ap Ac', '', { pot: 2 }), 0)).toBe(2);
    expect(montantRelance(vue('Ap Ac', '', { pot: 200, tapis: 9 }), 0)).toBe(9);
  });
});

describe('les automates', () => {
  it('trois caractères, du bluffeur à la calculatrice', () => {
    expect(AUTOMATES.map((a) => a.id)).toEqual(['turc', 'ada', 'pianiste']);
    expect(AUTOMATES[0].bluff).toBeGreaterThan(AUTOMATES[1].bluff);
  });
  it('relance avec une très forte main, tapis si la relance prend tout', () => {
    const d = decider(vue('Ap Ac', 'Ak At 2c'), 0, AUTOMATES[0], suite(3), 120);
    expect(['relancer', 'tapis']).toContain(d.type);
    expect(d.pensee).toBe('forte');
    const t = decider(vue('Ap Ac', 'Ak At 2c', { pot: 100, tapis: 6 }), 0, AUTOMATES[0], suite(3), 120);
    expect(t.type).toBe('tapis');
  });
  it('se couche face à une grosse mise avec une main faible', () => {
    const d = decider(vue('7p 2c', 'Ak Rt 9c', { miseCourante: 18, pot: 20, mise: 0 }), 0, AUTOMATES[1], suite(5), 120);
    expect(d.type).toBe('coucher');
    expect(d.equite).toBeLessThan(0.3);
  });
  it('suit quand la cote le permet, parle quand rien n’est à payer', () => {
    const s = decider(vue('Dp Vp', '10p 9c 2k', { miseCourante: 2, pot: 20 }), 0, AUTOMATES[1], suite(9), 120);
    expect(s.type).toBe('suivre');
    // le hasard du bluff au plus haut : jamais de bluff, on attend
    const p = decider(vue('7p 2c', 'Ak Rt 9c'), 0, AUTOMATES[1], (n) => n - 1, 60);
    expect(p.type).toBe('parole');
  });
  it('bluffe parfois : sans rien en main, le Turc relance quand le hasard tombe bas', () => {
    const b = decider(vue('7p 2c', 'Ak Rt 9c'), 0, AUTOMATES[0], () => 0, 60);
    expect(b.pensee).toBe('bluff');
    expect(['relancer', 'tapis']).toContain(b.type);
    const c = decider(vue('7p 2c', 'Ak Rt 9c', { miseCourante: 10, pot: 12 }), 0, AUTOMATES[0], () => 0, 60);
    expect(c.pensee).toBe('bluff');
  });
});

describe('le conseil au visiteur', () => {
  it('donne ses chances et la cote à battre', () => {
    const c = conseilPoker(vue('Ap Ac', '', { miseCourante: 4, pot: 6, adversaires: 2 }), 0, suite(), 200);
    expect(c.texte).toMatch(/^Contre 2 adversaires, ta main gagne environ \d+ % du temps\. Suivre coûte 4 pour un pot de 6 : il faut gagner 40 % du temps\. Suivre est rentable/);
    const d = conseilPoker(vue('7p 2c', 'Ak Rt 9c', { miseCourante: 18, pot: 20 }), 0, suite(), 200);
    expect(d.texte).toMatch(/coûte plus/);
    const e = conseilPoker(vue('Ap Ac', 'Ak At 2c'), 0, suite(), 100);
    expect(e.texte).toMatch(/^Contre 1 adversaire, .* Parler ne coûte rien ; relancer ferait payer les autres\.$/);
    expect(conseilPoker(vue('7p 2c', 'Ak Rt 9c'), 0, suite(), 100).texte).toMatch(/Parler ne coûte rien\.$/);
  });
});
