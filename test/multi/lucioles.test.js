import { describe, expect, it } from 'vitest';
import { aiguiller } from '../../edge/aiguillage.js';
import { InstanceMusee } from '../../edge/multi/instance.js';
import { creerSite } from '../../edge/site.js';
import { FausseSocket } from '../edge/outils/fausse-socket.js';

function cache() {
  const m = new Map();
  return { m, match: async (k) => (m.has(k) ? new Response(m.get(k), { headers: { 'Content-Type': 'application/json' } }) : undefined), put: async (k, r) => m.set(k, await r.text()) };
}

describe('compteur en direct des lucioles', () => {
  it('route GET /api/lucioles vers l’edge, pas vers le serveur', () => {
    const r = (methode) => aiguiller({ methode, url: new URL('https://nuitlucide.fr/api/lucioles'), entetes: new Headers({ accept: '*/*' }) }).type;
    expect(r('GET')).toBe('lucioles');
    expect(r('POST')).toBe('origine');
  });

  it('additionne les instances, ignore une instance en panne, garde la réponse 15 s', async () => {
    const appels = [];
    const INSTANCES = {
      idFromName: (n) => n,
      get: (n) => ({
        fetch: async (requete) => {
          appels.push(`${n} ${new URL(requete.url).pathname}`);
          if (n === 'instance-3') throw new Error('injoignable');
          return Response.json({ n: n === 'instance-1' ? 12 : 3 });
        },
      }),
    };
    const c = cache();
    const taches = [];
    const servir = creerSite({ versOrigine: async () => new Response('origine'), cacheSecours: () => c, horloge: () => Date.UTC(2026, 11, 3, 22) });
    const demander = () => servir(new Request('https://nuitlucide.fr/api/lucioles'), { INSTANCES }, { waitUntil: (p) => taches.push(p) });
    const r = await demander();
    await Promise.all(taches);
    expect(await r.json()).toEqual({ lucioles: 18, depuis: '2026-12-03T22:00:00.000Z' });
    expect(r.headers.get('x-nuitlucide-edge')).toBe('lucioles');
    expect(appels).toEqual(['instance-1 /compte', 'instance-2 /compte', 'instance-3 /compte', 'instance-4 /compte']);
    // depuis le cache : aucune nouvelle tournée
    expect((await (await demander()).json()).lucioles).toBe(18);
    expect(appels).toHaveLength(4);
    // sans instances déployées : zéro
    const vide = creerSite({ versOrigine: async () => new Response(''), cacheSecours: () => cache() });
    expect(await (await vide(new Request('https://nuitlucide.fr/api/lucioles'), {}, { waitUntil: () => {} })).json()).toMatchObject({ lucioles: 0 });
  });

  it('une instance répond son nombre de lucioles sans ouvrir de socket', async () => {
    const ouvertes = [new FausseSocket({ ouverte: true }), new FausseSocket({ ouverte: true })];
    const salle = new InstanceMusee({ getWebSockets: () => ouvertes, acceptWebSocket: () => {} }, {});
    const r = await salle.fetch(new Request('https://instance/compte'));
    expect(await r.json()).toEqual({ n: 2 });
  });
});
