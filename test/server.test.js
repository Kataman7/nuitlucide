import { afterEach, describe, expect, it, vi } from 'vitest';
import { start } from '../src/server.js';

let lance;
afterEach(() => new Promise((resolve) => (lance ? lance.server.close(resolve) : resolve())));

describe('serveur', () => {
  it('démarre sur un port libre et répond sur /sante', async () => {
    lance = start({ port: 0, host: '127.0.0.1', handleProcessErrors: false });
    await new Promise((resolve) => lance.server.once('listening', resolve));
    const { port } = lance.server.address();
    const res = await fetch(`http://127.0.0.1:${port}/sante`);
    expect(res.status).toBe(200);
    expect(lance.logger.list({ component: 'serveur' }).length).toBeGreaterThan(0);
  });

  it('branche les erreurs du processus sur le journal', async () => {
    const avant = process.listenerCount('unhandledRejection');
    const quitter = vi.fn();
    lance = start({ port: 0, host: '127.0.0.1', quitter });
    await new Promise((resolve) => lance.server.once('listening', resolve));
    expect(process.listenerCount('unhandledRejection')).toBe(avant + 1);
    process.listeners('unhandledRejection').at(-1)(new Error('rejet test'));
    process.listeners('uncaughtException').at(-1)(new Error('exception test'));
    const erreurs = lance.logger.list({ component: 'process' });
    expect(erreurs.map((e) => e.message)).toEqual(expect.arrayContaining(['rejet test', 'exception test']));
    expect(quitter).toHaveBeenCalledWith(1);
    process.removeListener('unhandledRejection', process.listeners('unhandledRejection').at(-1));
    process.removeListener('uncaughtException', process.listeners('uncaughtException').at(-1));
  });
});
