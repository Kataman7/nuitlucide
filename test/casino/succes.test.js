// @vitest-environment happy-dom
// Les succès du carnet de visite débloqués par le casino : une main gagnée au blackjack (« Trois contre deux »),
// une légendaire aux machines à sous (« Jackpot »), et rien pour une égalité, une perte ou un état incomplet.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { creerModuleCasino } from '../../www/musee/casino/casino.js';
import { creerInterface } from '../../www/musee/casino/interface.js';
import { creerJeuMachines } from '../../www/musee/casino/jeuMachines.js';
import { creerJeuTable } from '../../www/musee/casino/jeuTable.js';
import { bandes } from '../../www/musee/casino/rouleaux.js';
import { caisseMemoire, fauxCtx, MUSEE } from './aides.js';

// Une table dont la source ne rend que ce qu'on lui donne : un crédit, et la vue du moment.
function tableAvec(vue, options = {}) {
  let evs = [{ type: 'credit', n: 4 }];
  const source = { solo: true, vue: () => vue, actions: () => [], maj: () => false, evenements: () => { const e = evs; evs = []; return e; }, fermer() {}, envoyer() {} };
  const place = { cartes: { x: 0, z: 0 }, angle: 0, jetons: { x: 0, z: 0 }, tabouret: { x: 0, z: 1 } };
  const t = creerJeuTable({
    salle: { poserCartes() {}, poserJetons() {} },
    places: [place, place, place, place],
    croupier: { regarder() {}, distribuer() {} },
    poseCroupier: { cartes: { x: 0, z: -1 }, sabot: { x: 1, z: -1 } },
    caisse: caisseMemoire(5),
    voix: { dire() {} },
    ui: creerInterface(document.createElement('div')),
    creerSolo: () => source,
    musee: MUSEE,
    ...options,
  });
  t.asseoir(0);
  t.maj(0.1, 1);
  return t;
}
const vueAvec = (resultat) => ({ phase: 'reglement', tour: -1, moi: 0, croupier: { cartes: [1, 2], total: 20 }, places: [{ cartes: [9, 12], total: 20, mise: 2, resultat, retour: 4 }, null, null, null] });

describe('le succès « Trois contre deux » à la table', () => {
  it('une main gagnée le débloque, un blackjack aussi', () => {
    for (const r of ['gagne', 'blackjack']) {
      const debloques = [];
      tableAvec(vueAvec(r), { debloquer: (id) => debloques.push(id) });
      expect(debloques).toEqual(['blackjack']);
    }
  });
  it('une égalité, une vue absente ou une place vide : rien', () => {
    const debloques = [];
    const debloquer = (id) => debloques.push(id);
    tableAvec(vueAvec('egalite'), { debloquer });
    tableAvec(null, { debloquer });
    tableAvec({ ...vueAvec('gagne'), places: [null, null, null, null] }, { debloquer });
    expect(debloques).toEqual([]);
  });
  it('sans carnet fourni, la table joue quand même', () => {
    const t = tableAvec(vueAvec('gagne'));
    expect(t.place).toBe(0);
  });
});

describe('le succès « Jackpot » aux machines à sous', () => {
  function machinesAvec(options = {}) {
    const caisse = caisseMemoire(5);
    const ui = creerInterface(document.createElement('div'));
    const salle = { poserRouleau() {}, poserLevier() {}, eclairer() {} };
    const j = creerJeuMachines({ salle, nombre: 1, bandes: bandes(MUSEE.salles), caisse, musee: MUSEE, hasard: () => 0.97, ui, demanderGuide: async () => ({}), ...options });
    j.asseoir(0);
    j.lancer();
    for (let k = 0; k < 40; k += 1) j.maj(0.1);
    return { j, caisse };
  }
  it('une légendaire le débloque', () => {
    const debloques = [];
    const { caisse } = machinesAvec({ debloquer: (id) => debloques.push(id) });
    expect(caisse.album).toEqual(['c']);
    expect(debloques).toEqual(['jackpot']);
  });
  it('sans carnet fourni, le jackpot se joue quand même', () => {
    const { j } = machinesAvec();
    expect(j.etat(0).jackpot).toBeGreaterThanOrEqual(0);
  });
});

describe('le succès annoncé au panneau', () => {
  it('sans nombre de jetons, l’annonce dit zéro', async () => {
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null, debloquer: () => false });
    const ctx = { ...fauxCtx(THREE, document), jetons: caisseMemoire(5) };
    const c = await module.monter(ctx);
    c.asseoirMachine(0);
    document.dispatchEvent(new CustomEvent('succes-debloque', { detail: { id: 'curiosite', titre: 'Curieux' } }));
    expect(ctx.ui.querySelector('.casino-message').textContent).toBe('Succès «\u00a0Curieux\u00a0»\u00a0: +0 jeton.');
    module.demonter();
  });
});
