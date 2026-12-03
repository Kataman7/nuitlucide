// Le musée de 2046 couvre 2026 → 2046 : plus aucun texte public ne le fait commencer en
// 2006. Seules les racines, des réussites réelles et datées, gardent leurs années.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chargerMusee, lireEditions, lireSite } from '../../src/data/musee.js';
import { renderCredits } from '../../src/musee/credits.js';
import { renderConfidentialite, renderMentions } from '../../src/musee/legal.js';
import { renderVisite } from '../../src/musee/visite.js';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (...p) => readFileSync(path.join(racine, ...p), 'utf8');
// Les racines gardent leurs années réelles ; les cartes d'éditions citent le sujet tel que
// publié (src/data/editions.json, tenu à part).
const sansRacines = (html) => html
  .replace(/<aside class="cartel-racine"[\s\S]*?<\/aside>/g, '')
  .replace(/<article id="edition-[\s\S]*?<\/article>/g, '');
const musee = chargerMusee();
const site = lireSite();

describe('la période du musée', () => {
  it('est 2026 → 2046 dans l’accueil, en français et en anglais', () => {
    expect(lire('www', 'index.html')).toContain('de 2026 à 2046');
    expect(lire('www', 'app.js')).toContain('from 2026 to 2046');
  });

  it('ne commence plus en 2006 dans aucun texte public du musée', () => {
    const textes = {
      accueil: lire('www', 'index.html'),
      dictionnaire: lire('www', 'app.js'),
      machine: lire('www', 'machine.html') + lire('www', 'machine.js'),
      planche: lire('www', 'planche.html'),
      salles: lire('src', 'data', 'salles.json'),
      visite: sansRacines(renderVisite(musee, lireEditions())),
      mentions: renderMentions(site),
      confidentialite: renderConfidentialite(site),
    };
    for (const [nom, texte] of Object.entries(textes)) expect(texte, nom).not.toMatch(/2006/);
  });

  it('garde les années réelles dans les racines et les crédits', () => {
    expect(renderVisite(musee, lireEditions())).toContain('Ses racines');
    expect(renderCredits(musee)).toContain('racine de');
  });
});
