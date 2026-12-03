// Les vraies collections : chaque suggestion du guide doit trouver de quoi répondre.
import { describe, expect, it } from 'vitest';
import { chargerMusee } from '../../src/mcp/musee.js';
import { SUGGESTIONS } from '../../www/assistant.js';
import { appMcp, outil } from './outils.js';

describe('le guide devant les vraies collections', () => {
  const app = () => appMcp({ musee: chargerMusee() }).app;

  it('a de quoi répondre aux quatre suggestions', async () => {
    expect(SUGGESTIONS).toHaveLength(4);
    const a = app();
    const espace = await outil(a, 'decrire_salle', { salle: 'Espace' });
    expect(espace.donnees.oeuvres.length).toBeGreaterThan(0);
    const trou = await outil(a, 'chercher_oeuvre', { texte: 'trou noir' });
    const cartel = await outil(a, 'raconter_oeuvre', { id: trou.donnees.oeuvres[0].id });
    expect(cartel.donnees.source).toMatch(/^https:/);
    expect(cartel.donnees.sourceNom).toBeTruthy();
    expect(cartel.donnees.inventaire).toMatch(/^NL-/);
    expect((await outil(a, 'lancer_visite', { theme: 'entraide' })).donnees.horsTheme).toBe(false);
    // La quatrième nomme sa salle : il doit y avoir un souvenir du futur à y réveiller.
    expect(SUGGESTIONS[3]).toContain('Espace');
    expect((await outil(a, 'chercher_oeuvre', { salle: 'Espace', epoque: 'futur' })).donnees.total).toBeGreaterThan(0);
  });

  it('envoie vers la page du labo depuis sa salle', async () => {
    const r = await outil(app(), 'decrire_salle', { salle: 'labo' });
    expect(r.donnees.lien).toBe('https://musee.test/labo/');
  });
});
