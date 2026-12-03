// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

let monterEntree;
beforeAll(async () => {
  globalThis.__sansDemarrage = true;
  ({ monterEntree } = await import('../../www/musee/moteur/entree.js'));
});

const page = () => {
  document.body.className = '';
  document.body.innerHTML = '<button id="entrer"></button><canvas id="scene"></canvas><p id="message"></p><div id="manette"></div>';
};
const fenetre = (tactile) => ({ matchMedia: (q) => ({ matches: tactile ? q.includes('coarse') : q.includes('fine') }) });

describe('la manette sur l’écran d’entrée du musée', () => {
  it('sur ordinateur, pose le panneau de la manette (QR et liaison)', async () => {
    page();
    const monterPanneau = vi.fn();
    monterEntree({ doc: document, fenetre: fenetre(false), charger: vi.fn(), chargerManette: async () => ({ monterPanneau }) });
    await vi.waitFor(() => expect(monterPanneau).toHaveBeenCalledWith(document.querySelector('#manette')));
  });

  it('le cache si le module ne se charge pas, ou sur téléphone', async () => {
    page();
    monterEntree({ doc: document, fenetre: fenetre(false), charger: vi.fn(), chargerManette: async () => { throw new Error('absent'); } });
    await vi.waitFor(() => expect(document.querySelector('#manette').hidden).toBe(true));
    page();
    const chargerManette = vi.fn();
    monterEntree({ doc: document, fenetre: fenetre(true), charger: vi.fn(), chargerManette });
    expect(document.querySelector('#manette').hidden).toBe(true);
    expect(chargerManette).not.toHaveBeenCalled();
  });
});
