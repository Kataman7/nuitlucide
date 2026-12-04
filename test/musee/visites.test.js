// Les visites guidées thématiques (src/data/visites.json et .js) : 5 parcours de 6 à 8
// œuvres réelles du musée, une phrase du gardien avant chacune.
import { describe, expect, it } from 'vitest';
import { chargerMusee } from '../../src/data/musee.js';
import { lireVisites, TRANSITION_MAX, verifierVisites } from '../../src/data/visites.js';

const musee = chargerMusee();
const visites = lireVisites();

describe('les visites guidées', () => {
  it('se tiennent : 5 parcours, des œuvres qui existent, une transition avant chacune', () => {
    expect(verifierVisites(visites, musee.oeuvres)).toEqual([]);
    expect(visites.map((v) => v.titre)).toEqual(['Soigner le monde', 'Réparer la planète', 'Les héros discrets', 'Aller plus loin', 'Apprendre ensemble']);
  });

  it('font voir au moins 35 œuvres différentes du musée', () => {
    const vues = new Set(visites.flatMap((v) => v.etapes.map((e) => e.oeuvre)));
    expect(vues.size).toBeGreaterThanOrEqual(35);
  });

  it('signalent chaque défaut', () => {
    const casse = structuredClone(visites.slice(0, 2));
    casse[1].id = casse[0].id;
    casse[0].titre = '';
    casse[0].etapes = casse[0].etapes.slice(0, 3);
    casse[0].etapes.push({ oeuvre: 'inconnue', transition: 'x'.repeat(TRANSITION_MAX + 1) }, { ...casse[0].etapes[0] });
    const p = verifierVisites([...casse, { id: 'Mauvais Id' }], musee.oeuvres).join('\n');
    for (const attendu of ['id en double', 'titre ou chapeau', '5 œuvres', '« inconnue » inconnue', 'trop longue', 'vue deux fois', 'id invalide', '0 œuvres']) {
      expect(p).toContain(attendu);
    }
    expect(verifierVisites(undefined, [])).toEqual([]);
  });
});
