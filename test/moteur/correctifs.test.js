// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { monterCompteur } from '../../www/musee/moteur/cartel.js';
import { brancherClavier, creerEtat } from '../../www/musee/moteur/controles.js';
import { detecterNiveau } from '../../www/musee/moteur/regulateur.js';

describe('correctifs du moteur', () => {
  it('une touche F tenue ne bascule la lampe qu’une fois', () => {
    const surAction = vi.fn();
    const cible = new EventTarget();
    brancherClavier(creerEtat(), cible, { surAction });
    const appui = (repeat) => {
      const e = new Event('keydown');
      Object.assign(e, { code: 'KeyF', key: 'f', repeat });
      cible.dispatchEvent(e);
    };
    appui(false);
    appui(true);
    appui(true);
    expect(surAction).toHaveBeenCalledTimes(1);
    expect(surAction).toHaveBeenCalledWith('lampe');
  });

  it('les puces intégrées Arc, Vega et Radeon des processeurs restent en niveau moyen', () => {
    for (const gpu of ['ANGLE (Intel, Intel(R) Arc(TM) Graphics, D3D11)', 'AMD Radeon RX Vega 11 Graphics', 'AMD Radeon(TM) Graphics']) {
      expect(detecterNiveau({ gpu, memoire: 16, coeurs: 8 }).niveau).toBe('moyen');
    }
    expect(detecterNiveau({ gpu: 'Intel(R) Arc(TM) A770 Graphics', memoire: 16, coeurs: 8 }).niveau).toBe('haut');
    expect(detecterNiveau({ gpu: 'NVIDIA GeForce RTX 4070', memoire: 16, coeurs: 8 }).niveau).toBe('haut');
  });

  it('deux réveils rapprochés : le nombre reste allumé jusqu’au bout du second', () => {
    const nombre = document.createElement('span');
    const libelle = document.createElement('span');
    const cible = new EventTarget();
    const minuteries = [];
    const minuterie = {
      setTimeout: (f) => minuteries.push(f) - 1,
      clearTimeout: (i) => {
        minuteries[i] = null;
      },
    };
    monterCompteur(nombre, libelle, 6, { cible, minuterie });
    const reveil = (n) => cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { trouvees: n } }));
    reveil(1);
    reveil(2);
    expect(minuteries[0]).toBeNull();
    expect('monte' in nombre.dataset).toBe(true);
    minuteries[1]();
    expect('monte' in nombre.dataset).toBe(false);
    expect(nombre.textContent).toBe('2');
  });
});
