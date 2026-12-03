// @vitest-environment happy-dom
// La page « Pour le jury » : six visites (le musée et ses cinq défis), chacune avec un
// lien direct, ce qu'il faut regarder et sa preuve. Les liens internes mènent à une
// page qui existe, et chaque ancre du README correspond à un vrai titre du README.
import { beforeAll, describe, expect, it } from 'vitest';
import { ancre, ancresReadme, existe, lire, verifierSobre } from './pages.js';

const html = lire('www', 'jury.html');

let doc;
beforeAll(() => {
  doc = new DOMParser().parseFromString(html, 'text/html');
});

describe('page « Pour le jury »', () => {
  it('est en français, titrée, avec un lien d’évitement vers le contenu', () => {
    expect(doc.documentElement.getAttribute('lang')).toBe('fr');
    expect(doc.title).toBe('Pour le jury · Nuit Lucide');
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('a.skip').getAttribute('href')).toBe('#contenu');
    expect(doc.getElementById('contenu')).not.toBeNull();
  });

  it('présente le musée et ses cinq défis, chacun titré', () => {
    const visites = [...doc.querySelectorAll('ol.jury-visites > li')];
    expect(visites.map((v) => v.id)).toEqual(['musee', 'cgi', 'cyberg', 'data-detective', 'greenskill', 'toyota']);
    for (const v of visites) {
      const titre = doc.getElementById(v.getAttribute('aria-labelledby'));
      expect(titre?.tagName).toBe('H2');
      expect(v.querySelector('.jury-aller a')).not.toBeNull();
      expect(v.querySelector('.jury-regarder').textContent.length).toBeGreaterThan(80);
      expect(v.querySelector('.jury-preuve a')).not.toBeNull();
    }
  });

  it('ne pointe que vers des pages qui existent', () => {
    const internes = [...doc.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href').split('#')[0]);
    expect(internes.length).toBeGreaterThan(5);
    for (const chemin of internes) expect(existe(chemin), chemin).toBe(true);
  });

  it('cite des sections du README qui existent vraiment', () => {
    const titres = ancresReadme();
    const ancres = [...doc.querySelectorAll('a[href^="https://github.com/nuit-lucide/nuitlucide#"]')].map((a) => a.getAttribute('href').split('#')[1]);
    expect(ancres).toHaveLength(6);
    for (const a of ancres) expect(titres.has(a), a).toBe(true);
  });

  it('reste sobre : ni émoji, ni style en ligne, ni script', () => {
    verifierSobre(html, doc, expect);
  });
});

describe('calcul des ancres', () => {
  it('suit la règle de GitHub', () => {
    expect(ancre("IA qu'à demander (Cyberg)")).toBe('ia-quà-demander-cyberg');
    expect(ancre('Le musée (sujet national)')).toBe('le-musée-sujet-national');
    expect(existe('/n-existe-pas')).toBe(false);
  });
});
