// @vitest-environment happy-dom
// La page du labo, avec les vraies données et un faux serveur.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cas, controles, lireEditions, resultat } from '../../src/labo/calcul.js';
import { monterLabo } from '../../www/labo/labo.js';

const corps = readFileSync(path.resolve('www/labo/index.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
const page = corps.replace(/<script[\s\S]*?<\/script>/g, ''); // le module est importé par le test lui-même
const editions = lireEditions();
const bilan = () => ({ resultat: resultat(editions), cas: cas(editions), editions: controles(editions), decisions: [] });
const reponse = (status, corps) => Promise.resolve({ ok: status < 400, status, json: () => (corps === undefined ? Promise.reject(new Error('vide')) : Promise.resolve(corps)) });
const attendre = () => new Promise((r) => setTimeout(r, 0));
const plat = (s) => s.replace(/\s+/g, ' ');

const decision = { numero: 1, quand: '2026-12-03T21:00:00Z', cas: 'en-cours-2026', titre: 'L’édition 2026 comptée avant la fin', libelle: 'Correction acceptée', motif: '<img src=x onerror=1>', retenu: '×30,6' };

async function ouvrir(fetchImpl, options = {}) {
  document.body.className = 'page-labo';
  document.body.innerHTML = page;
  const labo = monterLabo(document, { fetchImpl, ouvrir: null, ...options });
  await labo.pret;
  return document;
}

afterEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
  vi.unstubAllGlobals();
});

describe('page du labo', () => {
  it('montre le résultat, sa règle, ses sources et les vingt éditions', async () => {
    const doc = await ouvrir(() => reponse(200, bilan()));
    expect(doc.querySelector('[data-labo="facteur"]').textContent).toBe('×30,6');
    expect(doc.querySelector('[data-labo="regle"]').textContent).toContain('dernière édition close');
    expect([...doc.querySelectorAll('[data-labo="sources"] a')].map((a) => a.href)).toEqual(['https://www.nuitdelinfo.com/archives/2007', 'https://www.nuitdelinfo.com/archives/2025']);
    expect(doc.querySelectorAll('[data-labo="barres"] li')).toHaveLength(20);
    expect([...doc.querySelectorAll('[data-labo="barres"] li')].map((li) => li.dataset.etat).filter((e) => e !== 'autre')).toEqual(['calcul', 'signalee', 'signalee', 'signalee', 'calcul', 'en-cours']);
    expect(doc.querySelectorAll('[data-labo="lignes"] tr')).toHaveLength(20);
    expect(doc.querySelectorAll('.labo-cas')).toHaveLength(4);
    expect(doc.querySelector('[data-labo="registre"]').textContent).toContain('La première ligne est pour toi.');
    expect(doc.querySelector('[data-decision-de]').textContent).toBe('Aucune décision sur ce cas.');
  });

  it('dessine une barre vide pour une édition sans participants relevés', async () => {
    const donnees = bilan();
    donnees.editions.at(-1).participants = null;
    const doc = await ouvrir(() => reponse(200, donnees));
    const derniere = doc.querySelector('[data-labo="barres"] li:last-child');
    expect(derniere.title).toMatch(/: — participants$/);
    expect(derniere.style.getPropertyValue('--part')).toBe('0');
  });

  it('montre les racines relues à la source, preuve par preuve', async () => {
    const releve = {
      releveLe: '2026-12-03T22:50:00Z',
      phrase: '1 racines sur 2 confirmées par la page citée.',
      racines: [
        { id: 'a', racine: 'Les ciseaux CRISPR', annee: 2012, source: 'https://www.exemple.test/a', sourceNom: 'Comité', verdict: 'confirmee', preuves: [{ texte: 'Doudna', trouvee: true }] },
        { id: 'b', racine: 'Le tour du monde', source: 'https://www.exemple.test/b', verdict: 'inconnu', preuves: [{ texte: 'Piccard', trouvee: false }] },
        { id: 'c', racine: 'Page barrée', source: 'https://www.exemple.test/c', verdict: 'non-lue', preuves: [] },
        { id: 'd', racine: 'Page relue', source: 'https://www.exemple.test/d', verdict: 'non-lue', preuves: [], relecture: { le: '2026-12-04', verdict: 'partielle', preuves: [{ texte: '196', trouvee: false }], note: 'La page dit 195.' } },
      ],
    };
    const doc = await ouvrir((url) => (url === '/api/labo/sources' ? reponse(200, releve) : reponse(200, bilan())));
    expect(doc.querySelector('[data-labo="sources-resume"]').textContent).toContain('confirmées par la page citée. Relevé du 3 décembre 2026');
    const lignes = [...doc.querySelectorAll('[data-labo="racines"] tr')].map((tr) => plat(tr.textContent));
    expect(lignes[0]).toContain('Doudna ✓');
    expect(lignes[0]).toContain('Confirmée');
    expect(lignes[1]).toContain('Piccard ✗');
    expect(lignes[1]).toContain('À relire');
    expect(lignes[1]).toContain('exemple.test/b');
    expect(lignes[2]).toContain('Page refusée au robot');
    expect(lignes[3]).toContain('196 ✗');
    expect(lignes[3]).toContain('relue au navigateur le 4 décembre : en partie');
    expect(lignes[3]).toContain('La page dit 195.');
    expect(doc.querySelector('[data-labo="racines"] a').getAttribute('href')).toBe('/visite#oeuvre-a');
  });

  it('dit quand le relevé des sources manque, sans gêner le chiffre', async () => {
    const doc = await ouvrir((url) => (url === '/api/labo/sources' ? reponse(404, {}) : reponse(200, { ...bilan() })));
    expect(doc.querySelector('[data-labo="sources-resume"]').textContent).toBe('Le relevé des sources ne répond pas pour le moment.');
    expect(doc.querySelector('[data-labo="facteur"]').textContent).toBe('×30,6');
    document.body.innerHTML = '';
    const sans = await ouvrir((url) => (url === '/api/labo/sources' ? reponse(200, { phrase: 'Aucune.', racines: [] }) : reponse(200, bilan())));
    expect(sans.querySelector('[data-labo="sources-resume"]').textContent).toBe('Aucune.');
  });

  it('rappelle sur chaque cas sa décision la plus récente', async () => {
    const recente = { ...decision, numero: 2, motif: 'la dernière en date' };
    const doc = await ouvrir(() => reponse(200, { ...bilan(), decisions: [recente, decision] }));
    expect(doc.querySelectorAll('[data-labo="registre"] li')).toHaveLength(2);
    expect(doc.querySelector('[data-decision-de="en-cours-2026"]').textContent).toContain('Dernière décision, n° 2');
    expect(doc.querySelector('[data-decision-de="chute-2020"]').textContent).toBe('Aucune décision sur ce cas.');
  });

  it('rejoue un cas : avant et après, côte à côte', async () => {
    const doc = await ouvrir(() => reponse(200, bilan()), { ouvrir: 'chute-2020' });
    expect(doc.querySelector('#rejeu-chute-2020').hidden).toBe(false);
    const bouton = doc.querySelector('#cas-en-cours-2026 button[aria-controls]');
    expect(doc.querySelector('#rejeu-en-cours-2026').hidden).toBe(true);
    bouton.click();
    expect(doc.querySelector('#rejeu-en-cours-2026').hidden).toBe(false);
    expect(bouton.getAttribute('aria-expanded')).toBe('true');
    const cellules = [...doc.querySelectorAll('#rejeu-en-cours-2026 tbody tr')[0].querySelectorAll('strong')].map((s) => s.textContent);
    expect(cellules).toEqual(['×25,1', '×30,6']);
    bouton.click();
    expect(doc.querySelector('#rejeu-en-cours-2026').hidden).toBe(true);
  });

  it('ouvre le cas visé par un lien direct ou par un lien du tableau', async () => {
    window.location.hash = '#cas-detail-2023';
    const doc = await ouvrir(() => reponse(200, bilan()));
    expect(doc.querySelector('#rejeu-detail-2023').hidden).toBe(false);
    expect(doc.querySelector('#rejeu-manque-2009').hidden).toBe(true);
    window.location.hash = '#cas-manque-2009';
    window.dispatchEvent(new Event('hashchange'));
    expect(doc.querySelector('#rejeu-manque-2009').hidden).toBe(false);
    window.location.hash = '';
    window.dispatchEvent(new Event('hashchange'));
    expect(doc.querySelector('#rejeu-chute-2020').hidden).toBe(true);
  });

  it('mène aux trois temps du contrôle par une adresse chacun', async () => {
    const origine = Element.prototype.scrollIntoView;
    const vu = vi.fn();
    Element.prototype.scrollIntoView = function () {
      vu(this.id);
    };
    window.location.hash = '#registre';
    const doc = await ouvrir(() => reponse(200, bilan()));
    expect([...doc.querySelectorAll('nav[aria-label="Les trois temps du contrôle"] a')].map((a) => a.getAttribute('href'))).toEqual(['#resultat', '#cas-en-cours-2026', '#registre']);
    for (const id of ['resultat', 'cas-en-cours-2026', 'registre']) expect(doc.getElementById(id)).not.toBeNull();
    expect(vu).toHaveBeenCalledWith('registre');
    Element.prototype.scrollIntoView = origine;
    window.location.hash = '';
  });

  it('ramène un lien vers le relevé des sources à sa place, une fois la page complète', async () => {
    const origine = Element.prototype.scrollIntoView;
    const vu = vi.fn();
    Element.prototype.scrollIntoView = function () {
      vu(this.id);
    };
    window.location.hash = '#sources';
    const doc = await ouvrir(() => reponse(200, bilan()));
    expect(vu).toHaveBeenCalledWith('sources');
    expect(doc.querySelector('#sources details').open).toBe(true);
    Element.prototype.scrollIntoView = origine;
    window.location.hash = '';
  });

  it('enregistre la décision et le motif, sans jamais l’interpréter comme du HTML', async () => {
    const fetchImpl = vi.fn((url, options) => {
      if (url === '/api/labo') return reponse(200, bilan());
      if (options?.method === 'POST') return reponse(201, { decision });
      return reponse(200, { decisions: [decision] });
    });
    const doc = await ouvrir(fetchImpl, { ouvrir: 'en-cours-2026' });
    const form = doc.querySelector('#rejeu-en-cours-2026 form');
    const envoyer = async () => {
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      for (let i = 0; i < 4; i++) await attendre();
    };
    await envoyer();
    expect(form.querySelector('[role="status"]').textContent).toBe('Choisis une réponse et écris ton motif.');
    form.querySelector('input[value="accepter"]').checked = true;
    form.querySelector('textarea').value = 'Chiffre provisoire.';
    await envoyer();
    const [, options] = fetchImpl.mock.calls.find(([, o]) => o?.method === 'POST');
    expect(JSON.parse(options.body)).toEqual({ cas: 'en-cours-2026', choix: 'accepter', motif: 'Chiffre provisoire.' });
    expect(form.querySelector('[role="status"]').textContent).toBe('Décision n° 1 enregistrée. Résultat retenu : ×30,6. Voir dans le registre');
    expect(form.querySelector('[role="status"] a').getAttribute('href')).toBe('#registre');
    expect(doc.querySelector('[data-labo="registre"] img')).toBeNull();
    expect(doc.querySelector('[data-labo="registre"]').textContent).toContain('<img src=x onerror=1>');
    expect(plat(doc.querySelector('[data-decision-de="en-cours-2026"]').textContent)).toContain('correction acceptée');
    expect(form.querySelector('button').disabled).toBe(false);
  });

  it('guide à l’écoute : chaque bouton nomme son cas, une saisie incomplète mène au champ', async () => {
    const doc = await ouvrir(() => reponse(200, bilan()), { ouvrir: 'chute-2020' });
    const titres = [...doc.querySelectorAll('.labo-cas button[aria-controls]')].map((b) => doc.getElementById(b.getAttribute('aria-describedby')).textContent);
    expect(titres).toEqual(bilan().cas.map((c) => c.titre));
    const form = doc.querySelector('#rejeu-chute-2020 form');
    const envoyer = () => form.dispatchEvent(new Event('submit', { cancelable: true }));
    envoyer();
    expect(doc.activeElement).toBe(form.querySelector('input[type="radio"]'));
    form.querySelector('input[value="accepter"]').checked = true;
    const motif = form.querySelector('textarea');
    motif.value = '   ';
    envoyer();
    expect(doc.activeElement).toBe(motif);
    expect(motif.getAttribute('aria-invalid')).toBe('true');
    expect(doc.getElementById(motif.getAttribute('aria-describedby')).textContent).toBe('Choisis une réponse et écris ton motif.');
    motif.dispatchEvent(new Event('input'));
    expect([motif.hasAttribute('aria-invalid'), motif.hasAttribute('aria-describedby')]).toEqual([false, false]);
  });

  it('dit pourquoi une décision est refusée', async () => {
    const doc = await ouvrir((url) => (url === '/api/labo' ? reponse(200, bilan()) : reponse(429, { erreur: 'Beaucoup de décisions d’un coup.' })), { ouvrir: 'detail-2023' });
    const form = doc.querySelector('#rejeu-detail-2023 form');
    form.querySelector('input[value="verifier"]').checked = true;
    form.querySelector('textarea').value = 'À vérifier.';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    for (let i = 0; i < 4; i++) await attendre();
    expect(form.querySelector('[role="status"]').textContent).toBe('Beaucoup de décisions d’un coup.');
  });

  it('s’excuse quand le serveur ne répond pas ou n’a rien', async () => {
    const panne = await ouvrir(() => reponse(500, undefined));
    expect(panne.querySelector('[data-labo="phrase"]').textContent).toBe('Le labo ne répond pas.');
    const vide = await ouvrir(() => reponse(200, { resultat: null }));
    expect(vide.querySelector('[data-labo="phrase"]').textContent).toContain('vides');
    expect(vide.querySelector('[data-labo="facteur"]').textContent).toBe('—');
  });

  it('se lance seule sur la page du labo', async () => {
    vi.resetModules();
    const fetchImpl = vi.fn(() => reponse(200, bilan()));
    vi.stubGlobal('fetch', fetchImpl);
    document.body.className = 'page-labo';
    document.body.innerHTML = page;
    await import('../../www/labo/labo.js');
    for (let i = 0; i < 4; i++) await attendre();
    expect(fetchImpl).toHaveBeenCalledWith('/api/labo', undefined);
    expect(document.querySelector('[data-labo="facteur"]').textContent).toBe('×30,6');
  });
});
