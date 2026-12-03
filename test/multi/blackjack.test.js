import { describe, expect, it } from 'vitest';
import { carte, croupierTire, estBlackjack, gain, hasardUniforme, miseValide, nouveauSabot, sauteLaBanque, valeur } from '../../www/musee/multi/blackjack.js';

// cartes de pique : as = 0, 2 = 1, … 10 = 9, valet = 10, dame = 11, roi = 12
const AS = 0;
const SIX = 5;
const SEPT = 6;
const NEUF = 8;
const DIX = 9;
const ROI = 12;

describe('règles du blackjack', () => {
  it('lit une carte', () => {
    expect(carte(0)).toEqual({ rang: 'A', couleur: 'pique' });
    expect(carte(13 + 9)).toEqual({ rang: '10', couleur: 'coeur' });
    expect(carte(51)).toEqual({ rang: 'R', couleur: 'trefle' });
  });

  it('compte l’as à 11 tant que la main ne saute pas', () => {
    expect(valeur([AS, ROI])).toEqual({ total: 21, souple: true });
    expect(valeur([AS, SIX])).toEqual({ total: 17, souple: true });
    expect(valeur([AS, SIX, DIX])).toEqual({ total: 17, souple: false });
    expect(valeur([AS, AS, NEUF])).toEqual({ total: 21, souple: true });
    expect(valeur([ROI, DIX, 1])).toEqual({ total: 22, souple: false });
    expect(estBlackjack([AS, ROI])).toBe(true);
    expect(estBlackjack([SEPT, SEPT, SEPT])).toBe(false);
    expect(sauteLaBanque([ROI, DIX, 1])).toBe(true);
  });

  it('le croupier tire jusqu’à 16 et reste à 17, 17 souple compris', () => {
    expect(croupierTire([ROI, SIX])).toBe(true);
    expect(croupierTire([ROI, SEPT])).toBe(false);
    expect(croupierTire([AS, SIX])).toBe(false);
  });

  it('paie le blackjack 3 pour 2, la victoire 1 pour 1, rend l’égalité', () => {
    expect(gain(10, [AS, ROI], [ROI, NEUF])).toBe(15);
    expect(gain(10, [AS, ROI], [AS, DIX])).toBe(0);
    expect(gain(10, [ROI, NEUF], [AS, DIX])).toBe(-10);
    expect(gain(10, [ROI, DIX, 1], [ROI, SIX, DIX])).toBe(-10);
    expect(gain(10, [ROI, SEPT], [ROI, SIX, DIX])).toBe(10);
    expect(gain(10, [ROI, NEUF], [ROI, SEPT])).toBe(10);
    expect(gain(10, [ROI, SEPT], [ROI, NEUF])).toBe(-10);
    expect(gain(10, [ROI, SEPT], [DIX, SEPT])).toBe(0);
    expect(gain(3, [AS, ROI], [ROI, NEUF])).toBe(4);
  });

  it('mélange un sabot de 6 jeux complet, sans biais de tirage', () => {
    const sabot = nouveauSabot();
    expect(sabot).toHaveLength(312);
    const comptes = new Array(52).fill(0);
    for (const c of sabot) comptes[c] += 1;
    expect(comptes.every((n) => n === 6)).toBe(true);
    expect(nouveauSabot()).not.toEqual(sabot);
    // tirage par rejet : une valeur au-dessus du plafond est rejetée
    const suite = [0xffff_ffff, 7];
    expect(hasardUniforme(3, (t) => (t[0] = suite.shift()))).toBe(1);
    expect(nouveauSabot(() => 0, 1)).toHaveLength(52);
  });

  it('borne les mises à des entiers de 1 à 10', () => {
    expect([1, 10, 5].every(miseValide)).toBe(true);
    expect([0, 11, 2.5, '3', null].some(miseValide)).toBe(false);
  });
});
