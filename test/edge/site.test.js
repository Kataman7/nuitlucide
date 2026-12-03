import { describe, expect, it, vi } from 'vitest';
import { creerSite } from '../../edge/site.js';

const NAVIGATEUR = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'user-agent': 'Mozilla/5.0 Chrome/131' };
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp' };

// Fichiers déployés à l'edge (env.ASSETS).
function fauxAssets(fichiers) {
  return {
    vus: [],
    async fetch(requete) {
      const { pathname } = new URL(requete.url);
      this.vus.push(pathname);
      if (!(pathname in fichiers)) return new Response('introuvable', { status: 404 });
      const type = TYPES[pathname.split('.').pop()] ?? 'application/octet-stream';
      return new Response(requete.method === 'HEAD' ? null : fichiers[pathname], { headers: { 'Content-Type': type, ETag: '"e1"' } });
    },
  };
}

function fauxCache() {
  const copies = new Map();
  return {
    copies,
    async match(cle) {
      const c = copies.get(cle);
      return c ? new Response(c.corps, { headers: c.entetes }) : undefined;
    },
    async put(cle, reponse) {
      copies.set(cle, { corps: await reponse.text(), entetes: Object.fromEntries(reponse.headers) });
    },
  };
}

function fauxKv() {
  const donnees = new Map();
  return {
    donnees,
    async put(cle, valeur, { metadata } = {}) {
      donnees.set(cle, { valeur, metadata });
    },
    async getWithMetadata(cle) {
      const d = donnees.get(cle);
      return d ? { value: d.valeur, metadata: d.metadata } : { value: null, metadata: null };
    },
  };
}

function monter({ origine = async () => new Response('origine', { headers: { 'Content-Type': 'text/plain' } }), env = {}, code, fichiers = {} } = {}) {
  const cache = fauxCache();
  const versOrigine = vi.fn(origine);
  const servir = creerSite({ versOrigine, cacheSecours: () => cache, code });
  const taches = [];
  const ctx = { waitUntil: (p) => taches.push(p) };
  const assets = fauxAssets({
    '/index.html': '<h1>Nuit Lucide</h1>',
    '/musee/index.html': '<h1>Musée</h1>',
    '/credits.html': '<h1>Crédits</h1>',
    '/styles.css': 'body{}',
    '/assets/hall.webp': 'IMG',
    '/manette.html': '<h1>Manette</h1>',
    ...fichiers,
  });
  const environnement = { ASSETS: assets, ORIGINE: 'https://nuitlucide.fr', ...env };
  const demander = async (chemin, init = {}) => {
    const url = chemin.startsWith('http') ? chemin : `https://nuitlucide.fr${chemin}`;
    const r = await servir(new Request(url, { headers: NAVIGATEUR, ...init }), environnement, ctx);
    return r;
  };
  const finir = () => Promise.all(taches);
  return { demander, versOrigine, cache, assets, finir, env: environnement };
}

describe('site à l’edge : fichiers statiques', () => {
  it('sert l’accueil et le musée depuis l’edge, revalidés, avec les en-têtes de sécurité', async () => {
    const { demander, versOrigine, finir } = monter();
    const r = await demander('/');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('<h1>Nuit Lucide</h1>');
    expect(r.headers.get('cache-control')).toBe('no-cache');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-nuitlucide-edge')).toBe('statique');
    expect(r.headers.get('vary')).toBe('Accept, User-Agent');
    expect(r.headers.get('etag')).toBe('"e1"');
    expect(r.headers.get('x-nuitlucide-version')).toBe('locale');
    await finir();
    // La page vue est signalée au serveur (audience sans cookie), en tâche de fond.
    const signal = versOrigine.mock.calls[0][0];
    expect(signal.headers.get('range')).toBe('bytes=0-0');
    expect(signal.headers.get('accept')).toBe('text/html');
    expect(signal.headers.get('user-agent')).toBe(NAVIGATEUR['user-agent']);
    expect((await demander('/musee/')).headers.get('x-nuitlucide-edge')).toBe('statique');
  });

  it('trouve /credits dans credits.html et redirige un dossier vers sa barre finale', async () => {
    const { demander } = monter();
    expect(await (await demander('/credits')).text()).toBe('<h1>Crédits</h1>');
    const r = await demander('/musee?x=1');
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://nuitlucide.fr/musee/?x=1');
  });

  it('garde les médias une semaine, sans Vary ni signal d’audience', async () => {
    const { demander, versOrigine, finir } = monter();
    const r = await demander('/assets/hall.webp');
    expect(r.headers.get('cache-control')).toMatch(/max-age=604800/);
    expect(r.headers.get('vary')).toBeNull();
    await finir();
    expect(versOrigine).not.toHaveBeenCalled();
  });

  it('passe à l’origine ce qui n’existe pas en statique', async () => {
    const { demander, versOrigine } = monter();
    const r = await demander('/visite');
    expect(await r.text()).toBe('origine');
    expect(new URL(versOrigine.mock.calls[0][0].url).pathname).toBe('/visite');
  });

  it('lit directement l’accueil et les fichiers à extension, sans attendre la liste', async () => {
    const { demander, assets } = monter({ fichiers: { '/_fichiers.json': JSON.stringify(['/index.html']) } });
    await demander('/');
    await demander('/styles.css');
    expect(assets.vus).toEqual(['/index.html', '/styles.css']);
  });

  it('avec la liste des fichiers construite, n’essaie que les fichiers qui existent', async () => {
    const { demander, assets, versOrigine } = monter({ fichiers: { '/_fichiers.json': JSON.stringify(['/index.html', '/credits.html']) } });
    await demander('/visite');
    expect(assets.vus).toEqual(['/_fichiers.json']);
    expect(versOrigine).toHaveBeenCalled();
    expect(await (await demander('/credits')).text()).toBe('<h1>Crédits</h1>');
    expect(assets.vus).toEqual(['/_fichiers.json', '/credits.html']);
  });

  it('renvoie un navigateur venu en http vers https', async () => {
    const { demander } = monter();
    const r = await demander('http://nuitlucide.fr/musee/');
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://nuitlucide.fr/musee/');
  });
});

describe('site à l’edge : origine', () => {
  it('relaie tel quel vers l’origine du même nom (production)', async () => {
    const { demander, versOrigine } = monter();
    const requete = new Request('https://nuitlucide.fr/api/souvenirs', { method: 'POST', body: '{"id":"x"}', headers: { 'content-type': 'application/json' } });
    await demander(requete.url, { method: 'POST', body: '{"id":"x"}', headers: { 'content-type': 'application/json' } });
    const relayee = versOrigine.mock.calls[0][0];
    expect(relayee.method).toBe('POST');
    expect(await relayee.text()).toBe('{"id":"x"}');
  });

  it('en préproduction, vise l’origine et y présente la page comme venue du site', async () => {
    const { demander, versOrigine } = monter();
    await demander('https://edge.nuitlucide.fr/api/x?y=1', { headers: { ...NAVIGATEUR, origin: 'https://edge.nuitlucide.fr' } });
    const relayee = versOrigine.mock.calls[0][0];
    expect(relayee.url).toBe('https://nuitlucide.fr/api/x?y=1');
    expect(relayee.headers.get('origin')).toBe('https://nuitlucide.fr');
  });

  it('garde 60 s à l’edge les données du musée pour le navigateur, jamais pour curl', async () => {
    const { demander, versOrigine } = monter();
    await demander('/api/musee');
    expect(versOrigine.mock.calls[0][1]).toEqual({ cf: { cacheEverything: true, cacheTtl: 60 } });
    await demander('/api/musee', { headers: { 'user-agent': 'curl/8', accept: '*/*' } });
    expect(versOrigine.mock.calls[1][1]).toBeUndefined();
    await demander('/api/souvenirs');
    expect(versOrigine.mock.calls[2][1]).toBeUndefined();
  });

  it('sans ORIGINE, l’origine est l’adresse demandée', async () => {
    const { demander, versOrigine, env } = monter();
    delete env.ORIGINE;
    await demander('https://nuitlucide.fr/sante');
    expect(versOrigine.mock.calls[0][0].url).toBe('https://nuitlucide.fr/sante');
  });

  it('garde une copie des lectures publiques et la ressert si l’origine tombe', async () => {
    let enPanne = false;
    const origine = async () => (enPanne ? new Response('tunnel coupé', { status: 530 }) : new Response('{"salles":[]}', { headers: { 'Content-Type': 'application/json' } }));
    const { demander, finir } = monter({ origine });
    await demander('/api/musee');
    await finir();
    enPanne = true;
    const r = await demander('/api/musee');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('{"salles":[]}');
    expect(r.headers.get('x-nuitlucide-edge')).toBe('secours');
  });

  it('sans copie, répond 503 en JSON pour l’API, en texte pour curl, en page pour le navigateur', async () => {
    const origine = async () => {
      throw new Error('injoignable');
    };
    const { demander } = monter({ origine });
    const api = await demander('/api/assistant', { method: 'POST', body: '{}' });
    expect(api.status).toBe(503);
    expect((await api.json()).horsLigne).toBe(true);
    const texte = await demander('/', { headers: { 'user-agent': 'curl/8', accept: '*/*' } });
    expect(texte.status).toBe(503);
    expect(texte.headers.get('content-type')).toMatch(/text\/plain/);
    const page = await demander('/visite');
    expect(page.status).toBe(503);
    expect(await page.text()).toMatch(/lang="fr"[\s\S]*\/musee\//);
  });

  it('sans copie locale, ressert la copie durable (KV) écrite par la tâche planifiée', async () => {
    const kv = fauxKv();
    let enPanne = false;
    const origine = async (requete) => {
      if (enPanne) return new Response('tunnel coupé', { status: 530 });
      const u = new URL(requete.url);
      if (u.pathname === '/api/labo') return new Response('erreur', { status: 500 });
      if (u.pathname === '/api/assistant') throw new Error('injoignable');
      const texte = requete.headers.get('user-agent').startsWith('curl');
      return new Response(texte ? `texte ${u.pathname}` : `page ${u.pathname}`, { headers: { 'Content-Type': texte ? 'text/plain' : 'application/json' } });
    };
    const { demander, env } = monter({ origine, env: { SECOURS: kv } });
    const servir = creerSite({ versOrigine: origine, cacheSecours: () => fauxCache() });
    const bilan = await servir.rafraichirSecours(env);
    expect(bilan).toContain('/api/musee ok');
    expect(bilan).toContain('/api/voix ok');
    expect(bilan).toContain('/api/labo statut 500');
    expect(bilan).toContain('/api/assistant injoignable');
    expect(kv.donnees.get('texte:/').metadata.type).toBe('text/plain');
    enPanne = true;
    const donnees = await demander('/api/musee');
    expect(await donnees.text()).toBe('page /api/musee');
    expect(donnees.headers.get('x-nuitlucide-edge')).toBe('secours');
    const curl = await demander('/', { headers: { 'user-agent': 'curl/8', accept: '*/*' } });
    expect(await curl.text()).toBe('texte /');
    expect((await demander('/api/labo')).status).toBe(503);
  });

  it('ne garde ni les écritures ni l’admin', async () => {
    const { demander, cache, finir } = monter();
    await demander('/admin/logs');
    await demander('/api/x', { method: 'POST', body: '{}' });
    await finir();
    expect(cache.copies.size).toBe(0);
  });
});

describe('site à l’edge : manette', () => {
  const socket = (chemin, entetes = {}) => [chemin, { headers: { ...NAVIGATEUR, upgrade: 'websocket', origin: 'https://nuitlucide.fr', ...entetes } }];

  function sallons(reponses) {
    const appels = [];
    return {
      appels,
      idFromName: (nom) => nom,
      get: (id) => ({
        fetch: async (requete) => {
          const u = new URL(requete.url);
          appels.push({ id, role: u.searchParams.get('role'), code: u.searchParams.get('code'), upgrade: requete.headers.get('upgrade') });
          return reponses.shift() ?? new Response(null, { status: 200 });
        },
      }),
    };
  }

  it('ouvre un salon d’écran sous un code neuf, en réessayant si le code est pris', async () => {
    const SALONS = sallons([new Response(null, { status: 409 }), new Response('ok', { status: 200 })]);
    const codes = ['AAAA', 'BBBB'];
    const { demander } = monter({ env: { SALONS }, code: () => codes.shift() });
    const r = await demander(...socket('/manette/ws?role=ecran'));
    expect(await r.text()).toBe('ok');
    expect(SALONS.appels).toEqual([
      { id: 'AAAA', role: 'ecran', code: 'AAAA', upgrade: 'websocket' },
      { id: 'BBBB', role: 'ecran', code: 'BBBB', upgrade: 'websocket' },
    ]);
  });

  it('abandonne après cinq codes pris', async () => {
    const SALONS = sallons(Array.from({ length: 5 }, () => new Response(null, { status: 409 })));
    const { demander } = monter({ env: { SALONS } });
    expect((await demander(...socket('/manette/ws?role=ecran'))).status).toBe(503);
  });

  it('envoie le téléphone au salon de son code (en majuscules), ou à un salon d’erreur', async () => {
    const SALONS = sallons([]);
    const { demander } = monter({ env: { SALONS } });
    await demander(...socket('/manette/ws?role=telephone&code=abcd'));
    await demander(...socket('/manette/ws?role=telephone&code=ZZ'));
    await demander(...socket('/manette/ws'));
    expect(SALONS.appels.map((a) => [a.id, a.role, a.code])).toEqual([
      ['ABCD', 'telephone', 'ABCD'],
      ['-', 'telephone', 'ZZ'],
      ['-', '', ''],
    ]);
  });

  it('refuse une demande sans WebSocket ou venue d’un autre site', async () => {
    const { demander } = monter({ env: { SALONS: sallons([]) } });
    expect((await demander('/manette/ws?role=ecran')).status).toBe(426);
    expect((await demander(...socket('/manette/ws?role=ecran', { origin: 'https://ailleurs.example' }))).status).toBe(403);
  });

  it('dessine le QR du téléphone à l’edge', async () => {
    const { demander } = monter({ env: { VERSION_SITE: 'abc1234' } });
    const r = await demander('/manette/qr.svg?code=abcd');
    expect(r.headers.get('content-type')).toBe('image/svg+xml');
    expect(r.headers.get('x-nuitlucide-version')).toBe('abc1234');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.text()).toMatch(/^<svg/);
    expect((await demander('/manette/qr.svg?code=nope')).status).toBe(400);
  });

  it('sert la page manette pour /m/<code>', async () => {
    const { demander, assets } = monter();
    const r = await demander('/m/ABCD');
    expect(await r.text()).toBe('<h1>Manette</h1>');
    expect(r.headers.get('cache-control')).toBe('no-cache');
    expect(assets.vus).toContain('/manette.html');
  });

  it('laisse toute la manette à l’origine si MANETTE=origine', async () => {
    const { demander, versOrigine } = monter({ env: { MANETTE: 'origine' } });
    await demander(...socket('/manette/ws?role=ecran'));
    expect(new URL(versOrigine.mock.calls[0][0].url).pathname).toBe('/manette/ws');
  });
});
