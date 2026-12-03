import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/logs/logger.js';
import { creerLimite, creerStockage, dossierDonnees, visiteurDe } from '../../src/mcp/stockage.js';
import { dossierTemporaire } from './dossier.js';

describe('stockage', () => {
  it('choisit un dossier inscriptible', () => {
    expect(dossierDonnees({ DONNEES_DIR: '/d' })).toBe('/d');
    expect(dossierDonnees({ LOG_FILE: path.join('journaux', 'app.log') })).toBe('journaux');
    expect(path.basename(dossierDonnees({}))).toBe('var');
  });

  it('écrit, relit, met de côté un fichier abîmé et signale un disque refusé', () => {
    const dossier = dossierTemporaire();
    const fichier = path.join(dossier, 'sous', 'x.json');
    const s = creerStockage({ fichier, defaut: () => ({ n: 0 }) });
    s.ecrire({ n: 3 });
    expect(creerStockage({ fichier, defaut: () => ({ n: 0 }) }).lire()).toEqual({ n: 3 });
    writeFileSync(fichier, '{pas du json');
    const logger = createLogger();
    expect(creerStockage({ fichier, defaut: () => ({ n: 0 }), logger }).lire()).toEqual({ n: 0 });
    expect(readFileSync(`${fichier}.abime`, 'utf8')).toBe('{pas du json');
    writeFileSync(fichier, '{"n":"non"}');
    expect(creerStockage({ fichier, defaut: () => ({ n: 1 }), valide: (v) => Number.isInteger(v.n), logger }).lire()).toEqual({ n: 1 });

    // Un « dossier » qui est en réalité un fichier : l'écriture échoue, le service continue.
    const impossible = creerStockage({ fichier: path.join(fichier, 'y.json'), defaut: () => ({ n: 0 }), logger });
    impossible.ecrire({ n: 9 });
    expect(impossible.lire()).toEqual({ n: 9 });
    expect(impossible.persistant()).toBe(false);
    expect(logger.list({ component: 'stockage' }).length).toBeGreaterThanOrEqual(3);

    const memoire = creerStockage({ defaut: () => ({ n: 0 }) });
    memoire.ecrire({ n: 1 });
    expect(memoire.persistant()).toBe(false);
  });

  it('limite les passages sur une fenêtre glissante, sans grossir sans fin', () => {
    let t = 0;
    const limite = creerLimite({ max: 2, fenetreMs: 100, maintenant: () => t, clesMax: 3 });
    expect([limite('a'), limite('a'), limite('a')]).toEqual([true, true, false]);
    t = 100;
    expect(limite('a')).toBe(true);
    limite('b');
    limite('c');
    t = 150;
    expect(limite('d')).toBe(true); // les trois clés sont encore fraîches : la mémoire est vidée
    t = 400;
    limite('e');
    limite('f');
    t = 900;
    expect(limite('g')).toBe(true); // les clés périmées sont retirées
  });

  it('reconnaît le visiteur derrière le relais, sinon par sa connexion', () => {
    expect(visiteurDe({ headers: { 'cf-connecting-ip': '203.0.113.7' }, ip: '10.0.0.1' })).toBe('203.0.113.7');
    expect(visiteurDe({ headers: {}, ip: '10.0.0.1' })).toBe('10.0.0.1');
    expect(visiteurDe({ headers: {} })).toBe('inconnu');
  });
});
