// Les 20 éditions de la Nuit de l'Info, relevées sur les pages officielles d'archives.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editions = JSON.parse(readFileSync(new URL('../../src/data/editions.json', import.meta.url), 'utf8'));
const closes = editions.filter((e) => e.close);
const annee = (a) => editions.find((e) => e.annee === a);

describe('les 20 éditions', () => {
  it('couvre 2007 à 2026 sans trou, chacune avec sa page source', () => {
    expect(editions.map((e) => e.annee)).toEqual(Array.from({ length: 20 }, (_, i) => 2007 + i));
    for (const e of editions) {
      expect(e.edition).toBe(e.annee - 2006);
      expect(e.source).toMatch(/^https:\/\/www\.nuitdelinfo\.com\//);
      expect(e.debut.startsWith(`${e.annee}-1`)).toBe(true);
    }
  });

  it('donne participants et équipes pour chaque édition close', () => {
    expect(closes).toHaveLength(19);
    for (const e of closes) {
      expect(Number.isInteger(e.participants) && e.participants > 0).toBe(true);
      expect(Number.isInteger(e.equipes) && e.equipes > 0).toBe(true);
    }
    expect([annee(2007).participants, annee(2020).participants, annee(2025).participants]).toEqual([202, 1308, 6177]);
  });

  it('laisse vide ce que la source ne donne pas, et l’édition en cours à part', () => {
    expect(annee(2009)).toMatchObject({ equipes: 79, sites: null, defis: null, detailSites: { sites: 15, participants: 584, equipes: 79 } });
    const encours = annee(2026);
    expect(encours).toMatchObject({ close: false, participants: null, equipes: null });
    expect(encours.releveEnCours.participants).toBeGreaterThan(0);
    expect(encours.releveEnCours.quand).toMatch(/^2026-12-03T/);
  });
});
