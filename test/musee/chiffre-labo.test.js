// Le chiffre de la salle des 20 ans, tel que le labo de vérification le calcule.
import { describe, expect, it } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { resultat } from '../../src/labo/calcul.js';
import { renderChiffreLabo, renderSalle } from '../../src/musee/visite.js';

const editions = lireEditions();

describe('le chiffre vérifiable de la salle des 20 ans', () => {
  it('affiche le résultat du labo, son calcul et le lien pour le vérifier', () => {
    const html = renderChiffreLabo(editions);
    const attendu = resultat(editions).multiplication;
    expect(html).toContain(attendu.texte);
    expect(html).toContain('href="/labo/"');
    expect(html).toContain('Vérifier ce chiffre');
    expect(html).toContain('2007');
  });

  it('se rabat sur un simple lien quand les éditions closes manquent', () => {
    expect(renderChiffreLabo([])).toContain('href="/labo/"');
    expect(renderChiffreLabo([])).not.toContain('chiffre-labo-valeur');
  });

  it('est en tête de la salle des 20 ans, avant les cartes des éditions', () => {
    const html = renderSalle(chargerMusee().salle('nuit-info'), [], editions);
    expect(html.indexOf('chiffre-labo')).toBeLessThan(html.indexOf('visite-editions'));
  });
});
