// Outils communs aux tests des pages du récit (/jury, /sobriete) : ancres du README calculées
// comme GitHub, routes servies par le serveur, existence d'une page interne.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const lire = (...chemin) => readFileSync(path.join(racine, ...chemin), 'utf8');

/** Document d'une page HTML (DOMParser de l'environnement happy-dom). */
export const analyser = (html) => new DOMParser().parseFromString(html, 'text/html');

/** Ancre d'un titre telle que GitHub la calcule : minuscules, ponctuation retirée, espaces en tirets. */
export const ancre = (titre) => titre.trim().toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-');

/** Ancres de tous les titres de niveau 2 et 3 du README. */
export const ancresReadme = () => new Set(lire('README.md').split('\n').filter((l) => /^#{2,3} /.test(l)).map((l) => ancre(l.replace(/^#+ /, ''))));

// Routes servies par le serveur en plus des fichiers de www/ : lues dans src/app.js et ses routeurs.
const sourcesRoutes = ['src/app.js', 'src/labo/routes.js'].map((f) => lire(f)).join('\n');
export const ROUTES = new Set([...sourcesRoutes.matchAll(/\.get\(\s*\[?\s*'(\/[^']*)'/g)].map((m) => m[1]));

/** Vrai si une adresse interne mène à une route du serveur ou à un fichier de www/. */
export function existe(chemin) {
  if (ROUTES.has(chemin)) return true;
  const sansBarre = chemin.replace(/^\//, '');
  const candidats = [sansBarre, `${sansBarre}.html`, path.join(sansBarre, 'index.html')];
  return candidats.some((c) => c && existsSync(path.join(racine, 'www', c)));
}

/** Une page du site : en français, titrée, un seul h1, un lien d'évitement vers le contenu. */
export function verifierEntete(doc, titre, expect) {
  expect(doc.documentElement.getAttribute('lang')).toBe('fr');
  expect(doc.title).toBe(titre);
  expect(doc.querySelectorAll('h1')).toHaveLength(1);
  expect(doc.querySelector('a.skip').getAttribute('href')).toBe('#contenu');
  expect(doc.getElementById('contenu')).not.toBeNull();
}

/** Liens internes vers des pages qui existent ; rend le nombre de liens internes vérifiés. */
export function verifierLiensInternes(doc, expect) {
  const internes = [...doc.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href').split(/[?#]/)[0]);
  for (const chemin of internes) expect(existe(chemin), chemin).toBe(true);
  return internes.length;
}

/** Ancres du README citées par la page, toutes réelles ; rend leur nombre. */
export function verifierAncresReadme(doc, expect) {
  const titres = ancresReadme();
  const ancres = [...doc.querySelectorAll('a[href^="https://github.com/nuit-lucide/nuitlucide#"]')].map((a) => a.getAttribute('href').split('#')[1]);
  for (const a of ancres) expect(titres.has(a), a).toBe(true);
  return ancres.length;
}

/** Une page sobre : ni émoji, ni style en ligne, ni script, et une feuille locale faite de jetons. */
export function verifierSobre(html, doc, expect) {
  expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  expect(doc.querySelectorAll('[style]')).toHaveLength(0);
  expect(doc.querySelectorAll('script')).toHaveLength(0);
  expect(doc.querySelector('style').textContent).not.toMatch(/#[0-9a-f]{3,8}\b|\b\d+px\b/i);
}
