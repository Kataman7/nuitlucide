import { describe, expect, it } from 'vitest';
import { conseilBase, phraseConseil, probaSauter } from '../../www/musee/casino/regles/conseil.js';

const C = { A: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9, V: 10, D: 11, R: 12 };

describe('risque de sauter', () => {
  it('aucun risque sous 12 points', () => {
    expect(probaSauter([C[5], C[6]])).toBe(0);
  });
  it('20 points : seul un As sauve', () => {
    // il reste 8 As sur 102 cartes hors de vue (deux paquets, deux dix vus)
    expect(probaSauter([C[10], C.R])).toBeCloseTo(94 / 102, 5);
  });
  it('compte les cartes vues sur la table, jamais le sabot', () => {
    const seul = probaSauter([C[10], C[6]]);
    // si quatre dix sont déjà sur la table, le risque baisse
    const avecDix = probaSauter([C[10], C[6]], [C[10], C[6], 13 + C[10], 26 + C.R, 39 + C.V, null]);
    expect(avecDix).toBeLessThan(seul);
  });
  it('une main souple ne saute jamais sur une carte', () => {
    expect(probaSauter([C.A, C[6]])).toBe(0);
  });
  it('rien hors de vue : zéro', () => {
    expect(probaSauter([C[10], C[6]], [], 0)).toBe(0);
  });
});

describe('stratégie de base', () => {
  it.each([
    [[C[10], C[7]], C.A, 'rester'],
    [[C[10], C[6]], C[6], 'rester'],
    [[C[10], C[6]], C[7], 'tirer'],
    [[C[10], C[2]], C[4], 'rester'],
    [[C[10], C[2]], C[2], 'tirer'],
    [[C[5], C[6]], C.R, 'doubler'],
    [[C[5], C[6]], C.A, 'tirer'],
    [[C[4], C[6]], C[9], 'doubler'],
    [[C[4], C[6]], C.R, 'tirer'],
    [[C[4], C[5]], C[4], 'doubler'],
    [[C[4], C[5]], C[2], 'tirer'],
    [[C[3], C[4]], C[6], 'tirer'],
    [[C.A, C[8]], C[6], 'rester'],
    [[C.A, C[7]], C[4], 'doubler'],
    [[C.A, C[7]], C[7], 'rester'],
    [[C.A, C[7]], C[10], 'tirer'],
    [[C.A, C[6]], C[4], 'doubler'],
    [[C.A, C[6]], C[8], 'tirer'],
    [[C.A, C[4]], C[5], 'doubler'],
    [[C.A, C[4]], C[3], 'tirer'],
    [[C.A, C[2]], C[6], 'doubler'],
    [[C.A, C[2]], C[4], 'tirer'],
  ])('main %j contre %i : %s', (main, croupier, geste) => {
    expect(conseilBase(main, croupier)).toBe(geste);
  });
  it('sans deux cartes, on ne double pas : on tire, ou on reste sur 18 souple', () => {
    expect(conseilBase([C[2], C[3], C[6]], C[5])).toBe('tirer');
    expect(conseilBase([C.A, C[3], C[4]], C[4])).toBe('rester');
  });
});

describe('la phrase du croupier', () => {
  it('donne le geste et le risque chiffré', () => {
    const r = phraseConseil([C[10], C[6]], C.R, [C[10], C[6], C.R]);
    expect(r.geste).toBe('tirer');
    expect(r.texte).toMatch(/^Avec 16 contre un roi, je tirerais\. Risque de sauter si vous tirez : \d+ %\.$/);
  });
  it('dit quand aucune carte ne fait sauter, et accorde « une dame »', () => {
    expect(phraseConseil([C[5], C[6]], C.D, []).texte).toBe('Avec 11 contre une dame, je doublerais. Aucune carte ne peut vous faire sauter.');
    expect(phraseConseil([C.A, C[6]], C.A, []).texte).toMatch(/^Avec 17 souple contre un As/);
  });
});
