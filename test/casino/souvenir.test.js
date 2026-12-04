// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { creerInterface } from '../../www/musee/casino/interface.js';
import { creerJeuTable } from '../../www/musee/casino/jeuTable.js';
import { commentaireGuide, questionCasino, SOURCES, souvenirDeTable } from '../../www/musee/casino/souvenir.js';
import { caisseMemoire, MUSEE } from './aides.js';

describe('les souvenirs du casino', () => {
  it('la question au guide dit d’où vient le souvenir', () => {
    expect(questionCasino(MUSEE.oeuvres[0], [], 'table')).toMatch(/^Table de blackjack du casino : je viens de gagner « Œuvre A »/);
    expect(questionCasino(MUSEE.oeuvres[0], [])).toMatch(/^Machine à souvenirs/);
    expect(questionCasino(MUSEE.oeuvres[0], [], 'inconnu')).toMatch(/^Machine à souvenirs/);
  });
  it('commentaire du guide, ou repli écrit à l’avance', async () => {
    const caisse = { reveilles: ['b', 'zz'] };
    const demander = vi.fn(async () => ({ reponse: 'Beau. https://x.fr' }));
    expect(await commentaireGuide({ oeuvre: MUSEE.oeuvres[0], musee: MUSEE, caisse, demanderGuide: demander, jeu: 'table' })).toEqual({ texte: 'Beau.', source: SOURCES.guide });
    expect(demander.mock.calls[0][0]).toMatch(/« Œuvre B »/);
    const repli = await commentaireGuide({ oeuvre: MUSEE.oeuvres[0], musee: MUSEE, caisse, demanderGuide: async () => ({}) });
    expect(repli.source).toBe(SOURCES.repli);
  });
  it('une victoire tire dans tout le musée, un blackjack dans les légendaires, une défaite rien', () => {
    expect(souvenirDeTable(MUSEE.oeuvres, 'blackjack', 0).rarete).toBe('légendaire');
    expect(souvenirDeTable(MUSEE.oeuvres, 'gagne', 0).id).toBe('a');
    expect(souvenirDeTable(MUSEE.oeuvres, 'perd', 0)).toBeNull();
    expect(souvenirDeTable([], 'gagne', 0)).toBeNull();
  });
});

describe('une main gagnée à la table', () => {
  it('crédite la caisse, range un souvenir dans l’album et le fait commenter', async () => {
    const calque = document.createElement('div');
    const ui = creerInterface(calque);
    const caisse = caisseMemoire(5);
    const debloques = [];
    const vue = { phase: 'reglement', tour: -1, moi: 0, croupier: { cartes: [1, 2], total: 20 }, places: [{ cartes: [0, 12], total: 21, mise: 2, resultat: 'blackjack', retour: 5 }, null, null, null] };
    let evs = [{ type: 'credit', n: 5 }];
    const source = { solo: true, vue: () => vue, actions: () => ['nouvelleManche'], maj: () => false, evenements: () => { const e = evs; evs = []; return e; }, fermer() {}, envoyer() {} };
    const place = { cartes: { x: 0, z: 0 }, angle: 0, jetons: { x: 0, z: 0 }, tabouret: { x: 0, z: 1 } };
    const t = creerJeuTable({
      salle: { poserCartes() {}, poserJetons() {} },
      places: [place, place, place, place],
      croupier: { regarder() {}, distribuer() {} },
      poseCroupier: { cartes: { x: 0, z: -1 }, sabot: { x: 1, z: -1 } },
      caisse,
      voix: { dire() {} },
      ui,
      creerSolo: () => source,
      musee: MUSEE,
      hasard: () => 0,
      demanderGuide: async () => ({ reponse: 'Une légende.' }),
      debloquer: (id) => debloques.push(id),
    });
    t.asseoir(0);
    t.maj(0.1, 1);
    expect(caisse.jetons).toBe(10);
    expect(caisse.album).toEqual(['c']);
    expect(debloques).toEqual(['blackjack']);
    expect(calque.querySelector('.casino-rarete').textContent).toBe('Souvenir gagné · Légendaire');
    await vi.waitFor(() => expect(calque.querySelector('.casino-commentaire').textContent).toBe('Une légende.'));
  });
});
