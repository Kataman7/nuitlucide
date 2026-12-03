// @vitest-environment happy-dom
// La planche de style (www/planche.html + www/planche.js) : chaque composant fonctionne.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ici = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(ici, '..', '..', 'www', 'planche.html'), 'utf8');
const corps = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

async function charger() {
  vi.resetModules();
  document.body.innerHTML = corps;
  vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(f, 0));
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  return import('../../www/planche.js');
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('planche : la page', () => {
  it('est en français, a un titre, une description et des images décrites', () => {
    expect(html).toMatch(/<html lang="fr">/);
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{40,}">/);
    document.body.innerHTML = corps;
    for (const img of document.querySelectorAll('img')) {
      expect(img.hasAttribute('alt')).toBe(true);
      expect(img.getAttribute('width')).toBeTruthy();
    }
    expect(document.querySelectorAll('h1')).toHaveLength(1);
  });

  it('n’écrit aucune couleur en dur dans le HTML', () => {
    expect(corps).not.toMatch(/style="[^"]*#[0-9a-f]{3,6}/i);
  });
});

describe('planche : les composants vivants', () => {
  it('« Tout éclairer » met le hall en plein feu', async () => {
    await charger();
    document.getElementById('tout-eclairer').click();
    expect(document.getElementById('hall').dataset.lampe).toBe('plein-feu');
  });

  it('le compteur monte à chaque souvenir réveillé et s’allume un instant', async () => {
    await charger();
    const nombre = document.getElementById('compteur-nombre');
    const cartel = document.querySelector('#salle-cartels [data-reveil]');
    cartel.dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true }));
    cartel.dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true }));
    expect(nombre.textContent).toBe('2');
    expect(nombre.hasAttribute('data-monte')).toBe(true);
    await vi.waitFor(() => expect(nombre.hasAttribute('data-monte')).toBe(false));
  });

  it('le compteur ne dépasse pas le total', async () => {
    const { brancherCompteur } = await charger();
    const zone = document.createElement('div');
    const n = document.createElement('span');
    const lire = brancherCompteur(zone, n, 1);
    zone.dispatchEvent(new CustomEvent('souvenir-reveille'));
    zone.dispatchEvent(new CustomEvent('souvenir-reveille'));
    expect(lire()).toBe(1);
    expect(n.textContent).toBe('1');
  });

  it('« Rejouer l’effacement » relance l’effacement de 2046', async () => {
    await charger();
    const annee = document.getElementById('annee');
    document.getElementById('rejouer').click();
    expect(annee.hasAttribute('data-efface')).toBe(true);
    document.getElementById('rejouer').click();
    expect(annee.hasAttribute('data-efface')).toBe(true);
  });

  it('le curseur règle le réveil de la police et l’écrit', async () => {
    await charger();
    const curseur = document.getElementById('reveil');
    const specimen = document.getElementById('specimen');
    expect(document.getElementById('reveil-valeur').textContent).toBe('640 de graisse, 100 de flair');
    curseur.value = '0';
    curseur.dispatchEvent(new Event('input'));
    expect(specimen.style.getPropertyValue('--reveil')).toBe('0');
    expect(document.getElementById('reveil-valeur').textContent).toBe('200 de graisse, 0 de flair');
  });
});
