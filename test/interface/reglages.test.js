import { describe, expect, it, vi } from 'vitest';
import { CLE, creerReglages, defauts, normaliser, SCHEMA } from '../../www/musee/interface/reglages.js';

const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    m,
  };
};
const fenetreCalme = (calme) => ({ matchMedia: (q) => ({ matches: calme && q.includes('reduce') }) });

describe('les réglages du visiteur', () => {
  it('part des défauts, mouvement réduit si le système le demande', () => {
    expect(creerReglages({ stockage: memoire(), fenetre: fenetreCalme(false) }).valeurs).toEqual(defauts());
    const r = creerReglages({ stockage: memoire(), fenetre: fenetreCalme(true) });
    expect(r.valeurs.mouvementReduit).toBe(true);
    expect(r.valeurs['regard.souris']).toBe(1);
    expect(r.valeurs.voix).toBe('toutes');
  });

  it('ramène chaque valeur dans son domaine', () => {
    expect(normaliser('regard.souris', 9)).toBe(3);
    expect(normaliser('regard.souris', 0)).toBe(0.3);
    expect(normaliser('regard.manette', '1,25')).toBe(1.25);
    expect(normaliser('volume', Number.NaN)).toBeUndefined();
    expect(normaliser('volume', 'abc')).toBeUndefined();
    expect(normaliser('contraste', 'true')).toBe(true);
    expect(normaliser('contraste', 0)).toBe(false);
    expect(normaliser('contraste', 'peut-être')).toBeUndefined();
    expect(normaliser('voix', 'essentielles')).toBe('essentielles');
    expect(normaliser('voix', 'fort')).toBeUndefined();
    expect(normaliser('inconnu', 1)).toBeUndefined();
    expect(Object.keys(SCHEMA)).toContain('vue');
  });

  it('enregistre seulement ce qui diffère des défauts, et prévient les abonnés', () => {
    const stockage = memoire();
    const r = creerReglages({ stockage, fenetre: fenetreCalme(false) });
    const fn = vi.fn();
    const quitter = r.surChangement(fn);
    expect(r.definir('regard.souris', 1.8)).toBe(true);
    expect(r.definir('regard.souris', 1.8)).toBe(false);
    expect(r.definir('voix', 'n’importe')).toBe(false);
    expect(JSON.parse(stockage.getItem(CLE))).toEqual({ 'regard.souris': 1.8 });
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ 'regard.souris': 1.8 }), 'regard.souris');
    expect(Object.isFrozen(r.valeurs)).toBe(true);
    expect(r.lire('regard.souris')).toBe(1.8);
    quitter();
    r.definir('volume', 0.5);
    expect(fn).toHaveBeenCalledTimes(1);
    r.retablir();
    expect(stockage.getItem(CLE)).toBeNull();
    expect(r.valeurs['regard.souris']).toBe(1);
  });

  it('relit ce qui a été gardé, et ignore un stockage abîmé ou bloqué', () => {
    const r = creerReglages({ stockage: memoire({ [CLE]: JSON.stringify({ voix: 'aucune', volume: 7, vue: 'de dos' }) }), fenetre: fenetreCalme(false) });
    expect(r.valeurs.voix).toBe('aucune');
    expect(r.valeurs.volume).toBe(1);
    expect(r.valeurs.vue).toBe('1re');
    expect(creerReglages({ stockage: memoire({ [CLE]: '{pas du json' }) }).valeurs.voix).toBe('toutes');
    expect(creerReglages({ stockage: memoire({ [CLE]: '[1,2]' }) }).valeurs.voix).toBe('toutes');
    const bloque = { getItem: () => { throw new Error('bloqué'); }, setItem: () => { throw new Error('plein'); } };
    const b = creerReglages({ stockage: bloque, fenetre: null });
    expect(b.definir('texte', 'grand')).toBe(true);
    expect(b.valeurs.texte).toBe('grand');
  });

  it('un abonné en panne n’empêche pas les autres', () => {
    const r = creerReglages({ stockage: memoire() });
    const bon = vi.fn();
    r.surChangement(() => {
      throw new Error('panne');
    });
    r.surChangement(bon);
    expect(r.surChangement('pas une fonction')()).toBe(false);
    r.definir('contraste', true);
    expect(bon).toHaveBeenCalledTimes(1);
  });
});
