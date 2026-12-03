// @vitest-environment happy-dom
// La page « Pour le jury » : six visites (le musée et ses cinq défis), chacune avec un
// lien direct, ce qu'il faut regarder et sa preuve. Les liens internes mènent à une
// page qui existe, et chaque ancre du README correspond à un vrai titre du README.
import { describe, expect, it } from 'vitest';
import { analyser, ancre, existe, lire, verifierAncresReadme, verifierEntete, verifierLiensInternes, verifierSobre } from './pages.js';

const html = lire('www', 'jury.html');

const doc = analyser(html);

describe('page « Pour le jury »', () => {
  it('est en français, titrée, avec un lien d’évitement vers le contenu', () => {
    verifierEntete(doc, 'Pour le jury · Nuit Lucide', expect);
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
    expect(verifierLiensInternes(doc, expect)).toBeGreaterThan(5);
  });

  it('cite des sections du README qui existent vraiment', () => {
    expect(verifierAncresReadme(doc, expect)).toBe(6);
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
