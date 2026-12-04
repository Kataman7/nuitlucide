import { describe, expect, it, vi } from 'vitest';
import { compterParSalle, creerSuivi, PERIODE, sallesDesOeuvres, zoneIci } from '../../www/musee/interface/suivi.js';

const places = [
  { id: 'sante', x0: -17, x1: -3, z0: -21, z1: -10 },
  { id: 'espace', x0: 3, x1: 17, z0: -33, z1: -22 },
];
const plan = {
  places,
  phares: ['p1', 'p2'],
  exposition: [
    { salle: { id: 'sante' }, oeuvres: [{ id: 'a' }, { id: 'b' }] },
    { salle: { id: 'espace' }, oeuvres: [{ id: 'c' }] },
  ],
};
const bus = () => new EventTarget();
const reveil = (doc, id) => doc.dispatchEvent(Object.assign(new Event('souvenir-reveille'), { detail: { id } }));

describe('le suivi de la visite', () => {
  it('reconnaît le hall, la galerie et les salles', () => {
    expect(zoneIci(0, 5, places)).toBe('hall');
    expect(zoneIci(0, -30, places)).toBe('galerie');
    expect(zoneIci(-8, -15, places)).toBe('sante');
    expect(zoneIci(50, 50, places)).toBeNull();
    expect(zoneIci(0, 5)).toBe('hall');
  });

  it('range les œuvres par salle et compte les réveillées', () => {
    const m = sallesDesOeuvres(plan);
    expect(m.get('p1')).toBe('hall');
    expect(m.get('c')).toBe('espace');
    expect(sallesDesOeuvres(null).size).toBe(0);
    const c = compterParSalle(plan, new Set(['a', 'p2']));
    expect(c.get('sante')).toEqual({ total: 2, reveillees: 1 });
    expect(c.get('hall')).toEqual({ total: 2, reveillees: 1 });
    expect(c.get('espace')).toEqual({ total: 1, reveillees: 0 });
  });

  it('relit la salle quatre fois par seconde et garde celles visitées', () => {
    const s = creerSuivi({ doc: bus() });
    const fn = vi.fn();
    s.surChangement(fn);
    expect(s.maj(0.016, 0, 5, places)).toBe(true);
    expect(s.zone).toBe('hall');
    // trop tôt pour relire
    expect(s.maj(0.016, -8, -15, places)).toBe(false);
    expect(s.maj(PERIODE, -8, -15, places)).toBe(true);
    expect(s.zone).toBe('sante');
    // même salle, ou nulle part : rien ne change
    expect(s.maj(PERIODE, -9, -15, places)).toBe(false);
    expect(s.maj(PERIODE, 99, 99, places)).toBe(false);
    expect([...s.visitees]).toEqual(['hall', 'sante']);
    expect(fn).toHaveBeenCalledWith('zone');
  });

  it('compte chaque souvenir réveillé une fois, et repart d’une visite gardée', () => {
    const doc = bus();
    const s = creerSuivi({ doc, depart: { visitees: ['hall'], reveillees: ['a'] } });
    const fn = vi.fn();
    s.surChangement(() => {
      throw new Error('panne');
    });
    s.surChangement(fn);
    reveil(doc, 'a');
    reveil(doc, 'b');
    reveil(doc, undefined);
    expect([...s.reveillees]).toEqual(['a', 'b']);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(s.visitees.has('hall')).toBe(true);
    s.demonter();
    reveil(doc, 'c');
    expect(s.reveillees.has('c')).toBe(false);
    expect(creerSuivi({ doc: null, depart: { visitees: 'abîmé' } }).visitees.size).toBe(0);
  });
});
