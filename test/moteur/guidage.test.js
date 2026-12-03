// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerVisite, codeVisite, creerGuidage, monterBandeau } from '../../www/musee/moteur/guidage.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const TITRES = { 'tuile-mer-2034': 'La tuile qui boit la mer', 'atelier-vaccins-2031': 'L’atelier à vaccins de quartier' };

const monter = (aller = vi.fn(() => true)) => {
  const element = monterBandeau(document);
  const ouvertures = [];
  const g = creerGuidage({ element, aller, titreDe: (id) => TITRES[id] ?? null, surOuverture: (o) => ouvertures.push(o) });
  return { g, element, aller, ouvertures, texte: () => element.querySelector('.guidage-texte').textContent };
};

describe('le code et les étapes d’une visite', () => {
  it('lit un code valide dans l’adresse, en majuscules', () => {
    expect(codeVisite(new URLSearchParams('visite=ab2cde'))).toBe('AB2CDE');
    expect(codeVisite(new URLSearchParams('visite=AB0CDE'))).toBeNull();
    expect(codeVisite(new URLSearchParams('visite=ABC'))).toBeNull();
    expect(codeVisite(new URLSearchParams(''))).toBeNull();
    expect(codeVisite(null)).toBeNull();
  });

  it('charge les étapes, et rien si le code est inconnu ou le réseau absent', async () => {
    const envoyer = vi.fn(async () => ({ ok: true, json: async () => ({ titre: 'Visite de nuit', etapes: [{ id: 'tuile-mer-2034' }, { titre: 'sans id' }] }) }));
    await expect(chargerVisite('AB2CDE', envoyer)).resolves.toEqual({ titre: 'Visite de nuit', etapes: [{ id: 'tuile-mer-2034' }] });
    expect(envoyer).toHaveBeenCalledWith('/api/visites/AB2CDE');
    await expect(chargerVisite('AB2CDE', async () => ({ ok: false }))).resolves.toBeNull();
    await expect(chargerVisite('AB2CDE', async () => ({ ok: true, json: async () => ({ etapes: [] }) }))).resolves.toBeNull();
    await expect(chargerVisite('AB2CDE', async () => ({ ok: true, json: async () => ({ etapes: [{ id: 'x' }] }) }))).resolves.toEqual({ titre: 'Ta visite', etapes: [{ id: 'x' }] });
    await expect(chargerVisite('AB2CDE', async () => Promise.reject(new Error('réseau')))).resolves.toBeNull();
    await expect(chargerVisite(null, envoyer)).resolves.toBeNull();
    await expect(chargerVisite('AB2CDE', null)).resolves.toBeNull();
  });
});

describe('le bandeau du guide', () => {
  it('propose une œuvre, et ne mène le visiteur qu’après son oui', () => {
    const { g, element, aller, ouvertures, texte } = monter();
    expect(element.hidden).toBe(true);
    expect(g.proposer('../x')).toBe(false);
    expect(g.proposer('tuile-mer-2034')).toBe(true);
    expect(element.hidden).toBe(false);
    expect(texte()).toBe('Le guide propose : aller voir « La tuile qui boit la mer »');
    expect(aller).not.toHaveBeenCalled();
    element.querySelector('.guidage-oui').click();
    expect(aller).toHaveBeenCalledWith('tuile-mer-2034');
    expect(element.hidden).toBe(true);
    expect(ouvertures).toEqual([true, false]);
    expect(g.accepter()).toBe(false);
  });

  it('un non efface la proposition, sans bouger', () => {
    const { g, element, aller } = monter();
    g.proposer('oeuvre-inconnue-2040');
    expect(element.querySelector('.guidage-texte').textContent).toContain('« oeuvre-inconnue-2040 »');
    element.querySelector('.guidage-non').click();
    expect(element.hidden).toBe(true);
    expect(aller).not.toHaveBeenCalled();
    expect(g.refuser()).toBe(false);
    expect(g.ouverte).toBe(false);
  });

  it('mène une visite d’étape en étape, chacune proposée', () => {
    const { g, aller, texte } = monter();
    expect(g.demarrerVisite({ titre: 'Visite', etapes: [] })).toBe(false);
    expect(g.demarrerVisite({ titre: 'Visite de nuit', etapes: [{ id: 'tuile-mer-2034' }, { id: 'atelier-vaccins-2031' }, { id: 'autre-2040', titre: 'Une autre' }] })).toBe(true);
    expect(texte()).toBe('Visite de nuit · étape 1 / 3 : « La tuile qui boit la mer »');
    // pendant une visite, le guide n'interrompt pas
    expect(g.proposer('atelier-vaccins-2031')).toBe(false);
    g.accepter();
    expect(aller).toHaveBeenLastCalledWith('tuile-mer-2034');
    expect(texte()).toBe('Visite de nuit · étape 2 / 3 : « L’atelier à vaccins de quartier »');
    g.accepter();
    expect(texte()).toBe('Visite de nuit · étape 3 / 3 : « Une autre »');
    expect(g.proposition).toMatchObject({ id: 'autre-2040', source: 'visite', etape: 2 });
    g.accepter();
    expect(g.ouverte).toBe(false);
    // la visite finie, le guide peut de nouveau proposer
    expect(g.proposer('tuile-mer-2034')).toBe(true);
  });

  it('un non arrête la visite, et le bandeau sur téléphone n’annonce pas les touches', () => {
    const { g } = monter();
    g.demarrerVisite({ titre: 'V', etapes: [{ id: 'a' }, { id: 'b' }] });
    g.refuser();
    expect(g.proposer('tuile-mer-2034')).toBe(true);
    const tel = monterBandeau(document, true);
    expect(tel.querySelector('.guidage-oui').textContent).toBe('Y aller');
    expect(creerGuidage({ element: null, aller: () => false }).proposer('x')).toBe(true);
  });
});
