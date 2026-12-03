import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { SalonManette } from '../../edge/worker.js';

afterEach(() => vi.unstubAllGlobals());

describe('Worker', () => {
  it('laisse passer à l’origine en cas d’exception et sert le site', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } })));
    const copies = [];
    vi.stubGlobal('caches', { default: { put: async (cle) => copies.push(cle), match: async () => undefined } });
    const taches = [];
    const ctx = { passThroughOnException: vi.fn(), waitUntil: (p) => taches.push(p) };
    const r = await worker.fetch(new Request('https://nuitlucide.fr/api/stats', { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } }), { ORIGINE: 'https://nuitlucide.fr' }, ctx);
    await Promise.all(taches);
    expect(ctx.passThroughOnException).toHaveBeenCalled();
    expect(await r.json()).toEqual({ ok: true });
    expect(copies).toEqual(['https://nuitlucide.fr/__secours/page/api/stats']);
  });

  it('recopie les lectures publiques à chaque tâche planifiée', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } })));
    const ecrites = [];
    const taches = [];
    const journal = vi.spyOn(console, 'log').mockImplementation(() => {});
    worker.scheduled({}, { ORIGINE: 'https://nuitlucide.fr', SECOURS: { put: async (cle) => ecrites.push(cle) } }, { waitUntil: (p) => taches.push(p) });
    await Promise.all(taches);
    expect(ecrites).toContain('donnees:/api/musee');
    expect(ecrites).toContain('texte:/');
    expect(journal).toHaveBeenCalledWith('secours', expect.stringContaining('/api/musee ok'));
    journal.mockRestore();
  });

  it('exporte la classe du relais de la manette', () => {
    expect(typeof SalonManette).toBe('function');
  });
});
