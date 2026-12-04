// @vitest-environment happy-dom
// Le carnet de visite (www/succes.js) : quinze succès, des jetons une seule fois chacun.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerCaisse, JETONS_DEPART } from '../../www/jetons.js';
import { CLE, creerCarnet, NOMBRE_VISITES, SUCCES, succes } from '../../www/succes.js';

afterEach(() => localStorage.clear());

describe('le carnet de visite', () => {
  it('compte de 12 à 15 succès, chacun nommé, décrit et payé en jetons', () => {
    expect(SUCCES.length).toBeGreaterThanOrEqual(12);
    expect(SUCCES.length).toBeLessThanOrEqual(15);
    expect(new Set(SUCCES.map((s) => s.id)).size).toBe(SUCCES.length);
    for (const s of SUCCES) {
      expect(s.titre && s.description, s.id).toBeTruthy();
      expect(Number.isInteger(s.jetons) && s.jetons >= 1, s.id).toBe(true);
    }
  });

  it('débloque un succès une seule fois, paie ses jetons et le fait savoir', () => {
    const caisse = creerCaisse();
    const carnet = creerCarnet(localStorage, { caisse });
    const vu = vi.fn();
    document.addEventListener('succes-debloque', vu);
    expect(carnet.debloquer('jackpot')).toBe(true);
    expect(carnet.debloquer('jackpot')).toBe(false);
    expect(carnet.debloquer('inconnu')).toBe(false);
    expect(caisse.solde).toBe(JETONS_DEPART + 2);
    expect(caisse.historique.at(-1)).toEqual({ n: 2, motif: 'succès : Jackpot' });
    expect(vu).toHaveBeenCalledTimes(1);
    expect(vu.mock.calls[0][0].detail).toEqual({ id: 'jackpot', titre: 'Jackpot', jetons: 2 });
    expect(carnet.acquis('jackpot')).toBe(true);
    expect(creerCarnet(localStorage, { caisse }).debloques).toEqual(['jackpot']);
    document.removeEventListener('succes-debloque', vu);
  });

  it('compte les visites guidées finies, et débloque l’habitué à la cinquième', () => {
    const carnet = creerCarnet(localStorage, { caisse: creerCaisse(), cible: null });
    expect(carnet.visiteFinie(null)).toBe(false);
    carnet.visiteFinie('a');
    carnet.visiteFinie('a');
    expect(carnet.debloques).toEqual(['visite-guidee']);
    for (let i = 1; i < NOMBRE_VISITES; i += 1) carnet.visiteFinie(`v${i}`);
    expect(carnet.acquis('cinq-visites')).toBe(true);
    expect(carnet.total).toBe(SUCCES.length);
  });

  it('repart d’un carnet vide si le stockage est illisible, et ignore les succès inconnus', () => {
    localStorage.setItem(CLE, '{pas du json');
    expect(creerCarnet(localStorage, { caisse: creerCaisse() }).debloques).toEqual([]);
    localStorage.setItem(CLE, JSON.stringify({ debloques: ['jackpot', 'disparu', 3], visites: 'non' }));
    expect(creerCarnet(localStorage, { caisse: creerCaisse() }).debloques).toEqual(['jackpot']);
  });

  it('tient en mémoire quand le stockage est bloqué', () => {
    const bloque = { getItem: () => null, setItem: () => { throw new Error('bloqué'); } };
    const carnet = creerCarnet(bloque, { caisse: creerCaisse(bloque) });
    expect(carnet.debloquer('pythie')).toBe(true);
    expect(carnet.acquis('pythie')).toBe(true);
  });

  it('offre aux modules 3D un carnet partagé', () => {
    expect(succes.debloquer('blackjack')).toBe(true);
    expect(succes.acquis('blackjack')).toBe(true);
    expect(succes.visiteFinie('aller-plus-loin')).toBe(true);
    expect(creerCaisse().historique.map((m) => m.motif)).toContain('succès : Trois contre deux');
  });
});
