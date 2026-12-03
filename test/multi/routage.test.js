import { describe, expect, it } from 'vitest';
import { creerSite } from '../../edge/site.js';

const NAVIGATEUR = { accept: 'text/html', 'user-agent': 'Mozilla/5.0', upgrade: 'websocket', origin: 'https://nuitlucide.fr' };

function instances(statuts) {
  const appels = [];
  return {
    appels,
    idFromName: (nom) => nom,
    get: (nom) => ({
      fetch: async (requete) => {
        appels.push({ nom, upgrade: requete.headers.get('upgrade') });
        return new Response(null, { status: statuts[nom] ?? 200 });
      },
    }),
  };
}

const servir = creerSite({ versOrigine: async () => new Response('origine'), cacheSecours: () => ({ match: async () => undefined, put: async () => {} }) });
const demander = (env, entetes = NAVIGATEUR) => servir(new Request('https://nuitlucide.fr/multi/ws', { headers: entetes }), env, { waitUntil: () => {} });

describe('musée partagé : le Worker remplit les instances dans l’ordre', () => {
  it('va à la première instance qui a de la place', async () => {
    const INSTANCES = instances({ 'instance-1': 409, 'instance-2': 409 });
    const r = await demander({ INSTANCES });
    expect(r.status).toBe(200);
    expect(INSTANCES.appels.map((a) => a.nom)).toEqual(['instance-1', 'instance-2', 'instance-3']);
    expect(INSTANCES.appels[0].upgrade).toBe('websocket');
  });

  it('au-delà des instances prévues, 503 : le visiteur reste en solo', async () => {
    const INSTANCES = instances({ 'instance-1': 409, 'instance-2': 409 });
    expect((await demander({ INSTANCES, MULTI_INSTANCES: '2' })).status).toBe(503);
    expect((await demander({})).status).toBe(503);
  });

  it('refuse sans WebSocket ou depuis un autre site', async () => {
    const INSTANCES = instances({});
    expect((await demander({ INSTANCES }, { accept: 'text/html' })).status).toBe(426);
    expect((await demander({ INSTANCES }, { ...NAVIGATEUR, origin: 'https://ailleurs.example' })).status).toBe(403);
    expect(INSTANCES.appels).toEqual([]);
  });
});
