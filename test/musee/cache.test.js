// Cache des fichiers du site : pages, styles et scripts revalidés, images en cache long.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { A_REVALIDER, createApp } from '../../src/app.js';
import { createStore } from '../../src/data/store.js';
import { createLogger } from '../../src/logs/logger.js';

const app = createApp({ store: createStore([]), logger: createLogger() });

describe('cache des fichiers statiques', () => {
  it('revalide la feuille de style, les scripts et les pages', async () => {
    for (const url of ['/styles.css', '/lampe.js', '/planche.html', '/planche']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.headers.etag).toBeTruthy();
    }
  });

  it('répond 304 quand la page n’a pas changé', async () => {
    const premiere = await request(app).get('/styles.css');
    const seconde = await request(app).get('/styles.css').set('If-None-Match', premiere.headers.etag);
    expect(seconde.status).toBe(304);
  });

  it('garde les images une semaine', async () => {
    const res = await request(app).get('/assets/hall-musee.webp');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=604800');
  });

  it('reconnaît les fichiers à revalider', () => {
    expect(A_REVALIDER.test('/x/index.HTML')).toBe(true);
    expect(A_REVALIDER.test('/manifest.webmanifest')).toBe(true);
    expect(A_REVALIDER.test('/assets/a.webp')).toBe(false);
  });
});
