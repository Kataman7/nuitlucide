// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { CLE, creerDidacticiel, dejaVu, ETAPES } from '../../www/musee/interface/didacticiel.js';

const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};
const reveil = () => document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));

describe('le didacticiel de la première visite', () => {
  let ui;
  beforeEach(() => {
    document.body.innerHTML = '<div class="ui"></div>';
    ui = document.querySelector('.ui');
  });

  it('ne revient pas une fois vu, ni sans calque', () => {
    expect(creerDidacticiel({ doc: document, conteneur: ui, stockage: memoire({ [CLE]: '1' }) })).toBeNull();
    expect(creerDidacticiel({ doc: document, conteneur: null, stockage: memoire() })).toBeNull();
    expect(dejaVu({ getItem: () => { throw new Error('bloqué'); } })).toBe(false);
  });

  it('enchaîne lampe, œuvre, course et plan, chacune dès que le geste est fait', () => {
    const stockage = memoire();
    let allumee = true;
    let carte = false;
    const d = creerDidacticiel({ doc: document, conteneur: ui, stockage, lampe: () => allumee, carteOuverte: () => carte });
    expect(d.element.hidden).toBe(true);
    expect(d.maj(1)).toBe(false);
    expect(d.demarrer()).toBe(true);
    expect(d.demarrer()).toBe(false);
    expect(d.element.hidden).toBe(false);
    expect(d.element.querySelector('.nl-touche').textContent).toBe('F');
    expect(d.element.querySelector('.nl-etape').textContent).toBe(`1/${ETAPES.length}`);
    expect(d.maj(0.1)).toBe(false);
    allumee = false;
    expect(d.maj(0.1)).toBe(true);
    expect(d.etape).toBe('oeuvre');
    expect(d.element.querySelector('.nl-touche').hidden).toBe(true);
    reveil();
    d.maj(0.1);
    expect(d.etape).toBe('courir');
    // marcher ne suffit pas, courir oui
    d.maj(0.1, 0, 0);
    expect(d.maj(0.1, 0, -0.26)).toBe(false);
    expect(d.maj(0.1, 0, -0.76)).toBe(true);
    expect(d.etape).toBe('plan');
    carte = true;
    d.maj(0.1);
    expect(d.fini).toBe(true);
    expect(d.actif).toBe(false);
    expect(stockage.m.get(CLE)).toBe('1');
    expect(ui.querySelector('.nl-didacticiel')).toBeNull();
    expect(d.passer()).toBe(false);
  });

  it('chaque consigne passe d’elle-même ; le temps s’arrête quand une fenêtre est ouverte', () => {
    let pause = true;
    const d = creerDidacticiel({ doc: document, conteneur: ui, stockage: memoire(), enPause: () => pause });
    d.demarrer();
    expect(d.maj(60)).toBe(false);
    pause = false;
    for (const e of ETAPES) {
      expect(d.etape).toBe(e.id);
      d.maj(e.duree);
    }
    expect(d.fini).toBe(true);
    expect(ETAPES.reduce((s, e) => s + e.duree, 0)).toBeLessThanOrEqual(20);
  });

  it('suit le clavier, la manette ou le tactile', () => {
    const d = creerDidacticiel({ doc: document, conteneur: ui, stockage: memoire(), mode: 'tactile' });
    d.demarrer();
    expect(d.element.querySelector('.nl-consigne').textContent).toContain('Glisse');
    expect(d.element.querySelector('.nl-passer').textContent).toBe('Passer');
    // sur tactile, regarder autour de soi valide la première consigne
    d.maj(0.1, 0, 0, 0);
    expect(d.maj(0.1, 0, 0, 0.5)).toBe(true);
    expect(d.changerMode('tactile')).toBe(false);
    expect(d.changerMode('inconnu')).toBe(false);
    expect(d.changerMode('manette')).toBe(true);
    expect(d.mode).toBe('manette');
    d.maj(10);
    expect(d.element.querySelector('.nl-touche').textContent).toBe('Courir');
    d.changerMode('clavier');
    expect(d.element.querySelector('.nl-touche').textContent).toBe('Maj');
    expect(d.element.querySelector('.nl-passer').textContent).toBe('Passer (H)');
  });

  it('« Passer » arrête tout, même si le stockage est bloqué', () => {
    const d = creerDidacticiel({ doc: document, conteneur: ui, stockage: { getItem: () => null, setItem: () => { throw new Error('plein'); } } });
    d.demarrer();
    d.element.querySelector('.nl-passer').click();
    expect(d.fini).toBe(true);
    d.demonter();
  });
});
