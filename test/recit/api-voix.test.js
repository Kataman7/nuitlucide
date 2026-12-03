// GET /api/voix sert le manifeste des sons (src/data/voix.json), avec un cache court.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/logs/logger.js';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifeste = JSON.parse(readFileSync(path.join(racine, 'src', 'data', 'voix.json'), 'utf8'));

describe('GET /api/voix', () => {
  it('sert le manifeste des sons tel quel, en JSON et avec un cache court', async () => {
    const app = createApp({ logger: createLogger() });
    const r = await request(app).get('/api/voix');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/json/);
    expect(r.headers['cache-control']).toBe('public, max-age=300');
    expect(r.body).toEqual(manifeste);
    expect(r.body.sons.length).toBeGreaterThan(0);
  });
});
