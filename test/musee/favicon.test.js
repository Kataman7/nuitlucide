// L'icône du site (www/favicon.svg) : déclarée par chaque page du musée, et /favicon.ico
// renvoie vers elle au lieu d'une 404.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/logs/logger.js';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIEN = '<link rel="icon" href="/favicon.svg" type="image/svg+xml">';
const app = createApp({ logger: createLogger() });

describe('l’icône du site', () => {
  it('est un SVG de la direction artistique : la tache de lumière et son L', () => {
    const svg = readFileSync(path.join(racine, 'www', 'favicon.svg'), 'utf8');
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64"/);
    for (const couleur of ['#0b0f18', '#ffd49a', '#f2a65a', '#17110b']) expect(svg).toContain(couleur);
  });

  it('est déclarée par chaque page du musée', async () => {
    for (const fichier of ['index.html', 'machine.html', 'planche.html']) {
      expect(readFileSync(path.join(racine, 'www', fichier), 'utf8'), fichier).toContain(LIEN);
    }
    for (const url of ['/visite', '/credits', '/mentions-legales', '/confidentialite', '/une-salle-perdue']) {
      const res = await request(app).get(url).set('Accept', 'text/html');
      expect(res.text, url).toContain(LIEN);
    }
  });

  it('remplace la 404 de /favicon.ico par une redirection vers l’icône', async () => {
    const res = await request(app).get('/favicon.ico');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/favicon.svg');
    const svg = await request(app).get('/favicon.svg');
    expect(svg.status).toBe(200);
    expect(svg.headers['content-type']).toMatch(/image\/svg\+xml/);
  });
});
