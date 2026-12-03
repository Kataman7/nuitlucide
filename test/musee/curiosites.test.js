// @vitest-environment happy-dom
// Les curiosités de la visite : cuvette 2020, mule QrX16, CH2019 et son serpent, troll de Discord.
import { afterEach, describe, expect, it } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { CURIOSITES, renderCuriosite, renderVisite } from '../../src/musee/visite.js';
import { creerLucioles } from '../../www/lucioles.js';

const musee = chargerMusee();
const page = renderVisite(musee, lireEditions());

afterEach(() => { document.body.innerHTML = ''; });

describe('les curiosités', () => {
  it('sont quatre, chacune dans une vraie salle, avec sa source', () => {
    expect(CURIOSITES.map((c) => c.id)).toEqual(['cuvette-2020', 'qrx16-2018', 'ch2019-2018', 'troll-discord']);
    for (const c of CURIOSITES) {
      expect(musee.salle(c.salle), c.id).not.toBeNull();
      expect(c.source).toMatch(/Nuit de l’Info 20(18|20|26)/);
      expect(page).toContain(`data-curiosite="${c.id}"`);
    }
  });

  it('se lisent au clavier sans script : un details natif, nommé', () => {
    document.body.innerHTML = renderCuriosite(CURIOSITES[0]);
    const d = document.querySelector('details');
    expect(d.querySelector('summary').getAttribute('aria-label')).toContain('cuvette');
    expect(d.textContent).toContain('assommer');
    expect(d.classList.contains('curiosite-droite')).toBe(true);
    document.body.innerHTML = renderCuriosite(CURIOSITES[3]);
    expect(document.querySelector('details').classList.contains('curiosite-droite')).toBe(false);
  });

  it('ont un indice visible dans l’introduction de la visite', () => {
    expect(page).toContain('une cuvette, une mule, un serpent et un troll');
  });

  it('sont révélées par la lampe, comme les lucioles', () => {
    document.body.innerHTML = renderCuriosite(CURIOSITES[1]);
    const d = document.querySelector('[data-curiosite]');
    d.getBoundingClientRect = () => ({ left: 0, top: 0, width: 44, height: 44 });
    const l = creerLucioles(document);
    l.eclairer(20, 20);
    expect(d.hasAttribute('data-visible')).toBe(true);
    l.eclairer(900, 900);
    expect(d.hasAttribute('data-visible')).toBe(false);
  });
});
