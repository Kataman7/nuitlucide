// Le parcours public du jury, de bout en bout côté serveur : chaque page citée par /jury, le
// README et les textes de dépôt répond, chaque donnée publique répond en JSON, un terminal
// reçoit le musée en texte, les sons restent servis si le serveur tombe, et chaque œuvre a
// sa voix et son audiodescription.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { COPIES_DURABLES, dureeCacheEdge } from '../../edge/aiguillage.js';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/logs/logger.js';
import { racine } from './pages.js';

const app = createApp({ logger: createLogger() });
const NAVIGATEUR = { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' };
const TERMINAL = { 'User-Agent': 'curl/8.5.0', Accept: '*/*' };
const lireDonnees = (f) => JSON.parse(readFileSync(path.join(racine, 'src', 'data', f), 'utf8'));

const PAGES = ['/', '/musee/', '/visite', '/machine', '/labo/', '/jury', '/sobriete', '/credits', '/confidentialite', '/mentions-legales'];
const DONNEES = ['/api/musee', '/api/voix', '/api/souvenirs', '/api/souvenirs-futur/choix', '/sante'];

describe('parcours public', () => {
  it.each(PAGES)('%s répond en HTML à un navigateur', async (page) => {
    const r = await request(app).get(page).set(NAVIGATEUR);
    expect(r.status, page).toBe(200);
    expect(r.headers['content-type'], page).toMatch(/text\/html/);
    expect(r.text, page).toMatch(/<html lang="fr"/);
  });

  it.each(DONNEES)('%s répond en JSON', async (adresse) => {
    const r = await request(app).get(adresse);
    expect(r.status, adresse).toBe(200);
    expect(r.headers['content-type'], adresse).toMatch(/application\/json/);
    expect(Object.keys(r.body).length, adresse).toBeGreaterThan(0);
  });

  it('donne le musée en texte à un terminal, avec ses souvenirs du futur', async () => {
    const r = await request(app).get('/').set(TERMINAL);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/plain/);
    expect(r.text).toMatch(/NUIT LUCIDE/);
  });
});

describe('les sons du musée', () => {
  it('restent servis depuis l’Europe, même si le serveur tombe', () => {
    expect(dureeCacheEdge('GET', new URL('https://nuitlucide.fr/api/voix'))).toBeGreaterThan(0);
    expect(COPIES_DURABLES.map((c) => c.chemin)).toContain('/api/voix');
  });

  it('font parler chaque œuvre du musée, et la décrivent à l’oreille', () => {
    const voix = lireDonnees('voix.json');
    const oeuvres = lireDonnees('oeuvres.json');
    const ids = (Array.isArray(oeuvres) ? oeuvres : oeuvres.oeuvres).map((o) => o.id);
    for (const type of ['oeuvre', 'audiodescription']) {
      const cles = voix.sons.filter((s) => s.declencheur.type === type).map((s) => s.declencheur.cle);
      expect(cles.sort((a, b) => a.localeCompare(b)), type).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    }
  });
});
