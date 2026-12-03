import { describe, expect, it } from 'vitest';
import { SCRIPT_ESSAI_MULTI, creerSite } from '../../edge/site.js';

const ASSETS = {
  async fetch(requete) {
    const { pathname } = new URL(requete.url);
    if (pathname !== '/musee/index.html') return new Response('introuvable', { status: 404 });
    return new Response('<body><main></main></body>', { headers: { 'Content-Type': 'text/html', ETag: '"m1"' } });
  },
};
const NAVIGATEUR = { accept: 'text/html', 'user-agent': 'Mozilla/5.0' };

function monter() {
  const reecrits = [];
  const servir = creerSite({
    versOrigine: async () => new Response('', { status: 206 }),
    cacheSecours: () => ({ match: async () => undefined, put: async () => {} }),
    reecrire: async (reponse, fragment) => {
      reecrits.push(fragment);
      const html = await reponse.text();
      return new Response(html.replace('</body>', `${fragment}</body>`), reponse);
    },
  });
  const demander = (adresse, env) => servir(new Request(adresse, { headers: NAVIGATEUR }), { ASSETS, ORIGINE: 'https://nuitlucide.fr', ...env }, { waitUntil: () => {} });
  return { demander, reecrits };
}

describe('essai du musée partagé en préproduction', () => {
  it('branche le client sur /musee/?multi=1 là où MULTI_ESSAI est posé, sans cache', async () => {
    const { demander, reecrits } = monter();
    const r = await demander('https://edge.nuitlucide.fr/musee/?multi=1', { MULTI_ESSAI: '1' });
    const html = await r.text();
    expect(html).toContain("import('/musee/multi/multi.js')");
    expect(html).toContain('window.__musee');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('etag')).toBeNull();
    expect(reecrits).toEqual([SCRIPT_ESSAI_MULTI]);
  });

  it('ne touche ni la production, ni la page sans ?multi', async () => {
    const { demander, reecrits } = monter();
    await demander('https://nuitlucide.fr/musee/?multi=1', {});
    await demander('https://edge.nuitlucide.fr/musee/', { MULTI_ESSAI: '1' });
    const r = await demander('https://edge.nuitlucide.fr/musee/', { MULTI_ESSAI: '1' });
    expect(r.headers.get('etag')).toBe('"m1"');
    expect(reecrits).toEqual([]);
  });
});
