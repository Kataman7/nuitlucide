// La page 404 « Ce souvenir s'est effacé » pour les navigateurs, du JSON pour les API.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createStore } from '../../src/data/store.js';
import { createLogger } from '../../src/logs/logger.js';
import { render404 } from '../../src/musee/erreur.js';

const app = createApp({ store: createStore([]), logger: createLogger() });
const navigateur = { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'Mozilla/5.0' };

describe('404', () => {
  it('montre au navigateur que le souvenir s’est effacé', async () => {
    const res = await request(app).get('/une-salle-oubliee').set(navigateur);
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('Ce souvenir s’est effacé.');
    expect(res.text).toContain('href="/machine"');
  });

  it('garde le JSON pour les API et les clients qui le demandent', async () => {
    const api = await request(app).get('/api/rien').set(navigateur);
    expect(api.body.erreur).toBe('introuvable');
    const json = await request(app).get('/rien').set({ Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' });
    expect(json.body.erreur).toBe('introuvable');
  });

  it('est une page complète, en français, non indexée', () => {
    const html = render404();
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('noindex');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
