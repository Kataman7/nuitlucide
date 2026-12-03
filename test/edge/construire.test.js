import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { COPIES, ENTETES_DIRECTS, aGarder, construire } from '../../edge/construire.js';

const dossiers = [];
afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
});

function racineFactice() {
  const racine = mkdtempSync(path.join(tmpdir(), 'edge-'));
  dossiers.push(racine);
  const ecrire = (rel, texte) => {
    mkdirSync(path.dirname(path.join(racine, rel)), { recursive: true });
    writeFileSync(path.join(racine, rel), texte);
  };
  ecrire('www/index.html', '<h1>accueil</h1>');
  ecrire('www/musee/index.html', '<h1>musée</h1>');
  ecrire('www/.DS_Store', 'x');
  ecrire('node_modules/three/build/three.module.js', 'export {}');
  ecrire('node_modules/three/examples/jsm/controls/PointerLockControls.js', 'export {}');
  ecrire('node_modules/@fontsource-variable/commissioner/index.css', '@font-face{}');
  return racine;
}

describe('construction de edge/dist', () => {
  it('place le site et les bibliothèques aux adresses du serveur', () => {
    const racine = racineFactice();
    const r = construire({ racine });
    const lire = (rel) => readFileSync(path.join(r.sortie, rel), 'utf8');
    expect(lire('index.html')).toBe('<h1>accueil</h1>');
    expect(lire('musee/index.html')).toBe('<h1>musée</h1>');
    expect(lire('vendor/three/three.module.js')).toBe('export {}');
    expect(lire('vendor/three/addons/controls/PointerLockControls.js')).toBe('export {}');
    expect(lire('vendor/fontsource-variable/commissioner/index.css')).toBe('@font-face{}');
    expect(lire('_headers')).toBe(ENTETES_DIRECTS);
    expect(existsSync(path.join(r.sortie, '.DS_Store'))).toBe(false);
    // @fontsource (non variable) est absent : il est sauté sans erreur.
    expect(r.copies).toEqual(['.', 'vendor/three', 'vendor/three/addons', 'vendor/fontsource-variable']);
    expect(r.fichiers).toBe(7);
    // La liste des fichiers que sert le Worker : ni /vendor/ (servi sans lui) ni les fichiers de réglage.
    expect(JSON.parse(lire('_fichiers.json'))).toEqual(['/index.html', '/musee/index.html']);
    expect(r.octets).toBeGreaterThan(0);
  });

  it('repart de zéro à chaque construction', () => {
    const racine = racineFactice();
    const sortie = path.join(racine, 'sortie');
    construire({ racine, sortie });
    writeFileSync(path.join(sortie, 'ancien.txt'), 'x');
    construire({ racine, sortie });
    expect(existsSync(path.join(sortie, 'ancien.txt'))).toBe(false);
  });

  it('écarte les fichiers trop gros pour l’edge', () => {
    const racine = racineFactice();
    expect(aGarder(path.join(racine, 'www'))).toBe(true);
    expect(aGarder(path.join(racine, 'www', 'index.html'))).toBe(true);
    expect(aGarder(path.join(racine, 'www', '.DS_Store'))).toBe(false);
  });

  it('suit les montages /vendor de src/app.js', () => {
    const app = readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8');
    for (const [source, destination] of COPIES.slice(1)) {
      const montage = `/${destination}`;
      expect(app, montage).toContain(`'${montage}'`);
      expect(source.startsWith('node_modules/')).toBe(true);
    }
  });
});
