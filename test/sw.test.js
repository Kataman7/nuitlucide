// Tests du service worker (www/sw.js) avec un faux environnement de worker.
import { afterEach, describe, expect, it, vi } from 'vitest';

async function chargerSw({ cles = ['ndi-v0', 'ndi-v1'], enCache } = {}) {
  vi.resetModules();
  const handlers = {};
  const cache = { addAll: vi.fn(() => Promise.resolve()), put: vi.fn(() => Promise.resolve()) };
  const caches = {
    open: vi.fn(() => Promise.resolve(cache)),
    keys: vi.fn(() => Promise.resolve(cles)),
    delete: vi.fn(() => Promise.resolve(true)),
    match: vi.fn(() => Promise.resolve(enCache)),
  };
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const fetchMock = vi.fn();
  vi.stubGlobal('self', self);
  vi.stubGlobal('caches', caches);
  vi.stubGlobal('location', { origin: 'https://site.test' });
  vi.stubGlobal('fetch', fetchMock);
  await import('../www/sw.js');
  return { handlers, cache, caches, self, fetchMock };
}

function evenement(request) {
  const e = { request, respondWith: vi.fn((p) => { e.reponse = p; }) };
  return e;
}

const requete = (chemin, method = 'GET', origine = 'https://site.test') => ({ url: `${origine}${chemin}`, method });

afterEach(() => vi.unstubAllGlobals());

describe('service worker', () => {
  it('met la coquille en cache à l’installation', async () => {
    const { handlers, cache, self } = await chargerSw();
    let attente;
    handlers.install({ waitUntil: (p) => { attente = p; } });
    await attente;
    expect(cache.addAll).toHaveBeenCalledWith(['/', '/styles.css', '/app.js', '/manifest.webmanifest']);
    expect(self.skipWaiting).toHaveBeenCalled();
  });

  it('supprime les anciens caches à l’activation', async () => {
    const { handlers, caches, self } = await chargerSw();
    let attente;
    handlers.activate({ waitUntil: (p) => { attente = p; } });
    await attente;
    expect(caches.delete).toHaveBeenCalledWith('ndi-v0');
    expect(caches.delete).not.toHaveBeenCalledWith('ndi-v1');
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it('ignore les requêtes non GET et celles des autres sites', async () => {
    const { handlers } = await chargerSw();
    const post = evenement(requete('/api/items', 'POST'));
    handlers.fetch(post);
    const ailleurs = evenement(requete('/x.js', 'GET', 'https://cdn.exemple'));
    handlers.fetch(ailleurs);
    expect(post.respondWith).not.toHaveBeenCalled();
    expect(ailleurs.respondWith).not.toHaveBeenCalled();
  });

  it('API : réseau d’abord, copie en cache', async () => {
    const { handlers, fetchMock, cache } = await chargerSw();
    const res = { clone: () => 'copie' };
    fetchMock.mockResolvedValue(res);
    const e = evenement(requete('/api/items'));
    handlers.fetch(e);
    await expect(e.reponse).resolves.toBe(res);
    await Promise.resolve();
    expect(cache.put).toHaveBeenCalledWith(e.request, 'copie');
  });

  it('API : cache en secours si le réseau tombe', async () => {
    const { handlers, fetchMock } = await chargerSw({ enCache: 'version-enregistree' });
    fetchMock.mockRejectedValue(new Error('hors ligne'));
    const e = evenement(requete('/api/items'));
    handlers.fetch(e);
    await expect(e.reponse).resolves.toBe('version-enregistree');
  });

  it('pages : cache d’abord, réseau sinon', async () => {
    const enCache = await chargerSw({ enCache: 'page-en-cache' });
    const e1 = evenement(requete('/'));
    enCache.handlers.fetch(e1);
    await expect(e1.reponse).resolves.toBe('page-en-cache');

    const absent = await chargerSw();
    absent.fetchMock.mockResolvedValue('page-reseau');
    const e2 = evenement(requete('/'));
    absent.handlers.fetch(e2);
    await expect(e2.reponse).resolves.toBe('page-reseau');
  });
});
