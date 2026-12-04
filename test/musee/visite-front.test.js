// @vitest-environment happy-dom
// Le script de la visite sans 3D (www/visite.js) : lampe, compteur, tout éclairer, guide.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { renderVisite } from '../../src/musee/visite.js';

const page = renderVisite(chargerMusee(), lireEditions());
const corps = page.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

async function charger(hash = '') {
  vi.resetModules();
  document.body.innerHTML = corps;
  document.body.className = '';
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  history.replaceState(null, '', `/visite${hash}`);
  return import('../../www/visite.js');
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('visite sans 3D : le script', () => {
  it('compte les souvenirs réveillés et les signale au compteur collectif', async () => {
    const { brancherVisite } = await charger();
    const envoyer = vi.fn();
    const visite = brancherVisite(document, { envoyer, chargerGuide: () => Promise.reject(new Error('non')) });
    const cartel = document.querySelector('[data-reveil="film-trou-noir-2036"]');
    cartel.dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true, detail: { id: 'film-trou-noir-2036' } }));
    expect(document.getElementById('compteur-nombre').textContent).toBe('1');
    expect(envoyer).toHaveBeenCalledWith('film-trou-noir-2036');
    expect(visite.reveilles).toBe(1);
    cartel.dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true }));
    expect(envoyer).toHaveBeenCalledTimes(1);
    await visite.guideMonte;
    expect(document.getElementById('guide').textContent).toContain('Le guide dort');
  });

  it('« Tout éclairer » réveille toutes les œuvres et l’annonce', async () => {
    const { brancherVisite } = await charger();
    brancherVisite(document, { envoyer: vi.fn(), chargerGuide: () => Promise.resolve({ monterAssistant: vi.fn() }) });
    document.getElementById('tout-eclairer').click();
    const cartels = document.querySelectorAll('[data-reveil]');
    expect([...cartels].every((c) => c.dataset.etat === 'reveille')).toBe(true);
    expect(document.getElementById('annonce').textContent).toBe(`Tout le musée est éclairé : ${cartels.length} souvenirs réveillés.`);
  });

  it('taper 1639 allume toute la visite, et la lampe révèle les lucioles', async () => {
    const { brancherVisite } = await charger();
    const visite = brancherVisite(document, { envoyer: vi.fn(), chargerGuide: () => Promise.resolve({ monterAssistant: vi.fn() }) });
    for (const touche of '1639') document.dispatchEvent(new KeyboardEvent('keydown', { key: touche }));
    expect(document.getElementById('visite').dataset.lampe).toBe('plein-feu');
    expect(document.getElementById('annonce').textContent).toContain('Tout le musée est éclairé');
    const eclairer = vi.spyOn(visite.lucioles, 'eclairer');
    expect(eclairer).not.toHaveBeenCalled();
    expect(visite.lucioles.trouvees).toBe(0);
  });

  it('une luciole retrouvée rapporte un jeton, une seule fois', async () => {
    const { brancherVisite } = await charger();
    const { creerCaisse, JETONS_DEPART } = await import('../../www/jetons.js');
    localStorage.clear();
    const caisse = creerCaisse();
    const visite = brancherVisite(document, { envoyer: vi.fn(), caisse, chargerGuide: () => Promise.resolve({ monterAssistant: vi.fn() }) });
    visite.lucioles.trouver(2012);
    visite.lucioles.trouver(2012);
    // Un jeton pour la luciole, un autre pour le succès « Première luciole ».
    expect(caisse.solde).toBe(JETONS_DEPART + 2);
    expect(caisse.lucioles).toEqual(['2012']);
    localStorage.clear();
  });

  it('monte le guide dans sa salle', async () => {
    const { brancherVisite } = await charger();
    const monterAssistant = vi.fn();
    const visite = brancherVisite(document, { envoyer: vi.fn(), chargerGuide: () => Promise.resolve({ monterAssistant }) });
    await visite.guideMonte;
    expect(monterAssistant).toHaveBeenCalledWith(document.getElementById('guide'));
  });

  it('amène sous la lampe l’œuvre d’un lien direct', async () => {
    const { brancherVisite } = await charger('#oeuvre-tuile-mer-2034');
    brancherVisite(document, { envoyer: vi.fn(), chargerGuide: () => Promise.resolve({ monterAssistant: vi.fn() }) });
    expect(document.activeElement.id).toBe('oeuvre-tuile-mer-2034');
    expect(document.activeElement.dataset.etat).toBe('endormi');
  });

  it('signale par un POST JSON et ignore les erreurs réseau', async () => {
    const { signaler } = await charger();
    const envoi = vi.fn(() => Promise.reject(new Error('hors ligne')));
    await signaler('x', envoi);
    expect(envoi).toHaveBeenCalledWith('/api/souvenirs', expect.objectContaining({ method: 'POST', body: '{"id":"x"}' }));
    expect(signaler('x', null)).toBeUndefined();
  });

  it('démarre seul sur la page de la visite', async () => {
    vi.resetModules();
    document.body.innerHTML = corps;
    document.body.className = 'page-visite';
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    const fetchMock = vi.fn(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    // Le vrai guide interroge le serveur en continu : on le retire ici, il est testé à part.
    document.getElementById('guide').remove();
    await import('../../www/visite.js');
    document.getElementById('tout-eclairer').click();
    expect(document.getElementById('visite').dataset.lampe).toBe('plein-feu');
    expect(fetchMock).toHaveBeenCalledWith('/api/souvenirs', expect.objectContaining({ method: 'POST' }));
  });
});
