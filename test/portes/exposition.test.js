// L'exposition éphémère « Ton souvenir du futur » : composition à partir des listes du musée.
import { describe, expect, it, vi } from 'vitest';
import { compterMots } from '../../src/data/musee.js';
import { lireSouvenirFutur } from '../../src/data/souvenir-futur.js';
import { MODELE } from '../../src/mcp/assistant.js';
import { accorder, cartelAcceptable, cartelDeSecours, composer, consigne, creerRedacteur } from '../../src/mcp/exposition.js';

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

const CHOIX = { domaine: 'eau', porteurs: 'voisins', reussite: 'pluie', annee: '2040' };
const TEXTE = 'En 2040, les voisins d’un même immeuble ont posé des cuves sur chaque toit et partagé la pluie d’été entre les balcons. Le potager de la cour n’a plus jamais eu soif. Dans la vitrine, l’arrosoir cabossé du doyen garde une dernière goutte.';
const faux = (reponse) => ({ messages: { parse: vi.fn(async () => (reponse instanceof Error ? Promise.reject(reponse) : reponse)) } });

describe('le cartel écrit par le guide', () => {
  it('n’affiche qu’un texte en forme de cartel', () => {
    expect(cartelAcceptable({ titre: '  La pluie\npartagée ', texte: TEXTE })).toEqual({ titre: 'La pluie partagée', texte: TEXTE });
    const refuses = [
      null,
      { titre: 'Ok', texte: TEXTE },
      { titre: 'a'.repeat(61), texte: TEXTE },
      { titre: 'La pluie', texte: 'Trop court.' },
      { titre: 'La pluie', texte: `${TEXTE} ${TEXTE} ${TEXTE}` },
      { titre: 'La pluie', texte: `${TEXTE} https://exemple.fr` },
      { titre: '**La pluie**', texte: TEXTE },
    ];
    for (const brut of refuses) expect(cartelAcceptable(brut)).toBeNull();
  });

  it('demande un titre et un texte au modèle du guide, sur les seuls choix du musée', async () => {
    const client = faux({ stop_reason: 'end_turn', parsed_output: { titre: 'La pluie partagée', texte: TEXTE } });
    const rediger = creerRedacteur({ donnees, client });
    expect(await rediger(composer(donnees, CHOIX))).toEqual({ titre: 'La pluie partagée', texte: TEXTE, par: 'guide' });
    const demande = client.messages.parse.mock.calls[0][0];
    expect(demande.model).toBe(MODELE);
    expect(demande.output_config.format.type).toBe('json_schema');
    expect(demande.messages).toEqual([{ role: 'user', content: 'Domaine : L’eau douce. Réussite : Les voisins d’un même immeuble ont récolté la pluie sur chaque toit. Année : 2040.' }]);
    expect(demande.system).toContain(donnees.amorces[0].texte);
    expect(consigne({})).not.toContain('Voici le ton');
  });

  it('compose le cartel sans le guide s’il refuse, déraille, tombe ou n’a pas de clé', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const c = composer(donnees, CHOIX);
    const clients = [faux({ stop_reason: 'refusal', parsed_output: { titre: 'La pluie', texte: TEXTE } }), faux({ stop_reason: 'max_tokens', parsed_output: null }), faux(new Error('réseau')), null];
    for (const client of clients) {
      expect(await creerRedacteur({ donnees, client, logger })(c)).toEqual({ ...cartelDeSecours(c), par: 'secours' });
    }
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(await creerRedacteur({ donnees, client: faux(new Error('sans journal')) })(c)).toMatchObject({ par: 'secours' });
  });
});
