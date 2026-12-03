// Les vraies collections : chaque suggestion du guide doit trouver de quoi répondre, quelles que
// soient les œuvres rangées dans src/data/.
import { describe, expect, it } from 'vitest';
import { chargerMusee } from '../../src/mcp/musee.js';
import { SUGGESTIONS } from '../../www/assistant.js';
import { appMcp, outil } from './outils.js';

const collections = chargerMusee();
const salleCitee = (question) => collections.salles.find((s) => question.includes(s.nom));

describe('le guide devant les vraies collections', () => {
  const app = () => appMcp({ musee: collections }).app;

  it.each([SUGGESTIONS[0], SUGGESTIONS[1], SUGGESTIONS[3]])('trouve la salle nommée et ses œuvres : %s', async (question) => {
    const r = await outil(app(), 'decrire_salle', { salle: salleCitee(question)?.id });
    expect(r.donnees.oeuvres.length).toBeGreaterThan(0);
  });

  it('a une source à citer dans la salle de la deuxième suggestion', async () => {
    const a = app();
    const oeuvres = collections.dansSalle(salleCitee(SUGGESTIONS[1]).id);
    const cartels = await Promise.all(oeuvres.map((o) => outil(a, 'raconter_oeuvre', { id: o.id })));
    // La source est celle de l’œuvre, ou celle de la réussite réelle dont le souvenir est né.
    const sources = cartels.map((c) => c.donnees.racine ?? c.donnees).filter((x) => x.source);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources[0].source).toMatch(/^https:/);
    expect(sources[0].sourceNom).toBeTruthy();
    expect(cartels.every((c) => /^NL-/.test(c.donnees.inventaire))).toBe(true);
  });

  it('compose la visite de la troisième suggestion sur son thème', async () => {
    expect(SUGGESTIONS[2]).toContain('entraide');
    expect((await outil(app(), 'lancer_visite', { theme: 'entraide' })).donnees.horsTheme).toBe(false);
  });

  it('envoie vers la page du labo depuis sa salle', async () => {
    const r = await outil(app(), 'decrire_salle', { salle: 'labo' });
    expect(r.donnees.lien).toBe('https://musee.test/labo/');
  });
});
