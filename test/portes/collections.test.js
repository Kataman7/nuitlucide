// Les vraies collections : chaque suggestion du guide doit trouver de quoi répondre, quelles que
// soient les œuvres rangées dans src/data/.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chargerMusee } from '../../src/mcp/musee.js';
import { SUGGESTIONS } from '../../www/assistant.js';
import { appMcp, outil } from './outils.js';

const collections = chargerMusee();
const fiches = JSON.parse(readFileSync(new URL('../../src/data/oeuvres.json', import.meta.url), 'utf8'));
const salleCitee = (question) => collections.salles.find((s) => question.includes(s.nom));

describe('le guide devant les vraies collections', () => {
  const app = () => appMcp({ musee: collections }).app;

  it.each([SUGGESTIONS[0], SUGGESTIONS[1], SUGGESTIONS[3]])('trouve la salle nommée et ses œuvres : %s', async (question) => {
    const r = await outil(app(), 'decrire_salle', { salle: salleCitee(question)?.id });
    expect(r.donnees.oeuvres.length).toBeGreaterThan(0);
  });

  it('a une source à citer dans la salle de la deuxième suggestion', () => {
    const salle = salleCitee(SUGGESTIONS[1]).id;
    const accrochees = fiches.filter((o) => o.salle === salle);
    // La source est celle de l’œuvre, ou celle de la réussite réelle dont le souvenir est né.
    const sources = accrochees.map((o) => o.racine ?? o).filter((x) => x.source);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources[0].source).toMatch(/^https:/);
    expect(sources[0].sourceNom).toBeTruthy();
    expect(accrochees.every((o) => /^NL-/.test(o.inventaire))).toBe(true);
  });

  it('donne des adresses de photos qui existent sur le site, œuvres et racines', async () => {
    const a = app();
    const illustrees = fiches.filter((o) => o.visuel || o.racine?.visuel);
    const cartels = await Promise.all(illustrees.map((o) => outil(a, 'raconter_oeuvre', { id: o.id })));
    const adresses = cartels.flatMap((c) => [c.donnees.visuel, c.donnees.racine?.visuel]).filter((v) => v?.startsWith('https://musee.test/'));
    expect(adresses.length).toBeGreaterThan(0);
    const absentes = adresses.filter((v) => !existsSync(new URL(`../../www${new URL(v).pathname}`, import.meta.url)));
    expect(absentes).toEqual([]);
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
