import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { cheminLocal } from '../src/securite.js';
import { createStore } from '../src/data/store.js';
import { createLogger } from '../src/logs/logger.js';

const make = (opts = {}) => {
  const logger = createLogger();
  const store = createStore([{ id: 1, titre: 'Vélo', categorie: 'sport', description: 'Un vélo' }]);
  return { app: createApp({ store, logger, ...opts }), logger, store };
};
const CURL = { 'User-Agent': 'curl/8.5.0', Accept: '*/*' };
const BROWSER = { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' };

describe('curl-moi ça', () => {
  it('sert du texte 80 colonnes à curl et du HTML au navigateur', async () => {
    const { app } = make();
    const t = await request(app).get('/').set(CURL);
    expect(t.status).toBe(200);
    expect(t.headers['content-type']).toMatch(/text\/plain; charset=utf-8/);
    expect(t.headers.vary).toMatch(/Accept/);
    expect(t.text).toContain('Vélo');
    expect(t.text.split('\n').every((l) => [...l].length <= 80)).toBe(true);
    const h = await request(app).get('/').set(BROWSER);
    expect(h.headers['content-type']).toMatch(/text\/html/);
  });
  it('fiche détaillée, stats et 404 en texte', async () => {
    const { app } = make();
    expect((await request(app).get('/elements/1').set(CURL)).text).toContain('Élément #1');
    expect((await request(app).get('/elements/1').set(BROWSER)).status).toBe(302);
    expect((await request(app).get('/stats').set(CURL)).text).toContain('AUDIENCE');
    const nf = await request(app).get('/nexistepas').set(CURL);
    expect(nf.status).toBe(404);
    expect(nf.text).toContain('404');
    expect((await request(app).get('/nexistepas').set({ Accept: 'application/json', 'User-Agent': 'Mozilla' })).body.erreur).toBe('introuvable');
  });
});

describe('sécurité et adresse canonique', () => {
  const HTTP = { 'CF-Visitor': '{"scheme":"http"}' };
  it('envoie les en-têtes de sécurité, au navigateur comme à curl', async () => {
    const { app } = make();
    for (const client of [BROWSER, CURL]) {
      const r = await request(app).get('/').set(client);
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(r.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    }
  });
  it('renvoie le navigateur vers https et le domaine sans www, en gardant le chemin', async () => {
    const { app } = make();
    const http = await request(app).get('/stats?x=1').set({ ...BROWSER, ...HTTP, Host: 'nuitlucide.fr' });
    expect(http.status).toBe(301);
    expect(http.headers.location).toBe('https://nuitlucide.fr/stats?x=1');
    const www = await request(app).get('/').set({ ...BROWSER, 'X-Forwarded-Proto': 'https', Host: 'www.nuitlucide.fr' });
    expect(www.headers.location).toBe('https://nuitlucide.fr/');
  });
  it('ne redirige que vers l’hôte prévu, et seulement vers un chemin local', async () => {
    const { app } = make();
    const autre = await request(app).get('/').set({ ...BROWSER, ...HTTP, Host: 'www.ailleurs.example' });
    expect(autre.status).toBe(200);
    expect(cheminLocal('/salle?x=1')).toBe('/salle?x=1');
    for (const piege of ['//ailleurs.example/x', '/\\ailleurs.example', 'https://ailleurs.example', '', undefined]) expect(cheminLocal(piege)).toBe('/');
  });
  it('ne redirige jamais curl, ni un envoi, ni un visiteur déjà en https', async () => {
    const { app } = make();
    const curl = await request(app).get('/').set({ ...CURL, ...HTTP, Host: 'www.nuitlucide.fr' });
    expect(curl.status).toBe(200);
    expect(curl.text).toContain('Vélo');
    const envoi = await request(app).post('/api/items').set({ ...HTTP, Host: 'nuitlucide.fr' }).send({ titre: 'Rame', categorie: 'sport' });
    expect(envoi.status).toBe(201);
    const https = await request(app).get('/').set({ ...BROWSER, 'CF-Visitor': '{"scheme":"https"}', Host: 'nuitlucide.fr' });
    expect(https.status).toBe(200);
    // En local, sans Cloudflare : rien ne change.
    expect((await request(app).get('/').set(BROWSER)).status).toBe(200);
  });
});

describe('API', () => {
  it('liste, cherche, consulte, ajoute', async () => {
    const { app } = make();
    expect((await request(app).get('/api/items?q=velo')).body).toHaveLength(1);
    expect((await request(app).get('/api/items/1')).body.titre).toBe('Vélo');
    expect((await request(app).get('/api/items/9')).status).toBe(404);
    expect((await request(app).post('/api/items').send({ titre: 'Tente' })).status).toBe(201);
    expect((await request(app).post('/api/items').send({})).status).toBe(400);
  });
  it('confiance, partage, stats, santé', async () => {
    const { app } = make();
    expect((await request(app).get('/api/confiance')).body).toHaveProperty('scoreConfiance');
    expect((await request(app).get('/api/partage?url=https://x.fr')).body.length).toBeGreaterThan(1);
    await request(app).get('/').set(BROWSER);
    expect((await request(app).get('/api/stats')).body.total).toBeGreaterThanOrEqual(1);
    expect((await request(app).get('/sante')).body.ok).toBe(true);
  });
});

describe('bibliothèques servies depuis node_modules', () => {
  it('sert Three.js et ses modules sans CDN, et rien hors des dossiers prévus', async () => {
    const { app } = make();
    const three = await request(app).get('/vendor/three/three.module.js');
    expect(three.status).toBe(200);
    expect(three.headers['content-type']).toMatch(/javascript/);
    expect((await request(app).get('/vendor/three/addons/loaders/GLTFLoader.js')).status).toBe(200);
    expect((await request(app).get('/vendor/three/../package.json')).status).toBe(404);
    expect((await request(app).get('/vendor/fontsource-variable/absente/index.css')).status).toBe(404);
  });
});

describe('labo de vérification', () => {
  it('répond sur /api/labo depuis l’app, en JSON et en texte pour curl', async () => {
    const { app } = make();
    const api = await request(app).get('/api/labo');
    expect(api.status).toBe(200);
    expect(api.body.resultat).toBeTruthy();
    expect(Array.isArray(api.body.cas)).toBe(true);
    expect((await request(app).get('/api/labo/decisions')).status).toBe(200);
    const texte = await request(app).get('/labo').set(CURL);
    expect(texte.status).toBe(200);
    expect(texte.type).toMatch(/text\/plain/);
  });
});

describe('journal admin', () => {
  it('reçoit les erreurs client et les affiche en HTML, texte et JSON', async () => {
    const { app } = make({ adminToken: 's3cret' });
    const r = await request(app).post('/api/logs/client').send({ message: 'TypeError: x is undefined', page: '/' });
    expect(r.status).toBe(201);
    expect(r.body.code).toMatch(/^[0-9A-F]{6}$/);
    expect((await request(app).get('/admin/logs?token=s3cret').set(BROWSER)).text).toContain('TypeError');
    expect((await request(app).get('/admin/logs').set({ ...CURL, 'X-Admin-Token': 's3cret' })).text).toContain('Incidents regroupés');
    expect((await request(app).get('/admin/logs?format=json&token=s3cret')).body.groupes[0].count).toBe(1);
  });
  it('protège l’admin par jeton quand il est défini', async () => {
    const { app } = make({ adminToken: 's3cret' });
    expect((await request(app).get('/admin/logs?format=json')).status).toBe(401);
    expect((await request(app).get('/admin/logs?format=json&token=mauvais')).status).toBe(401);
    expect((await request(app).get('/admin/logs?format=json&token=s3cret')).status).toBe(200);
  });
  it('ferme l’admin quand aucun jeton n’est défini', async () => {
    const { app } = make({ adminToken: '' });
    expect((await request(app).get('/admin/logs?format=json')).status).toBe(404);
    expect((await request(app).get('/admin/logs?format=json&token=')).status).toBe(404);
  });
  it('transforme une exception serveur en code à transmettre', async () => {
    const logger = createLogger();
    const store = createStore([]);
    store.search = () => { throw new Error('base indisponible'); };
    const app = createApp({ store, logger });
    const r = await request(app).get('/api/items');
    expect(r.status).toBe(500);
    expect(logger.list({ level: 'error' }).some((e) => e.message === 'base indisponible' && e.id === r.body.code)).toBe(true);
  });
});

describe('MCP', () => {
  // De bout en bout, sur la route montée par l’application ; le détail de chaque outil est dans test/portes/.
  const rpc = (app, body) =>
    request(app).post('/mcp').set('Accept', 'application/json, text/event-stream').set('Content-Type', 'application/json').send(body);
  it('initialise, liste les cinq outils du musée et en appelle un', async () => {
    const { app } = make();
    const init = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe('nuit-lucide');
    const tools = await rpc(app, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    expect(tools.body.result.tools.map((t) => t.name)).toEqual(['chercher_oeuvre', 'decrire_salle', 'raconter_oeuvre', 'lancer_visite', 'reveiller_souvenir']);
    const plan = await rpc(app, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'decrire_salle', arguments: { salle: 'Espace' } } });
    expect(plan.body.result.isError).toBeFalsy();
    expect(plan.body.result.content[0].text).toContain('Salle « Espace »');
    expect((await request(app).get('/mcp')).status).toBe(405);
  });
});
