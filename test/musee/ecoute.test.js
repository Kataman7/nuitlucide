// @vitest-environment happy-dom
// L'audiodescription dans la visite sans 3D : un lien par œuvre (src/musee/visite.js), que
// www/ecoute.js change en bouton lecture et pause.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { AUDIODESCRIPTIONS, renderEcoute, renderVisite } from '../../src/musee/visite.js';
import { brancherEcoutes } from '../../www/ecoute.js';

const musee = chargerMusee();
const page = renderVisite(musee, lireEditions());
const corps = page.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

// Un faux lecteur : il retient ce qu'on lui demande, et peut échouer à la demande.
function faux() {
  const crees = [];
  const creerAudio = (url) => {
    const a = new EventTarget();
    Object.assign(a, { url, paused: true, play: vi.fn(() => { a.paused = false; return Promise.resolve(); }), pause: vi.fn(() => { a.paused = true; }) });
    crees.push(a);
    return a;
  };
  return { crees, creerAudio };
}

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.lang = 'fr';
});

describe('l’audiodescription', () => {
  it('a une piste pour chacune des 40 œuvres, liée sous son cartel', () => {
    expect(AUDIODESCRIPTIONS.size).toBe(musee.oeuvres.length);
    const piste = AUDIODESCRIPTIONS.get('film-trou-noir-2036');
    const html = renderEcoute({ id: 'film-trou-noir-2036' });
    expect(html).toContain(`href="${piste.url}" data-audio="${piste.url}" data-i18n="ecouter">Écouter l’audiodescription</a>`);
    expect(html).toContain(`${Math.round(piste.duree)}&nbsp;s`);
    expect(renderEcoute({ id: 'inconnue' })).toBe('');
    expect(renderEcoute({ id: 'x' }, new Map([['x', { url: 'https://medias.nuitlucide.fr/a.mp3' }]]))).not.toContain('&nbsp;s');
    expect(page.match(/data-audio=/g)).toHaveLength(musee.oeuvres.length);
  });

  it('joue au clic seulement, met en pause au second, et n’en joue qu’une à la fois', async () => {
    document.body.innerHTML = corps;
    const { crees, creerAudio } = faux();
    const ecoutes = brancherEcoutes(document, { creerAudio });
    const [premier, second] = document.querySelectorAll('[data-audio]');
    expect(crees).toHaveLength(0);
    premier.click();
    expect(crees[0].preload).toBe('none');
    expect(crees[0].play).toHaveBeenCalled();
    expect(premier.textContent).toBe('Mettre en pause');
    expect(premier.getAttribute('aria-pressed')).toBe('true');
    premier.click();
    expect(crees[0].pause).toHaveBeenCalled();
    expect(premier.textContent).toBe('Écouter l’audiodescription');
    premier.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(crees[0].play).toHaveBeenCalledTimes(2);
    second.click();
    expect(crees[0].pause).toHaveBeenCalledTimes(2);
    expect(crees).toHaveLength(2);
    expect(ecoutes.lecture).toBe(second.dataset.audio);
    crees[1].dispatchEvent(new Event('ended'));
    expect(second.getAttribute('aria-pressed')).toBe('false');
    premier.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(crees).toHaveLength(2);
  });

  it('revient à « Écouter » si le son refuse de partir, et suit la langue', async () => {
    document.body.innerHTML = corps;
    const creerAudio = () => Object.assign(new EventTarget(), { paused: true, play: () => Promise.reject(new Error('bloqué')), pause: () => {} });
    const ecoutes = brancherEcoutes(document, { creerAudio });
    const lien = document.querySelector('[data-audio]');
    lien.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(lien.getAttribute('aria-pressed')).toBe('false');
    document.documentElement.lang = 'en';
    document.dispatchEvent(new CustomEvent('langue-changee'));
    expect(lien.textContent).toBe('Listen to the audio description (in French)');
    ecoutes.arreter();
    brancherEcoutes(document).arreter();
  });
});
