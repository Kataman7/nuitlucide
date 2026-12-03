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
    const DICT = await dictionnaire();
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
