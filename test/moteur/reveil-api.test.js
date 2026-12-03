import { describe, expect, it, vi } from 'vitest';
import { signalerReveil } from '../../www/musee/moteur/reveil.js';

describe('signalerReveil : le compteur collectif', () => {
  it('envoie l’id de l’œuvre en POST JSON et rend la réponse', async () => {
    const envoyer = vi.fn(async () => ({ ok: true, json: async () => ({ total: 42 }) }));
    await expect(signalerReveil('trou-noir', envoyer)).resolves.toEqual({ total: 42 });
    const [url, options] = envoyer.mock.calls[0];
    expect(url).toBe('/api/souvenirs');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ id: 'trou-noir' });
  });

  it('rend null sans gêner le jeu : route absente, réseau coupé ou pas de fetch', async () => {
    await expect(signalerReveil('x', async () => ({ ok: false }))).resolves.toBeNull();
    await expect(signalerReveil('x', async () => { throw new Error('hors ligne'); })).resolves.toBeNull();
    await expect(signalerReveil('x', () => { throw new Error('synchrone'); })).resolves.toBeNull();
    await expect(signalerReveil('x', null)).resolves.toBeNull();
  });
});
