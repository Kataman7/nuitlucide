// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { anneeRetour, creerFinal, monterPanneauFinal, niveauAllumage, TEXTES_FINAL } from '../../www/musee/moteur/final.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('le final de 16 h 39', () => {
  it('fait redescendre l’année de 2046 à 2026, et allume le musée en douceur', () => {
    expect(anneeRetour(0)).toBe(2046);
    expect(anneeRetour(1.6)).toBeLessThan(2036);
    expect(anneeRetour(3.2)).toBe(2026);
    expect(anneeRetour(99)).toBe(2026);
    expect(anneeRetour(-1)).toBe(2046);
    expect(niveauAllumage(0)).toBe(0);
    expect(niveauAllumage(1.5)).toBeCloseTo(0.5, 12);
    expect(niveauAllumage(10)).toBe(1);
  });

  it('allume tout le musée, montre la plaque, puis le retour en 2026, puis se retire', () => {
    const torche = creerTorche();
    const element = monterPanneauFinal(document);
    const evenements = [];
    document.addEventListener('final-1639', () => evenements.push('final'));
    const f = creerFinal({ element, torche, doc: document });
    expect(f.maj(0.1)).toBe(false);
    expect(f.niveau).toBe(0);
    expect(f.suivant()).toBe(false);
    expect(f.lancer()).toBe(true);
    expect(f.lancer()).toBe(false);
    expect(evenements).toEqual(['final']);
    expect(element.hidden).toBe(false);
    expect(element.querySelector('.fin-1639-titre').textContent).toBe(TEXTES_FINAL.titre);
    expect(element.querySelector('.fin-1639-texte').textContent).toContain('Pierre-Alain Muller');
    const avant = torche.uniforms.uAmbiance.value.clone();
    expect(f.maj(1.5)).toBe(true);
    expect(torche.zero.value).toBeCloseTo(0.5, 6);
    f.maj(2);
    // tout est révélé : la lumière « révélée » partout, une ambiance plus chaude
    expect(torche.zero.value).toBe(1);
    expect(torche.uniforms.uAmbiance.value.r).toBeGreaterThan(avant.r);
    expect(f.maj(0.1)).toBe(false);
    // le retour : l'année redescend
    element.querySelector('.fin-1639-suite').click();
    expect(f.etape).toBe('retour');
    expect(element.querySelector('.fin-1639-texte').textContent).toBe(TEXTES_FINAL.retour);
    f.maj(0.5);
    const annee = Number(element.querySelector('.fin-1639-titre').textContent);
    expect(annee).toBeLessThan(2046);
    expect(annee).toBeGreaterThan(2026);
    f.maj(5);
    expect(element.querySelector('.fin-1639-titre').textContent).toBe('2026');
    expect(f.suivant()).toBe(true);
    expect(element.hidden).toBe(true);
    expect(f.etape).toBe('fini');
    expect(f.suivant()).toBe(false);
    expect(f.actif).toBe(true);
  });

  it('en mouvement réduit, tout s’allume d’un coup et l’année ne défile pas', () => {
    const torche = creerTorche();
    const f = creerFinal({ element: monterPanneauFinal(document), torche, calme: true, doc: document });
    f.lancer();
    expect(f.niveau).toBe(1);
    f.suivant();
    f.maj(0.5);
    expect(document.querySelector('.fin-1639-titre').textContent).toBe('2026');
    // sans panneau ni document, rien ne casse
    const nu = creerFinal({ element: null, torche: creerTorche(), doc: null });
    expect(nu.lancer()).toBe(true);
    expect(nu.suivant()).toBe(true);
    expect(nu.suivant()).toBe(true);
    expect(vi.isMockFunction(nu.maj)).toBe(false);
  });
});
