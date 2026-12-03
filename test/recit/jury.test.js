// @vitest-environment happy-dom
// La page « Pour le jury » : six visites (le musée et ses cinq défis), chacune avec un
// lien direct, ce qu'il faut regarder et sa preuve. Les liens internes mènent à une
// page qui existe, et chaque ancre du README correspond à un vrai titre du README.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(path.join(racine, 'www', 'jury.html'), 'utf8');
const readme = readFileSync(path.join(racine, 'README.md'), 'utf8');

// Ancre d'un titre telle que GitHub la calcule : minuscules, ponctuation retirée, espaces en tirets.
const ancre = (titre) => titre.trim().toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-');
// Routes servies par le serveur en plus des fichiers de www/ : lues dans src/app.js et ses routeurs.
const sourcesRoutes = ['src/app.js', 'src/labo/routes.js'].map((f) => readFileSync(path.join(racine, f), 'utf8')).join('\n');
const ROUTES = new Set([...sourcesRoutes.matchAll(/\.get\(\s*\[?\s*'(\/[^']*)'/g)].map((m) => m[1]));

function existe(chemin) {
  if (ROUTES.has(chemin)) return true;
  const sansBarre = chemin.replace(/^\//, '');
  const candidats = [sansBarre, `${sansBarre}.html`, path.join(sansBarre, 'index.html')];
  return candidats.some((c) => c && existsSync(path.join(racine, 'www', c)));
}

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
    const titres = new Set(readme.split('\n').filter((l) => /^#{2,3} /.test(l)).map((l) => ancre(l.replace(/^#+ /, ''))));
    const ancres = [...doc.querySelectorAll('a[href^="https://github.com/nuit-lucide/nuitlucide#"]')].map((a) => a.getAttribute('href').split('#')[1]);
    expect(ancres).toHaveLength(6);
    for (const a of ancres) expect(titres.has(a), a).toBe(true);
  });

  it('reste sobre : ni émoji, ni style en ligne, ni script', () => {
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(doc.querySelectorAll('[style]')).toHaveLength(0);
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    const css = doc.querySelector('style').textContent;
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b\d+px\b/i);
  });
});

describe('calcul des ancres', () => {
  it('suit la règle de GitHub', () => {
    expect(ancre("IA qu'à demander (Cyberg)")).toBe('ia-quà-demander-cyberg');
    expect(ancre('Le musée (sujet national)')).toBe('le-musée-sujet-national');
    expect(existe('/n-existe-pas')).toBe(false);
  });
});
