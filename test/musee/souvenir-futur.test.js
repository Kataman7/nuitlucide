// L'exposition « Ton souvenir du futur » (src/data/souvenir-futur.json et .js) : quatre
// choix fermés qui tiennent sur un bouton, et des souvenirs d'amorce pour un mur jamais vide.
import { describe, expect, it } from 'vitest';
import { LIBELLE_MAX, lireSouvenirFutur, verifierSouvenirFutur } from '../../src/data/souvenir-futur.js';

const expo = lireSouvenirFutur();
const etape = (id) => expo.etapes.find((e) => e.id === id);

describe('l’exposition « Ton souvenir du futur »', () => {
  it('se tient : quatre étapes de 5 à 8 choix courts, sans texte libre', () => {
    expect(verifierSouvenirFutur(expo)).toEqual([]);
    expect(expo.etapes.map((e) => e.id)).toEqual(['domaine', 'porteurs', 'reussite', 'annee']);
    for (const e of expo.etapes) expect(e.question).toMatch(/\?$/);
  });

  it('propose des réussites propres à chaque domaine', () => {
    const domaines = etape('domaine').choix.map((c) => c.id);
    expect(Object.keys(etape('reussite').parDomaine).sort()).toEqual([...domaines].sort());
    for (const d of domaines) for (const c of etape('reussite').parDomaine[d]) expect(c.libelle).toMatch(/^ont /);
  });

  it('a six souvenirs d’amorce, un par domaine, tous dans le futur', () => {
    expect(expo.amorces).toHaveLength(6);
    expect(new Set(expo.amorces.map((a) => a.domaine)).size).toBe(6);
    for (const a of expo.amorces) expect(etape('porteurs').choix.find((c) => c.id === a.porteurs).libelle).toBe(a.qui);
  });

  it('signale chaque défaut', () => {
    const casse = structuredClone(expo);
    casse.titre = '';
    casse.etapes[0].choix = casse.etapes[0].choix.slice(0, 2);
    casse.etapes[1].choix[0] = { id: 'Mauvais Id', libelle: 'x'.repeat(LIBELLE_MAX + 1) };
    casse.etapes[1].choix[1] = { ...casse.etapes[1].choix[2] };
    casse.etapes[2].question = '';
    casse.etapes[3].choix[0] = { id: '2020', libelle: '2020' };
    casse.amorces[0] = { ...casse.amorces[0], titre: '', domaine: 'cave', porteurs: 'personne', annee: 2010, texte: 'trop court' };
    const p = verifierSouvenirFutur(casse).join('\n');
    for (const attendu of ['titre ou introduction', 'domaine : 2 choix', 'id « Mauvais Id »', 'trop long', 'même id', 'sans question', 'année 2020 hors', 'titre ou « qui »', 'domaine « cave »', 'porteurs « personne »', 'année 2010', '2 mots']) {
      expect(p).toContain(attendu);
    }
  });

  it('refuse des étapes manquantes ou dans le désordre', () => {
    expect(verifierSouvenirFutur({}).join()).toContain('étapes attendues');
    const sansReussites = structuredClone(expo);
    delete sansReussites.etapes[2].parDomaine;
    expect(verifierSouvenirFutur(sansReussites).join()).toContain('réussites « ocean » : 0 choix');
  });
});
