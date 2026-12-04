// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { creerModuleCasino } from '../../www/musee/casino/casino.js';
import { boutonDonneur, lignePoker } from '../../www/musee/casino/jeuPoker.js';
import { creerPokerSolo, phraseGeste } from '../../www/musee/casino/pokerSolo.js';
import { caisseMemoire, fauxCtx, MUSEE } from './aides.js';

const boutons = (ctx) => [...ctx.ui.querySelectorAll('.casino-action')].map((b) => b.dataset.action);
const tourner = (c, secondes, pas = 0.25) => {
  for (let t = 0; t < secondes; t += pas) c.maj(pas);
};

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('la partie contre les automates', () => {
  it('quatre joueurs, les blindes, les automates jouent seuls jusqu’à la parole du visiteur', () => {
    const p = creerPokerSolo({ tapis: 10, pause: 0.1, essais: 20 });
    expect(p.actions()).toEqual(['donner']);
    expect(p.vue().joueurs.map((j) => j.pseudo)).toEqual(['Vous', 'Le Turc mécanique', 'Ada, la calculatrice', 'La Musicienne']);
    expect(p.envoyer({ type: 'donner' })).toBe(true);
    for (let k = 0; k < 40 && p.vue().tour !== 0 && p.vue().phase !== 'abattage'; k += 1) p.maj(0.1);
    const evs = p.evenements();
    expect(evs.some((e) => e.type === 'dit' || e.type === 'annonce')).toBe(true);
    expect(p.evenements()).toEqual([]);
    if (p.vue().tour === 0) {
      expect(p.actions()).toContain('coucher');
      expect(p.conseil()).toMatch(/^Contre \d adversaires?/);
      expect(p.maj(0.1)).toBe(false);
      p.envoyer({ type: 'coucher' });
    }
    // la main se termine, puis la suivante peut partir
    for (let k = 0; k < 200 && p.vue().phase !== 'abattage'; k += 1) p.maj(0.1);
    expect(p.vue().phase).toBe('abattage');
    expect(p.evenements().some((e) => e.type === 'bilan')).toBe(true);
    expect(p.recaver(5)).toBe(true);
    expect(p.tapis).toBeGreaterThanOrEqual(5);
    expect(p.envoyer({ type: 'donner' })).toBe(true);
    expect(p.recaver(5)).toBe(false);
    expect(p.envoyer({ type: 'tricher' })).toBe(false);
    expect(p.evenements().at(-1)).toEqual({ type: 'refus', raison: 'action inconnue' });
  });
  it('sans jeton sur la table, pas de nouvelle main ; un automate ruiné rachète', () => {
    const p = creerPokerSolo({ tapis: 2, pause: 0.05, essais: 10 });
    p.envoyer({ type: 'donner' });
    for (let k = 0; k < 300; k += 1) {
      if (p.vue().phase === 'abattage') {
        if (p.tapis < 1) break;
        p.envoyer({ type: 'donner' });
      }
      if (p.vue().tour === 0) p.envoyer({ type: p.actions().includes('tapis') ? 'tapis' : 'suivre' });
      p.maj(0.05);
    }
    if (p.tapis < 1) {
      expect(p.envoyer({ type: 'donner' })).toBe(false);
      expect(p.evenements().at(-1).raison).toMatch(/plus de jetons/);
    }
    expect(p.recaver(0)).toBe(false);
  });
  it('le bouton du donneur se pose à côté des jetons de la place, vers le centre', () => {
    const b = boutonDonneur({ jetons: { x: 0, z: 1 } }, { x: 0, z: 0 });
    expect(b.z).toBeCloseTo(0.88);
    expect(Math.abs(b.x)).toBeCloseTo(0.14);
    // place au centre de la table (cas dégénéré) : le bouton reste sur les jetons
    expect(boutonDonneur({ jetons: { x: 1, z: 1 } }, { x: 1, z: 1 })).toEqual({ x: 1, z: 1 });
  });
  it('phrases des gestes, ligne d’état', () => {
    expect(phraseGeste('Ada', 'relance', 8)).toBe('Ada relance à 8.');
    expect(phraseGeste('Ada', 'parole', 0)).toBeNull();
    const vue = { pot: 6, tour: 1, joueurs: [{ pseudo: 'Vous', tapis: 18 }, { pseudo: 'Ada, la calculatrice', tapis: 20, etat: 'couche' }, null] };
    expect(lignePoker(vue)).toBe('Pot : 6 · Votre tapis : 18. Ada 20 (couché). Ada réfléchit…');
    expect(lignePoker({ ...vue, tour: 0 })).toMatch(/À vous\.$/);
    expect(lignePoker({ ...vue, tour: -1 })).toMatch(/\(couché\)\.$/);
  });
});

describe('la table de poker dans la salle', () => {
  async function monter(caisse = caisseMemoire(30)) {
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = { ...fauxCtx(THREE, document), jetons: caisse };
    return { module, ctx, c: await module.monter(ctx), caisse };
  }
  it('s’asseoir apporte une cave de 20 jetons, se lever la rend', async () => {
    const { ctx, c, caisse } = await monter();
    ctx.interactionsFaites.at(-1).action();
    expect(c.assis.type).toBe('poker');
    expect(caisse.jetons).toBe(10);
    tourner(c, 8);
    const v = c.poker.vue;
    expect(v.joueurs[0].cartes.every(Number.isInteger)).toBe(true);
    if (v.tour === 0) {
      expect(boutons(ctx)).toContain('conseil');
      c.poker.choisir('conseil');
      expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/ta main gagne/);
      c.poker.choisir(boutons(ctx).includes('relancer') ? 'relancer' : 'tapis');
      tourner(c, 1);
    }
    const tapis = c.poker.partie.tapis;
    c.lever();
    expect(caisse.jetons).toBe(10 + tapis);
    expect(c.assis).toBeNull();
  });
  it('jouer jusqu’à l’abattage, puis la main suivante', async () => {
    const { ctx, c } = await monter();
    c.asseoirPoker();
    for (let k = 0; k < 400 && c.poker.vue?.phase !== 'abattage'; k += 1) {
      if (c.poker.vue?.tour === 0) c.poker.choisir(boutons(ctx).includes('parole') ? 'parole' : 'coucher');
      c.maj(0.25);
    }
    expect(c.poker.vue.phase).toBe('abattage');
    expect(ctx.ui.querySelector('.casino-resultat').hidden).toBe(false);
    const premier = boutons(ctx)[0];
    expect(['donner', 'recaver']).toContain(premier);
    c.poker.choisir(premier);
    c.maj(0.1);
    expect(c.poker.vue.main).toBe(2);
  });
  it('sans assez de jetons, pas de place à la table', async () => {
    const { ctx, c } = await monter(caisseMemoire(1));
    c.asseoirPoker();
    expect(ctx.ui.querySelector('.casino-message').textContent).toMatch(/au moins 2 jetons/);
    c.poker.choisir('recaver');
    c.lever();
  });
});
