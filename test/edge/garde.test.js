import { describe, expect, it, vi } from 'vitest';
import { CompteurGuide, SANS_JETON_PAR_JOUR, gardee, jourDe, verifierJeton } from '../../edge/garde.js';
import { creerSite } from '../../edge/site.js';

const verdict = (corps) => vi.fn(async () => Response.json(corps));

describe('vérification du jeton Turnstile', () => {
  const base = { secret: 'S', ip: '203.0.113.7' };

  it('accepte un jeton confirmé pour notre site et pour le guide, en envoyant secret, jeton et IP', async () => {
    const appeler = verdict({ success: true, hostname: 'nuitlucide.fr', action: 'guide' });
    expect(await verifierJeton({ ...base, jeton: 'J', appeler })).toBe(true);
    const [adresse, init] = appeler.mock.calls[0];
    expect(adresse).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(Object.fromEntries(init.body)).toEqual({ secret: 'S', response: 'J', remoteip: '203.0.113.7' });
    expect(await verifierJeton({ secret: 'S', jeton: 'J', appeler: verdict({ success: true, hostname: 'edge.nuitlucide.fr' }) })).toBe(true);
  });

  it('refuse un jeton absent, trop long, refusé, d’un autre site, d’une autre action, ou une erreur réseau', async () => {
    const jamais = vi.fn();
    expect(await verifierJeton({ ...base, jeton: null, appeler: jamais })).toBe(false);
    expect(await verifierJeton({ ...base, jeton: '', appeler: jamais })).toBe(false);
    expect(await verifierJeton({ ...base, jeton: 'x'.repeat(3000), appeler: jamais })).toBe(false);
    expect(jamais).not.toHaveBeenCalled();
    expect(await verifierJeton({ ...base, jeton: 'J', appeler: verdict({ success: false }) })).toBe(false);
    expect(await verifierJeton({ ...base, jeton: 'J', appeler: verdict({ success: true, hostname: 'ailleurs.example' }) })).toBe(false);
    expect(await verifierJeton({ ...base, jeton: 'J', appeler: verdict({ success: true, hostname: 'nuitlucide.fr', action: 'autre' }) })).toBe(false);
    const panne = async () => {
      throw new Error('réseau');
    };
    expect(await verifierJeton({ ...base, jeton: 'J', appeler: panne })).toBe(false);
  });

  it('ne garde que les questions au guide', () => {
    expect(gardee('POST', new URL('https://nuitlucide.fr/api/assistant'))).toBe(true);
    expect(gardee('GET', new URL('https://nuitlucide.fr/api/assistant'))).toBe(false);
    expect(gardee('POST', new URL('https://nuitlucide.fr/mcp'))).toBe(false);
    expect(jourDe(Date.UTC(2026, 11, 3, 23, 30))).toBe('2026-12-03');
  });
});

function fauxStockage() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => m.set(k, v) };
}
const demande = (jour, max) => new Request('https://compteur/', { method: 'POST', body: JSON.stringify({ jour, max }) });

describe('compteur des questions sans jeton (Durable Object)', () => {
  it('autorise jusqu’à la limite du jour, puis refuse, et repart le lendemain', async () => {
    const compteur = new CompteurGuide({ storage: fauxStockage() });
    const reponses = [];
    for (let i = 0; i < 3; i++) reponses.push(await (await compteur.fetch(demande('2026-12-03', 2))).json());
    expect(reponses).toEqual([
      { autorise: true, compte: 1 },
      { autorise: true, compte: 2 },
      { autorise: false, compte: 2 },
    ]);
    expect(await (await compteur.fetch(demande('2026-12-04', 2))).json()).toEqual({ autorise: true, compte: 1 });
  });
});

describe('garde du guide dans le Worker', () => {
  function monter({ env = {}, turnstile = { success: true, hostname: 'nuitlucide.fr', action: 'guide' }, compteur } = {}) {
    const versOrigine = vi.fn(async () => Response.json({ reponse: 'Bonsoir' }));
    const externe = vi.fn(async () => Response.json(turnstile));
    const servir = creerSite({ versOrigine, externe, cacheSecours: () => ({ match: async () => undefined, put: async () => {} }), horloge: () => Date.UTC(2026, 11, 3, 21) });
    const vus = [];
    const COMPTEUR = {
      idFromName: (nom) => nom,
      get: () => ({
        fetch: async (requete) => {
          vus.push(await requete.json());
          return compteur ? compteur() : Response.json({ autorise: true });
        },
      }),
    };
    const environnement = { ORIGINE: 'https://nuitlucide.fr', TURNSTILE_SECRET: 'S', COMPTEUR, ...env };
    const poser = (entetes = {}) =>
      servir(
        new Request('https://nuitlucide.fr/api/assistant', { method: 'POST', body: '{"question":"Bonsoir"}', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', ...entetes } }),
        environnement,
        { waitUntil: () => {} },
      );
    return { poser, versOrigine, externe, vus };
  }

  it('avec un jeton valide : la question passe, sans le jeton, et sans toucher au compteur', async () => {
    const { poser, versOrigine, vus } = monter();
    const r = await poser({ 'x-turnstile': 'J' });
    expect(await r.json()).toEqual({ reponse: 'Bonsoir' });
    expect(r.headers.get('x-nuitlucide-garde')).toBe('jeton');
    const relayee = versOrigine.mock.calls[0][0];
    expect(relayee.headers.get('x-turnstile')).toBeNull();
    expect(await relayee.text()).toBe('{"question":"Bonsoir"}');
    expect(vus).toEqual([]);
  });

  it('sans jeton : la question passe aussi, comptée dans les 50 du jour', async () => {
    const { poser, versOrigine, externe, vus } = monter();
    const r = await poser();
    expect(r.status).toBe(200);
    expect(r.headers.get('x-nuitlucide-garde')).toBe('sans-jeton');
    expect(externe).not.toHaveBeenCalled();
    expect(versOrigine).toHaveBeenCalled();
    expect(vus).toEqual([{ jour: '2026-12-03', max: SANS_JETON_PAR_JOUR }]);
  });

  it('au-delà des 50 sans jeton : 429 avec un message, sans appeler le serveur', async () => {
    const { poser, versOrigine } = monter({ turnstile: { success: false }, compteur: () => Response.json({ autorise: false }) });
    const r = await poser({ 'x-turnstile': 'mauvais' });
    expect(r.status).toBe(429);
    expect((await r.json()).erreur).toMatch(/Recharge la page/);
    expect(r.headers.get('x-nuitlucide-edge')).toBe('garde');
    expect(versOrigine).not.toHaveBeenCalled();
  });

  it('jamais bloquante : compteur en panne, ou garde non déployée, la question passe', async () => {
    const panne = monter({ compteur: () => new Response('panne', { status: 500 }) });
    expect((await panne.poser()).status).toBe(200);
    const sansSecret = monter({ env: { TURNSTILE_SECRET: undefined } });
    expect((await sansSecret.poser({ 'x-turnstile': 'J' })).status).toBe(200);
    expect(sansSecret.externe).not.toHaveBeenCalled();
  });
});
