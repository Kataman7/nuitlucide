// L'exposition éphémère « Ton souvenir du futur » : composition à partir des listes du musée.
import { describe, expect, it } from 'vitest';
import { compterMots } from '../../src/data/musee.js';
import { lireSouvenirFutur } from '../../src/data/souvenir-futur.js';
import { accorder, cartelDeSecours, composer } from '../../src/mcp/exposition.js';

const donnees = lireSouvenirFutur();
const toutes = () => {
  const [domaines, porteurs, , annees] = donnees.etapes;
  return domaines.choix.flatMap((d) =>
    porteurs.choix.flatMap((p) => donnees.etapes[2].parDomaine[d.id].map((r) => ({ domaine: d.id, porteurs: p.id, reussite: r.id, annee: annees.choix[0].id }))),
  );
};

describe('la composition d’un souvenir', () => {
  it('traduit les identifiants en choix du musée', () => {
    const c = composer(donnees, { domaine: 'ocean', porteurs: 'cm2-brest', reussite: 'poissons', annee: '2035' });
    expect(c).toMatchObject({ domaine: { libelle: 'Les océans' }, porteurs: { libelle: 'Une classe de CM2 de Brest' }, reussite: { id: 'poissons' }, annee: 2035 });
  });

  it('refuse tout ce qui ne vient pas des listes', () => {
    const bon = { domaine: 'ocean', porteurs: 'cm2-brest', reussite: 'poissons', annee: '2035' };
    for (const faux of [
      undefined,
      {},
      { ...bon, domaine: 'lune' },
      { ...bon, porteurs: 'Moi et mon texte libre' },
      { ...bon, reussite: 'repousser' }, // une réussite des forêts, pas des océans
      { ...bon, annee: '1999' },
      { ...bon, annee: 2035 }, // les identifiants sont des textes
      { ...bon, domaine: '__proto__' },
    ]) expect(composer(donnees, faux)).toBeNull();
  });
});

describe('le cartel de secours', () => {
  it('accorde la réussite avec ses porteurs', () => {
    expect(accorder('Une classe de CM2 de Brest', 'ont fait repousser une forêt')).toBe('Une classe de CM2 de Brest a fait repousser une forêt');
    expect(accorder('Des paysans des Andes', 'ont planté un arbre par habitant')).toBe('Des paysans des Andes ont planté un arbre par habitant');
    expect(accorder('Une équipe', 'ont produit plus qu’ils ne consomment')).toBe('Une équipe a produit plus qu’elle ne consomme');
    expect(accorder('Un club de retraités bricoleurs', 'ont produit plus qu’ils ne consomment')).toBe('Un club de retraités bricoleurs a produit plus qu’il ne consomme');
  });

  it('tient en un cartel du musée pour toutes les combinaisons', () => {
    for (const choix of toutes()) {
      const { titre, texte } = cartelDeSecours(composer(donnees, choix));
      expect(titre.length).toBeLessThanOrEqual(40);
      expect(compterMots(texte)).toBeGreaterThanOrEqual(40);
      expect(compterMots(texte)).toBeLessThanOrEqual(70);
      expect(texte).not.toMatch(/undefined|\bUne? [a-zé]+[^.]* ont\b/);
    }
  });

  it('reste écrit même pour un domaine ajouté plus tard', () => {
    const c = cartelDeSecours({ domaine: { id: 'espace' }, porteurs: { libelle: 'Des voisins' }, reussite: { libelle: 'ont regardé les étoiles' }, annee: 2040 });
    expect(c.titre).toBe('Un souvenir du futur');
    expect(c.texte).toContain('En 2040, des voisins ont regardé les étoiles.');
  });
});
