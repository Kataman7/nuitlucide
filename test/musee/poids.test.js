// Budget du premier écran : l'accueil pèse moins de 200 Ko avant le clic, sans Three.js.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const poids = (...p) => statSync(path.join(racine, ...p)).size;
const BUDGET = 200 * 1024;
const css = readFileSync(path.join(racine, 'www', 'styles.css'), 'utf8');
const polices = [...css.matchAll(/url\('\/vendor\/fontsource-variable\/([^']+\.woff2)'\)/g)].map((m) => m[1]);

describe('premier écran de l’accueil', () => {
  const html = readFileSync(path.join(racine, 'www', 'index.html'), 'utf8');

  it('ne charge que des fichiers à nous, sans Three.js', () => {
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(css).not.toMatch(/url\(['"]?https?:/);
    expect(html).not.toMatch(/three/i);
  });

  it('déclare deux polices, en latin seulement, sans feuille importée en chaîne', () => {
    expect(css).not.toMatch(/@import/);
    expect(polices).toHaveLength(2);
    for (const p of polices) {
      expect(p).toMatch(/-latin-/);
      expect(existsSync(path.join(racine, 'node_modules', '@fontsource-variable', p)), p).toBe(true);
    }
  });

  it('pèse moins de 200 Ko : page, styles, scripts, polices et image du hall', () => {
    const fichiers = [
      poids('www', 'index.html'),
      poids('www', 'styles.css'),
      poids('www', 'app.js'),
      poids('www', 'lampe.js'),
      poids('www', 'code.js'),
      poids('www', 'hasard.js'),
      poids('www', 'assets', 'hall-musee.webp'),
      ...polices.map((p) => poids('node_modules', '@fontsource-variable', p)),
    ];
    const total = fichiers.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(BUDGET);
  });
});
