// @vitest-environment happy-dom
// Tests du front (www/app.js). SonarCloud compte le JS du navigateur dans la
// couverture : chaque module de www/ doit avoir ses tests ici.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ici = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(ici, '..', 'www', 'index.html'), 'utf8');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const reponse = (data) => Promise.resolve({ json: () => Promise.resolve(data) });

function definir(nom, valeur) {
  Object.defineProperty(navigator, nom, { configurable: true, value: valeur });
}

async function demarrer({ items = [], liens = [], lang, theme, sombre = false, enLigne = true, avecSw = true } = {}) {
  vi.resetModules();
  document.documentElement.lang = 'fr';
  delete document.documentElement.dataset.theme;
  document.body.innerHTML = body;
  localStorage.clear();
  if (lang) localStorage.setItem('lang', lang);
  if (theme) localStorage.setItem('theme', theme);

  const fetchMock = vi.fn((url) => reponse(String(url).startsWith('/api/partage') ? liens : items));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: sombre })));
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => enLigne });
  const beacon = vi.fn(() => true);
  definir('sendBeacon', beacon);
  const register = vi.fn(() => Promise.resolve());
  if (avecSw) definir('serviceWorker', { register });
  else delete navigator.serviceWorker;

  const module = await import('../www/app.js');
  await flush();
  return { module, fetchMock, beacon, register };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('front : données', () => {
  it('affiche les éléments de l’API en texte brut (aucune injection HTML)', async () => {
    await demarrer({ items: [{ id: 7, titre: '<img src=x onerror=alert(1)>', description: 'Desc' }, { id: 8, titre: 'Sans description' }] });
    const li = document.querySelectorAll('#elements li');
    expect(li).toHaveLength(2);
    expect(li[0].id).toBe('element-7');
    expect(li[0].querySelector('h3').textContent).toBe('<img src=x onerror=alert(1)>');
    expect(document.querySelector('#elements img')).toBeNull();
    expect(li[1].querySelector('p').textContent).toBe('');
  });

  it('relance la recherche à la saisie, avec une requête encodée', async () => {
    const { fetchMock } = await demarrer();
    const champ = document.getElementById('q');
    champ.value = 'été & co';
    champ.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    expect(fetchMock).toHaveBeenCalledWith('/api/items?q=%C3%A9t%C3%A9%20%26%20co');
  });

  it('affiche les liens de partage sans script tiers', async () => {
    await demarrer({ liens: [{ reseau: 'LinkedIn', url: 'https://www.linkedin.com/sharing/share-offsite/?url=x' }] });
    const a = document.querySelector('#partage a');
    expect(a.textContent).toBe('LinkedIn');
    expect(a.rel).toBe('noopener');
    expect(a.target).toBe('_blank');
  });
});

describe('front : langue et thème', () => {
  it('démarre en français et bascule en anglais', async () => {
    await demarrer();
    expect(document.documentElement.lang).toBe('fr');
    document.getElementById('langue').click();
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('h1').textContent).toBe('National topic title');
    expect(document.getElementById('langue').textContent).toBe('Français');
    expect(localStorage.getItem('lang')).toBe('en');
    document.getElementById('langue').click();
    expect(document.documentElement.lang).toBe('fr');
  });

  it('reprend la langue enregistrée', async () => {
    await demarrer({ lang: 'en' });
    expect(document.querySelector('[data-i18n="search"]').textContent).toBe('Search');
  });

  it('suit la préférence système puis le bouton thème', async () => {
    await demarrer({ sombre: true });
    expect(document.documentElement.dataset.theme).toBe('dark');
    document.getElementById('theme').click();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.getElementById('theme').getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('reprend le thème enregistré', async () => {
    await demarrer({ theme: 'dark' });
    expect(document.getElementById('theme').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('front : hors ligne et erreurs', () => {
  it('montre la bannière hors ligne et la cache au retour du réseau', async () => {
    await demarrer({ enLigne: false });
    const banniere = document.getElementById('hors-ligne');
    expect(banniere.hidden).toBe(false);
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    globalThis.dispatchEvent(new Event('online'));
    expect(banniere.hidden).toBe(true);
  });

  it('enregistre le service worker quand le navigateur le permet', async () => {
    const { register } = await demarrer();
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('fonctionne sans service worker', async () => {
    await demarrer({ avecSw: false });
    expect(document.querySelectorAll('#elements li')).toHaveLength(0);
  });

  it('remonte les erreurs JS et les promesses rejetées au journal', async () => {
    const { beacon } = await demarrer();
    globalThis.dispatchEvent(new ErrorEvent('error', { message: 'boum', filename: '/app.js', lineno: 3, error: new Error('boum') }));
    const rejet = new Event('unhandledrejection');
    Object.defineProperty(rejet, 'reason', { value: new Error('promesse') });
    globalThis.dispatchEvent(rejet);
    const rejetBrut = new Event('unhandledrejection');
    Object.defineProperty(rejetBrut, 'reason', { value: 'texte' });
    globalThis.dispatchEvent(rejetBrut);
    expect(beacon).toHaveBeenCalledWith('/api/logs/client', expect.any(Blob));
    const messages = await Promise.all(beacon.mock.calls.map(([, blob]) => blob.text()));
    expect(messages.some((m) => m.includes('"boum"'))).toBe(true);
    expect(messages.some((m) => m.includes('"promesse"'))).toBe(true);
    expect(messages.some((m) => m.includes('"texte"'))).toBe(true);
  });
});
