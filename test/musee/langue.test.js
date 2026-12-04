// @vitest-environment happy-dom
// La langue des pages du musée (www/langue.js) : bascule, préférence partagée, modèles.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brancherLangue, CLE_LANGUE, DICT_PAGES, langueDe, texte, TEXTES_PAGES, traduire } from '../../www/langue.js';

const PAGE = `<p data-i18n="toutEclairer">Tout éclairer</p>
<span data-i18n="souvenirsReveilles" data-total="40">/ 40 souvenirs réveillés</span>
<p data-i18n="noteLangue" data-lang-seule="en" hidden>Les cartels du musée sont écrits en français.</p>
<p data-i18n="cleInconnue">Reste tel quel</p>
<button id="langue" type="button" lang="en">English</button>`;

afterEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'fr';
  document.body.innerHTML = '';
});

describe('la langue des pages', () => {
  it('a chaque texte en français et en anglais, traduit', () => {
    for (const [cle, [fr, en]] of Object.entries(TEXTES_PAGES)) {
      expect(fr && en, cle).toBeTruthy();
      expect(en, cle).not.toBe(fr);
    }
    expect(Object.keys(DICT_PAGES.en)).toEqual(Object.keys(DICT_PAGES.fr));
  });

  it('remplit les modèles avec leurs valeurs', () => {
    expect(texte('guideEtape', 'en', { titre: 'Aller plus loin', n: 2, total: 7 })).toBe('Aller plus loin · 2 of 7');
    expect(texte('guideEtape', 'de', { titre: 'X', n: 1, total: 2 })).toBe('X · 1 sur 2');
    expect(texte('inconnue')).toBe('');
  });

  it('traduit la page et revient au français', () => {
    document.body.innerHTML = PAGE;
    traduire(document, 'en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('[data-i18n="toutEclairer"]').textContent).toBe('Light everything');
    expect(document.querySelector('[data-total]').textContent).toBe('/ 40 memories awakened');
    expect(document.querySelector('[data-lang-seule]').hidden).toBe(false);
    expect(document.querySelector('[data-i18n="cleInconnue"]').textContent).toBe('Reste tel quel');
    expect(document.getElementById('langue').textContent).toBe('Français');
    expect(document.getElementById('langue').lang).toBe('fr');
    traduire(document, 'fr');
    expect(document.querySelector('[data-total]').textContent).toBe('/ 40 souvenirs réveillés');
    expect(document.querySelector('[data-lang-seule]').hidden).toBe(true);
    expect(langueDe(document)).toBe('fr');
  });

  it('suit la préférence de l’accueil, bascule au bouton et le fait savoir', () => {
    document.body.innerHTML = PAGE;
    localStorage.setItem(CLE_LANGUE, 'en');
    const langue = brancherLangue(document);
    expect(langue.lang).toBe('en');
    expect(langueDe(document)).toBe('en');
    const vu = vi.fn();
    document.addEventListener('langue-changee', vu);
    document.getElementById('langue').click();
    expect(langue.lang).toBe('fr');
    expect(localStorage.getItem(CLE_LANGUE)).toBe('fr');
    expect(vu.mock.calls[0][0].detail).toEqual({ lang: 'fr' });
    document.removeEventListener('langue-changee', vu);
  });

  it('tient sans stockage et sans bouton', () => {
    document.body.innerHTML = '<p data-i18n="carnet">Carnet</p>';
    const bloque = { getItem: () => { throw new Error('bloqué'); }, setItem: () => { throw new Error('bloqué'); } };
    expect(brancherLangue(document, { stockage: bloque }).lang).toBe('fr');
    document.body.innerHTML = PAGE;
    const langue = brancherLangue(document, { stockage: bloque });
    document.getElementById('langue').click();
    expect(langue.lang).toBe('en');
    traduire(document, 'en');
    document.body.innerHTML = '<p data-i18n="carnet">Carnet</p>';
    traduire(document, 'en');
    expect(document.querySelector('p').textContent).toBe('Notebook');
  });
});
