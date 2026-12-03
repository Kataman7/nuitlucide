import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { aiguiller, candidats } from '../../edge/aiguillage.js';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Routes du serveur qui laissent passer le navigateur vers le fichier statique (elles ne
// répondent qu'à curl) : l'edge peut servir le fichier à leur place.
const TERMINAL_SEULEMENT = new Set(['/', '/stats', '/labo', '/labo/']);

function sources(dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return sources(chemin);
    return nom.endsWith('.js') ? [chemin] : [];
  });
}

// Chemins littéraux des routes GET du serveur : app.get('/x', …), routeur.get(['/a', '/b'], …).
function routesServeur() {
  const chemins = new Set();
  for (const fichier of sources(path.join(racine, 'src'))) {
    const texte = readFileSync(fichier, 'utf8');
    for (const [, premier] of texte.matchAll(/\b(?:app|routeur|router)\.get\(\s*(\[[^\]]*\]|'[^']*')/g)) {
      for (const [, chemin] of premier.matchAll(/'([^']*)'/g)) chemins.add(chemin);
    }
  }
  return [...chemins];
}

describe('accord entre l’edge et les routes du serveur', () => {
  const routes = routesServeur();

  it('trouve les routes du serveur', () => {
    expect(routes).toEqual(expect.arrayContaining(['/', '/visite', '/api/musee', '/sante', '/m']));
  });

  it('aucune route du serveur n’est masquée par un fichier de www/ que l’edge servirait', () => {
    const masquees = [];
    for (const chemin of routes) {
      if (chemin.includes(':') || TERMINAL_SEULEMENT.has(chemin)) continue;
      const route = aiguiller({ methode: 'GET', url: new URL(`https://nuitlucide.fr${chemin}`), entetes: new Headers({ accept: 'text/html', 'user-agent': 'Mozilla/5.0' }) });
      if (route.type !== 'statique') continue;
      const fichier = candidats(chemin).find(({ fichier: f }) => existsSync(path.join(racine, 'www', f)));
      if (fichier) masquees.push(`${chemin} (www${fichier.fichier})`);
    }
    // Si ce test casse : renommer le fichier de www/, ou ajouter la route aux routes vivantes de edge/aiguillage.js.
    expect(masquees).toEqual([]);
  });
});
