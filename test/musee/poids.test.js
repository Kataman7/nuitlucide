// Budget du premier écran : l'accueil pèse moins de 200 Ko avant le clic, sans Three.js.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const poids = (...p) => statSync(path.join(racine, ...p)).size;
const BUDGET = 200 * 1024;

describe('premier écran de l’accueil', () => {
  const html = readFileSync(path.join(racine, 'www', 'index.html'), 'utf8');
  const css = readFileSync(path.join(racine, 'www', 'styles.css'), 'utf8');

  it('ne charge que des fichiers à nous, sans Three.js', () => {
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(css).not.toMatch(/url\(['"]?https?:/);
    expect(html).not.toMatch(/three/i);
  });

  it('pèse moins de 200 Ko : page, styles, scripts, polices et image du hall', () => {
    const fichiers = [
      poids('www', 'index.html'),
      poids('www', 'styles.css'),
      poids('www', 'app.js'),
      poids('www', 'lampe.js'),
      poids('www', 'assets', 'hall-musee.webp'),
      poids('node_modules', '@fontsource-variable', 'commissioner', 'flar.css'),
      poids('node_modules', '@fontsource-variable', 'commissioner', 'files', 'commissioner-latin-flar-normal.woff2'),
      poids('node_modules', '@fontsource-variable', 'atkinson-hyperlegible-next', 'wght.css'),
      poids('node_modules', '@fontsource-variable', 'atkinson-hyperlegible-next', 'files', 'atkinson-hyperlegible-next-latin-wght-normal.woff2'),
    ];
    const total = fichiers.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(BUDGET);
  });
});
