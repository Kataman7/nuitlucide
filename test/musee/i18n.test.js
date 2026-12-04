// @vitest-environment happy-dom
// L'anglais : chaque texte d'interface marqué data-i18n, sur toutes les pages du site,
// a sa traduction, et chaque traduction sert. Le test parcourt www/ entier.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const www = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'www');

function pages(dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return pages(chemin);
    return nom.endsWith('.html') ? [chemin] : [];
  });
}

const cles = new Map();
for (const page of pages(www)) {
  for (const [, cle] of readFileSync(page, 'utf8').matchAll(/data-i18n="([^"]+)"/g)) {
    cles.set(cle, [...(cles.get(cle) ?? []), path.relative(www, page)]);
  }
}

async function dictionnaire() {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  return (await import('../../www/app.js')).DICT;
}

describe('les textes d’interface en anglais', () => {
  it('trouve des clés à traduire', () => {
    expect(cles.size).toBeGreaterThan(10);
  });

  it('traduit chaque clé data-i18n de chaque page, en français et en anglais', async () => {
    // L'accueil a son dictionnaire ; la visite et la machine partagent celui de www/langue.js.
    const accueil = await dictionnaire();
    const { DICT_PAGES } = await import('../../www/langue.js');
    const DICT = { fr: { ...DICT_PAGES.fr, ...accueil.fr }, en: { ...DICT_PAGES.en, ...accueil.en } };
    for (const [cle, ou] of cles) {
      expect(DICT.fr[cle], `${cle} (${ou.join(', ')}) sans français`).toBeTruthy();
      expect(DICT.en[cle], `${cle} (${ou.join(', ')}) sans anglais`).toBeTruthy();
      expect(DICT.en[cle], `${cle} non traduit`).not.toBe(DICT.fr[cle]);
    }
  });

  it('n’a pas de traduction orpheline', async () => {
    const DICT = await dictionnaire();
    const utilisees = new Set([...cles.keys(), 'switch', 'pleinFeu', 'hasardTire', 'hasardVoir', 'hasardTroisD', 'hasardRate', 'promptReflechit', 'promptReponse', 'promptVide', 'directAucune', 'directUne', 'directPlusieurs']);
    expect(Object.keys(DICT.en).filter((k) => !utilisees.has(k))).toEqual([]);
  });
});

describe('les pages du musée rendues par le serveur, en anglais', () => {
  it('traduit chaque clé de la visite sans 3D, et chaque texte de page sert', async () => {
    const { DICT_PAGES } = await import('../../www/langue.js');
    const { chargerMusee, lireEditions } = await import('../../src/data/musee.js');
    const { renderVisite } = await import('../../src/musee/visite.js');
    const html = renderVisite(chargerMusee(), lireEditions());
    const clesVisite = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]));
    expect(clesVisite.size).toBeGreaterThan(15);
    for (const cle of clesVisite) {
      expect(DICT_PAGES.fr[cle], `${cle} sans français`).toBeTruthy();
      expect(DICT_PAGES.en[cle], `${cle} sans anglais`).toBeTruthy();
    }
    const machine = readFileSync(path.join(www, 'machine.html'), 'utf8');
    const servies = new Set([...clesVisite, ...[...machine.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]), 'switch', 'guideTerminer', 'guideEtape', 'succesBulle', 'mettrePause', 'tirer', 'manqueJeton', 'sonCoupe', 'sonAllume', 'jeton', 'jetons']);
    expect(Object.keys(DICT_PAGES.en).filter((k) => !servies.has(k))).toEqual([]);
  });
});
