// @vitest-environment happy-dom
// La page « Sobriété » (GreenSkill) : le poids mesuré d'une visite, les gains de la nuit avec
// leur preuve, ce qu'il reste à gagner et la méthode. Liens internes vers des pages qui existent,
// ancres du README réelles, commande de mesure qui cite les options de l'outil.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { lireArguments } from '../../greenskill/skills/greenskill-mesurer/scripts/mesurer.mjs';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(path.join(racine, 'www', 'sobriete.html'), 'utf8');
const readme = readFileSync(path.join(racine, 'README.md'), 'utf8');
const ancre = (titre) => titre.trim().toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-');
const sourcesRoutes = ['src/app.js', 'src/labo/routes.js'].map((f) => readFileSync(path.join(racine, f), 'utf8')).join('\n');
const ROUTES = new Set([...sourcesRoutes.matchAll(/\.get\(\s*\[?\s*'(\/[^']*)'/g)].map((m) => m[1]));
const existe = (chemin) => {
  if (ROUTES.has(chemin)) return true;
  const sansBarre = chemin.replace(/^\//, '');
  return [sansBarre, `${sansBarre}.html`, path.join(sansBarre, 'index.html')].some((c) => c && existsSync(path.join(racine, 'www', c)));
};

let doc;
beforeAll(() => {
  doc = new DOMParser().parseFromString(html, 'text/html');
});

describe('page « Sobriété »', () => {
  it('est en français, titrée, avec un lien d’évitement', () => {
    expect(doc.documentElement.getAttribute('lang')).toBe('fr');
    expect(doc.title).toBe('Sobriété · Nuit Lucide');
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('a.skip').getAttribute('href')).toBe('#contenu');
  });

  it('donne le poids mesuré de chaque page, à la première visite et à la suivante', () => {
    const lignes = [...doc.querySelectorAll('.sobriete-poids tbody tr')];
    expect(lignes).toHaveLength(4);
    for (const l of lignes) {
      const [premiere, suivante] = [...l.querySelectorAll('td')].map((c) => c.textContent);
      expect(premiere).toMatch(/\d+ Ko, \d+ fichiers/);
      expect(suivante).toMatch(/\d+ Ko/);
    }
    expect(doc.querySelector('.sobriete-poids caption').textContent.length).toBeGreaterThan(20);
    expect(html).toMatch(/3 décembre 2026/);
  });

  it('présente chaque gain avec un chiffre et sa preuve', () => {
    const gains = [...doc.querySelectorAll('.sobriete-gains > li')];
    expect(gains.length).toBeGreaterThanOrEqual(5);
    for (const g of gains) {
      expect(g.querySelector('h3')).not.toBeNull();
      expect(g.querySelector('.sobriete-chiffre').textContent).toMatch(/\d/);
      expect(g.querySelector('.sobriete-preuve').textContent).toMatch(/^Preuve/);
    }
  });

  it('dit ce qu’il reste à gagner, et comment refaire la mesure', () => {
    expect(doc.getElementById('reste')).not.toBeNull();
    const commande = [...doc.querySelectorAll('#methode ~ p code')].map((c) => c.textContent).find((c) => c.includes('mesurer.mjs'));
    const options = lireArguments(commande.match(/"[^"]*"|\S+/g).slice(2).map((a) => a.replaceAll('"', '')));
    expect(options).toMatchObject({ url: 'https://nuitlucide.fr/musee/', cliquer: '#entrer', attenteMs: 15000 });
  });

  it('ne pointe que vers des pages et des sections du README qui existent', () => {
    const internes = [...doc.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href').split(/[?#]/)[0]);
    for (const chemin of internes) expect(existe(chemin), chemin).toBe(true);
    const titres = new Set(readme.split('\n').filter((l) => /^#{2,3} /.test(l)).map((l) => ancre(l.replace(/^#+ /, ''))));
    const ancres = [...doc.querySelectorAll('a[href^="https://github.com/nuit-lucide/nuitlucide#"]')].map((a) => a.getAttribute('href').split('#')[1]);
    expect(ancres.length).toBeGreaterThan(0);
    for (const a of ancres) expect(titres.has(a), a).toBe(true);
  });

  it('reste sobre : ni émoji, ni style en ligne, ni script, et seulement des jetons de style', () => {
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(doc.querySelectorAll('[style]')).toHaveLength(0);
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    expect(doc.querySelector('style').textContent).not.toMatch(/#[0-9a-f]{3,8}\b|\b\d+px\b/i);
  });
});
