// @vitest-environment happy-dom
// L'affichage du carnet et ses succès dans la visite sans 3D (www/carnet.js).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { renderVisite } from '../../src/musee/visite.js';
import { libelleSucces, monterCarnet, suivreVisite, texteSucces } from '../../www/carnet.js';
import { creerCaisse } from '../../www/jetons.js';
import { creerCarnet, SUCCES } from '../../www/succes.js';

const musee = chargerMusee();
const page = renderVisite(musee, lireEditions());
const corps = page.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

function monter() {
  document.body.innerHTML = corps;
  const caisse = creerCaisse();
  const carnet = creerCarnet(localStorage, { caisse, cible: document });
  return { caisse, carnet };
}
const $ = (id) => document.getElementById(id);
const reveiller = (caisse, id) => {
  caisse.reveil(id);
  document.querySelector(`[data-reveil="${id}"]`).dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true, detail: { id } }));
};

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('le panneau du carnet', () => {
  it('reste caché sans script, puis liste les quinze succès avec leurs jetons', () => {
    expect(page).toContain('<details id="carnet" class="carnet" hidden>');
    // La liste défile : elle prend le focus pour se lire au clavier (axe, scrollable-region-focusable).
    expect(page).toContain('<ol id="carnet-liste" class="carnet-liste" tabindex="0" aria-label="Les succès du carnet">');
    const { carnet } = monter();
    monterCarnet(document, carnet);
    expect($('carnet').hidden).toBe(false);
    expect($('carnet-total').textContent).toBe(String(SUCCES.length));
    expect($('carnet-liste').children).toHaveLength(SUCCES.length);
    expect($('carnet-liste').textContent).toContain('Jackpot');
  });

  it('annonce un succès débloqué, le coche, puis efface la bulle', () => {
    const { carnet } = monter();
    let effacer;
    monterCarnet(document, carnet, { planifier: (fn) => { effacer = fn; } });
    carnet.debloquer('jackpot');
    expect($('carnet-nombre').textContent).toBe('1');
    expect(document.querySelector('.carnet-succes[data-acquis]').textContent).toContain('Jackpot');
    expect($('carnet-bulle').hidden).toBe(false);
    expect($('carnet-bulle').textContent).toBe('Succès\u00a0: Jackpot, +2 jetons.');
    expect($('annonce').textContent).toBe('Succès\u00a0: Jackpot, +2 jetons.');
    effacer();
    expect($('carnet-bulle').hidden).toBe(true);
    expect(texteSucces({ titre: 'X', jetons: 1 })).toBe('Succès\u00a0: X, +1 jeton.');
  });

  it('parle anglais quand l’interface est en anglais, et suit la bascule', () => {
    const { carnet } = monter();
    monterCarnet(document, carnet, { planifier: () => {} });
    document.documentElement.lang = 'en';
    document.dispatchEvent(new CustomEvent('langue-changee', { detail: { lang: 'en' } }));
    expect($('carnet-liste').textContent).toContain('A question for Pythia');
    carnet.debloquer('jackpot');
    expect($('carnet-bulle').textContent).toBe('Achievement: Jackpot!, +2 tokens.');
    expect(texteSucces({ id: 'pythie', jetons: 1 }, 'en')).toBe('Achievement: A question for Pythia, +1 token.');
    expect(libelleSucces({ titre: 'T', description: 'D' }, 'en')).toEqual({ titre: 'T', description: 'D' });
    document.documentElement.lang = 'fr';
  });

  it('se monte aussi sur une page sans panneau, et se démonte', () => {
    document.body.innerHTML = '<p id="carnet-bulle" hidden></p>';
    const carnet = creerCarnet(localStorage, { caisse: creerCaisse(), cible: document });
    const monte = monterCarnet(document, carnet, { planifier: () => {} });
    carnet.debloquer('pythie');
    expect($('carnet-bulle').textContent).toContain('Une question à Pythie');
    monte.arreter();
    carnet.debloquer('jackpot');
    expect($('carnet-bulle').textContent).toContain('Pythie');
  });
});

describe('les succès de la visite', () => {
  it('débloque le premier réveil, puis la salle entière quand toutes ses œuvres sont réveillées', () => {
    const { caisse, carnet } = monter();
    suivreVisite(document, carnet, caisse);
    const sante = musee.oeuvresDe('sante').map((o) => o.id);
    reveiller(caisse, sante[0]);
    expect(carnet.acquis('premier-reveil')).toBe(true);
    expect(carnet.acquis('salle-entiere')).toBe(false);
    for (const id of sante.slice(1)) reveiller(caisse, id);
    expect(carnet.acquis('salle-entiere')).toBe(true);
    expect(carnet.acquis('tout-le-musee')).toBe(false);
    for (const o of musee.oeuvres) reveiller(caisse, o.id);
    expect(carnet.acquis('tout-le-musee')).toBe(true);
  });

  it('ignore un réveil sans œuvre', () => {
    const { caisse, carnet } = monter();
    suivreVisite(document, carnet, caisse);
    $('visite').dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true }));
    expect(carnet.debloques).toEqual([]);
  });

  it('compte une histoire vraie lue, une curiosité trouvée et une visite guidée finie', () => {
    const { caisse, carnet } = monter();
    suivreVisite(document, carnet, caisse);
    const histoire = document.querySelector('.racine-histoire');
    histoire.open = true;
    histoire.dispatchEvent(new Event('toggle'));
    const curiosite = document.querySelector('.curiosite');
    curiosite.open = false;
    curiosite.dispatchEvent(new Event('toggle'));
    expect(carnet.acquis('curiosite')).toBe(false);
    curiosite.open = true;
    curiosite.dispatchEvent(new Event('toggle'));
    document.dispatchEvent(new CustomEvent('visite-guidee-finie', { detail: { id: 'soigner-le-monde' } }));
    expect(carnet.debloques).toEqual(expect.arrayContaining(['histoire-vraie', 'curiosite', 'visite-guidee']));
  });

  it('paie les lucioles et le final des vingt Nuits dans la vraie visite', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    document.body.innerHTML = corps;
    const { brancherVisite } = await import('../../www/visite.js');
    const visite = brancherVisite(document, { envoyer: vi.fn(), chargerGuide: () => Promise.resolve({ monterAssistant: vi.fn() }) });
    for (const e of lireEditions()) visite.lucioles.trouver(e.annee);
    expect(visite.carnet.acquis('premiere-luciole')).toBe(true);
    expect(visite.carnet.acquis('vingt-nuits')).toBe(true);
    vi.unstubAllGlobals();
  });
});
