// @vitest-environment happy-dom
// Le casino branché comme le fait le moteur (www/musee/moteur/modules.js) : collisions, compilation,
// textures envoyées par la file, lecteur de sons partagé, Échap qui relève, manette du téléphone.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { creerModuleCasino } from '../../www/musee/casino/casino.js';
import { assiseMachine, boiteMonde, boitesSalle, disposition, placesPoker, placesTable, repereDeZone } from '../../www/musee/casino/disposition.js';
import { creerVoix } from '../../www/musee/casino/voix.js';
import { caisseMemoire, fauxCtx, MUSEE } from './aides.js';

// la salle donnée par le moteur : au fond de la salle machine, porte à l'est
const ZONE = { id: 'casino', x0: -37, x1: -17, z0: -58.5, z1: -44.5, hauteur: 6, porte: { x: -17, z: -51.5, axe: 'z', largeur: 2.6 } };
const RAYON = 0.32;

function distanceBoite(p, b) {
  const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
  const dz = Math.max(b.minZ - p.z, 0, p.z - b.maxZ);
  return Math.hypot(dx, dz);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('les collisions de la salle', () => {
  const d = disposition({ largeur: 14, profondeur: 20 });
  const boites = boitesSalle(d);
  it('une boîte par machine, par table, pour le croupier et chaque automate', () => {
    expect(boites).toHaveLength(4 + 2 + 1 + 3);
  });
  it('aucune place assise n’est repoussée par une boîte', () => {
    const yeux = [...d.machines.map((m) => assiseMachine(m).yeux), ...placesTable(d.tables[0]).map((p) => p.yeux), placesPoker(d.poker)[0].yeux];
    for (const p of yeux) for (const b of boites) expect(distanceBoite(p, b)).toBeGreaterThanOrEqual(RAYON);
  });
  it('tournées dans le repère du musée, les boîtes restent des boîtes alignées', () => {
    const r = repereDeZone(ZONE);
    const b = boiteMonde({ minX: -1, maxX: 1, minZ: -0.5, maxZ: 0.5 }, r);
    expect(b.maxX - b.minX).toBeCloseTo(1);
    expect(b.maxZ - b.minZ).toBeCloseTo(2);
    expect((b.minX + b.maxX) / 2).toBeCloseTo(-27);
  });
});

describe('le module dans le moteur', () => {
  async function monter(options = {}) {
    const boites = [];
    const envoyees = [];
    const joues = [];
    const base = fauxCtx(THREE, document);
    const ctx = {
      ...base,
      plan: { places: [ZONE], zone: ZONE },
      collisions: { ajouter: (b) => (boites.push(b), b), retirer: (b) => boites.splice(boites.indexOf(b), 1).length > 0 },
      envoyer: (t) => envoyees.push(t),
      compiler: vi.fn(async () => {}),
      sons: { actif: true, jouer: (url) => (joues.push(url), { pause() {} }) },
      ...options.ctx,
    };
    const module = creerModuleCasino({ chargerMusee: async () => MUSEE, reseau: false, style: null, manifesteVoix: options.manifeste ?? null });
    const c = await module.monter(ctx);
    return { module, ctx, c, boites, envoyees, joues };
  }

  it('dans l’aile de la salle machine : tournée vers la porte, collisions posées puis retirées', async () => {
    const { module, ctx, c, boites, envoyees } = await monter();
    expect(c.repere).toMatchObject({ cx: -27, cz: -51.5, largeur: 14, profondeur: 20 });
    expect(c.groupe.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(boites).toHaveLength(10);
    // toutes les boîtes sont dans la salle
    for (const b of boites) {
      expect(b.minX).toBeGreaterThanOrEqual(ZONE.x0);
      expect(b.maxX).toBeLessThanOrEqual(ZONE.x1);
      expect(b.minZ).toBeGreaterThanOrEqual(ZONE.z0);
      expect(b.maxZ).toBeLessThanOrEqual(ZONE.z1);
    }
    expect(envoyees).toHaveLength(3);
    expect(ctx.compiler).toHaveBeenCalledWith(c.groupe);
    // la salle n'entre dans la scène qu'une fois compilée
    expect(c.groupe.parent).toBe(ctx.scene);
    // les invitations sont aussi dans la salle
    for (const i of ctx.interactionsFaites) {
      expect(i.position.x).toBeGreaterThan(ZONE.x0);
      expect(i.position.x).toBeLessThan(ZONE.x1);
    }
    module.demonter();
    expect(boites).toHaveLength(0);
  });
  it('les sons du casino passent par le lecteur du musée, sans contexte audio à créer', async () => {
    const { c, joues } = await monter();
    c.asseoirMachine(0);
    c.agir('interagir');
    expect(joues).toContain('/musee/casino/sons/levier.wav');
  });
  it('les voix enregistrées passent par le lecteur du musée', async () => {
    const manifeste = 'data:application/json,' + encodeURIComponent(JSON.stringify({ accueil: { url: '/audio/croupier/accueil.ogg', texte: 'Bienvenue.' } }));
    const { c, joues } = await monter({ manifeste });
    c.asseoirTable(0);
    expect(joues).toContain('/audio/croupier/accueil.ogg');
  });
  it('la manette du téléphone : stick pour choisir, A pour valider, Menu pour se lever', async () => {
    const { ctx, c } = await monter();
    c.asseoirTable(0);
    const envoyer = (detail) => window.dispatchEvent(new CustomEvent('manette', { detail }));
    envoyer({ type: 'joystick', x: 0.9, y: 0 });
    envoyer({ type: 'joystick', x: 0.95, y: 0 });
    expect(ctx.ui.querySelector('.casino-action.choisi').dataset.action).toBe('miser-2');
    envoyer({ type: 'joystick', x: 0, y: 0 });
    envoyer({ type: 'joystick', x: 0, y: -0.9 });
    expect(ctx.ui.querySelector('.casino-action.choisi').dataset.action).toBe('miser-1');
    envoyer({ type: 'bouton', id: 'a', appui: true });
    c.maj(0.1);
    expect(c.table.vue.places[0].mise).toBe(1);
    envoyer({ type: 'bouton', id: 'menu', appui: true });
    expect(ctx.assises).toContain('libere');
    envoyer({ type: 'bouton', id: 'a', appui: true });
    envoyer(null);
  });
});

describe('les portails du moteur', () => {
  it('la salle va dans le groupe de la zone casino s’il existe, et en sort au démontage', async () => {
    const zone = new THREE.Group();
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = { ...fauxCtx(THREE, document), zones: { racine: (id) => (id === 'casino' ? zone : null) } };
    const c = await module.monter(ctx);
    expect(c.groupe.parent).toBe(zone);
    expect(ctx.scene.children).toHaveLength(0);
    module.demonter();
    expect(zone.children).toHaveLength(0);
    // zone pas encore construite : la scène
    const autre = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx2 = { ...fauxCtx(THREE, document), zones: { racine: () => null } };
    const d = await autre.monter(ctx2);
    expect(d.groupe.parent).toBe(ctx2.scene);
    autre.demonter();
  });
});

describe('le geste qui fait asseoir', () => {
  it('la touche E qui assoit ne tire pas aussi le levier ; la suivante, si', async () => {
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = fauxCtx(THREE, document);
    const c = await module.monter(ctx);
    const touche = new KeyboardEvent('keydown', { key: 'e' });
    // comme le moteur : son écouteur fait asseoir, puis l'événement arrive au casino
    c.asseoirMachine(0);
    window.dispatchEvent(touche);
    expect(c.machines.etat(0).phase).toBe('repos');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', repeat: true }));
    expect(c.machines.etat(0).phase).toBe('repos');
    await new Promise((r) => setTimeout(r, 5));
    // le bouton du menu a le focus : E tire quand même le levier
    const bouton = ctx.ui.querySelector('.casino-action[data-action="tirer"]');
    expect(document.activeElement).toBe(bouton);
    bouton.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(c.machines.etat(0).phase).toBe('levier');
    // Entrée sur le bouton : laissée au bouton (son clic natif), pas de double tirage
    bouton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    module.demonter();
  });
});

describe('se lever sans clavier', () => {
  it('le bouton « Se lever » du panneau relève le visiteur', async () => {
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = fauxCtx(THREE, document);
    const c = await module.monter(ctx);
    c.asseoirTable(2);
    ctx.ui.querySelector('.casino-lever').click();
    expect(c.assis).toBeNull();
    expect(ctx.assises).toContain('libere');
    expect(ctx.ui.querySelector('.casino-panneau').hidden).toBe(true);
    module.demonter();
  });
});

describe('la manette contextuelle du téléphone', () => {
  async function monterAvecManette() {
    const envois = [];
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const ctx = { ...fauxCtx(THREE, document), jetons: caisseMemoire(40), manette: { contexte: (c) => envois.push(c) } };
    const c = await module.monter(ctx);
    return { c, ctx, envois, module };
  }
  const ids = (c) => c.actions.map((a) => a.id);
  it('à la machine : Miser −, Miser +, Lancer, Se lever ; la mise change le libellé', async () => {
    const { c, envois } = await monterAvecManette();
    c.asseoirMachine(0);
    expect(envois.at(-1)).toMatchObject({ mode: 'casino-machine', titre: 'Machine à souvenirs · 1 jeton' });
    expect(ids(envois.at(-1))).toEqual(['miser-moins', 'miser-plus', 'jouer', 'lever']);
    envois.at(-1).surAction('miser-plus', true);
    envois.at(-1).surAction('miser-plus', false);
    expect(c.machines.mise).toBe(2);
    expect(envois.at(-1).actions[2].libelle).toBe('Lancer, 2 jetons');
    const n = envois.length;
    c.machines.menu();
    expect(envois).toHaveLength(n);
    envois.at(-1).surAction('miser-moins');
    expect(c.machines.mise).toBe(1);
    envois.at(-1).surAction('jouer');
    expect(c.machines.etat(0).phase).toBe('levier');
    expect(ids(envois.at(-1))).toEqual(['lever']);
    envois.at(-1).surAction('lever');
    expect(c.assis).toBeNull();
    envois.at(-1).surAction('jouer');
  });
  it('au blackjack : régler la mise, jouer, puis Tirer, Rester, Doubler', async () => {
    const { c, envois } = await monterAvecManette();
    c.asseoirTable(1);
    expect(envois.at(-1).mode).toBe('casino-blackjack');
    expect(ids(envois.at(-1))).toEqual(['miser-moins', 'miser-plus', 'jouer', 'lever']);
    envois.at(-1).surAction('miser-plus');
    expect(envois.at(-1).titre).toBe('Blackjack · mise 2 jetons');
    envois.at(-1).surAction('jouer');
    c.maj(0.1);
    expect(c.table.vue.places[1].mise).toBe(2);
    if (c.table.vue.phase === 'jeu') {
      expect(ids(envois.at(-1))).toEqual(['tirer', 'rester', 'doubler', 'lever']);
      envois.at(-1).surAction('rester');
    }
    for (let k = 0; k < 60 && c.table.vue.phase !== 'reglement'; k += 1) c.maj(0.1);
    expect(ids(envois.at(-1))).toEqual(['jouer', 'miser-moins', 'miser-plus', 'lever']);
    expect(envois.at(-1).actions[0].libelle).toBe('Rejouer, 2 jetons');
    envois.at(-1).surAction('miser-moins');
    expect(c.table.miseChoisie).toBe(1);
  });
  it('au poker : Suivre (ou Parole), Relancer, Se coucher, Se lever', async () => {
    const { c, envois } = await monterAvecManette();
    c.asseoirPoker();
    for (let k = 0; k < 80 && c.poker.vue?.tour !== 0 && c.poker.vue?.phase !== 'abattage'; k += 1) c.maj(0.25);
    const dernier = envois.at(-1);
    expect(dernier.mode).toBe('casino-poker');
    if (c.poker.vue.tour === 0) {
      expect(ids(dernier)).toContain('suivre');
      expect(ids(dernier)).toContain('coucher');
      dernier.surAction('suivre');
      c.maj(0.1);
    }
    for (let k = 0; k < 400 && c.poker.vue?.phase !== 'abattage'; k += 1) {
      if (c.poker.vue?.tour === 0) envois.at(-1).surAction('coucher');
      c.maj(0.25);
    }
    expect(ids(envois.at(-1))).toEqual(['jouer', 'lever']);
    envois.at(-1).surAction('jouer');
    c.maj(0.1);
    expect(c.poker.vue.main).toBe(2);
    envois.at(-1).surAction('relancer');
  });
  it('sans manette au moteur, rien n’est envoyé ; debout, le mode est libre', async () => {
    const { actionsManette } = await import('../../www/musee/casino/casino.js');
    expect(actionsManette({ type: 'libre' })).toEqual({ mode: 'libre' });
    expect(ids(actionsManette({ type: 'table', mise: 1, gestes: [] }))).toEqual(['lever']);
    expect(ids(actionsManette({ type: 'poker', gestes: [], tapis: 0 }))).toEqual(['lever']);
    expect(actionsManette({ type: 'poker', gestes: ['donner'], tapis: 0 }).actions[0].libelle).toBe('Reprendre des jetons');
    const module = creerModuleCasino({ manifesteVoix: null, chargerMusee: async () => MUSEE, reseau: false, style: null });
    const c = await module.monter(fauxCtx(THREE, document));
    c.asseoirMachine(0);
    expect(c.assis.type).toBe('machine');
  });
});

describe('les voix par le lecteur', () => {
  it('la file de voix du musée : la mâchoire attend le début de la lecture, le sous-titre est celui du musée', async () => {
    let commencer;
    const appels = [];
    const titres = [];
    const lecteur = {
      actif: true,
      dire: (o) => {
        appels.push(o);
        const p = new Promise((ok) => { commencer = ok; });
        p.pause = () => appels.push('pause');
        return p;
      },
    };
    const v = creerVoix({ manifeste: { gagne: { url: '/g.mp3', texte: 'Vous gagnez.', duree: 1, enveloppe: [1, 1, 1, 1] } }, lecteur, essentielles: new Set(['gagne']), sousTitre: (t) => titres.push(t) });
    v.dire('gagne', 0);
    expect(appels[0]).toEqual({ url: '/g.mp3', texte: 'Vous gagnez.', duree: 1, priorite: 'croupier' });
    // la réplique attend dans la file : bouche fermée, et pas de sous-titre du casino (le musée l'affichera)
    expect(v.amplitude(0.05)).toBe(0);
    expect(v.amplitude(3)).toBe(0);
    expect(titres).toEqual([]);
    commencer({ lecture: true });
    for (let k = 0; k < 4; k += 1) await Promise.resolve();
    // la lecture commence à t = 5 : l'enveloppe part de là
    expect(v.amplitude(5)).toBe(1);
    expect(titres).toEqual([]);
    // une réplique suivante coupe la précédente dans la file ; se taire aussi
    v.dire('gagne', 6);
    expect(appels).toContain('pause');
    v.taire();
    v.basculer();
  });
  it('la file refuse la voix (réglage « Voix », file pleine) : sous-titre du casino, mâchoire tout de suite', async () => {
    const titres = [];
    const refus = creerVoix({ manifeste: { gagne: { url: '/g.mp3', texte: 'Vous gagnez.', enveloppe: [1, 1] } }, lecteur: { dire: () => Promise.resolve(null) }, sousTitre: (t) => titres.push(t) });
    refus.dire('gagne', 0);
    for (let k = 0; k < 4; k += 1) await Promise.resolve();
    expect(titres).toEqual(['Vous gagnez.']);
    expect(refus.amplitude(1)).toBe(1);
    // une file qui lève une erreur : pareil
    const casse = creerVoix({ manifeste: { gagne: { url: '/g.mp3', texte: 'G.', enveloppe: [1] } }, lecteur: { dire: () => { throw new Error('non'); } }, sousTitre: (t) => titres.push(t) });
    casse.dire('gagne', 0);
    for (let k = 0; k < 4; k += 1) await Promise.resolve();
    expect(titres.at(-1)).toBe('G.');
    // le son du musée coupé : sous-titre du casino, rien dans la file
    const muet = creerVoix({ manifeste: { gagne: { url: '/g.mp3', texte: 'Muet.' } }, lecteur: { actif: false, dire: () => { throw new Error('jamais'); } }, sousTitre: (t) => titres.push(t) });
    muet.dire('gagne', 0);
    expect(titres.at(-1)).toBe('Muet.');
  });
  it('la file de voix du musée : seulement les répliques utiles, et le conseil en sous-titre', async () => {
    const dits = [];
    const lecteur = { actif: true, dire: (o) => { dits.push([o.url, o.priorite]); return Promise.resolve({}); } };
    const titres = [];
    const v = creerVoix({ manifeste: { gagne: { url: '/g.mp3', texte: 'Vous gagnez.' }, carte: { url: '/c.mp3' } }, lecteur, essentielles: new Set(['gagne']), sousTitre: (t) => titres.push(t) });
    expect(v.dire('carte', 0)).toBeNull();
    v.dire('gagne', 0);
    expect(dits).toEqual([['/g.mp3', 'croupier']]);
    v.dire('conseil', 1, 'Je tirerais.');
    expect(titres.at(-1)).toBe('Je tirerais.');
  });
  it('le lecteur coupé ne joue rien ; couper la voix arrête le lecteur', () => {
    const pause = vi.fn();
    const joues = [];
    const lecteur = { actif: true, jouer: (u) => (joues.push(u), { pause }) };
    const v = creerVoix({ manifeste: { carte: { url: '/c.ogg' } }, lecteur });
    v.dire('carte', 0);
    v.dire('carte', 1);
    expect(joues).toEqual(['/c.ogg', '/c.ogg']);
    expect(pause).toHaveBeenCalledTimes(1);
    v.basculer();
    expect(pause).toHaveBeenCalledTimes(2);
    v.basculer();
    lecteur.actif = false;
    v.dire('carte', 2);
    expect(joues).toHaveLength(2);
    v.taire();
  });
});
