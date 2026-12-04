import { describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { creerSons, DOSSIER_SONS, SONS } from '../../www/musee/casino/sons.js';
import { amplitudeA, chargerManifeste, creerVoix, enveloppeTexte, FREQUENCE, REPLIQUES } from '../../www/musee/casino/voix.js';
import { fauxAudio } from './aides.js';

describe('enveloppe de la voix', () => {
  it('bouche ouverte sur les voyelles, fermée sur les silences', () => {
    const env = enveloppeTexte('Carte ?');
    expect(env.length).toBeGreaterThan(5);
    expect(Math.max(...env)).toBeGreaterThan(0.5);
    expect(env.at(-1)).toBeLessThan(0.3);
    expect(enveloppeTexte('')).toHaveLength(1);
  });
  it('lit l’amplitude à un instant, zéro hors de la réplique', () => {
    expect(amplitudeA([0.2, 0.8], 1 / FREQUENCE)).toBe(0.8);
    expect(amplitudeA([0.2], 10)).toBe(0);
    expect(amplitudeA(null, 0)).toBe(0);
    expect(amplitudeA([1], -1)).toBe(0);
  });
  it('toutes les répliques promises au récit ont un texte', () => {
    for (const id of ['accueil', 'carte', 'blackjack', 'croupier-reste', 'jackpot', 'au-revoir']) expect(REPLIQUES[id]).toBeTruthy();
  });
});

describe('manifeste des voix', () => {
  it('rend les entrées, ou un objet vide si rien ne répond', async () => {
    const ok = await chargerManifeste('/m.json', async () => ({ ok: true, json: async () => ({ carte: { url: '/c.ogg' } }) }));
    expect(ok.carte.url).toBe('/c.ogg');
    expect(await chargerManifeste('/m.json', async () => ({ ok: false }))).toEqual({});
    expect(await chargerManifeste('/m.json', async () => { throw new Error('réseau'); })).toEqual({});
    expect(await chargerManifeste(null)).toEqual({});
  });
});

describe('la voix du croupier', () => {
  it('sous-titre, suit l’enveloppe, puis efface le sous-titre', () => {
    const titres = [];
    const v = creerVoix({ sousTitre: (t) => titres.push(t) });
    expect(v.dire('inconnue', 0)).toBeNull();
    const r = v.dire('carte', 0);
    expect(r.texte).toBe('Carte ?');
    expect(titres).toEqual(['Carte ?']);
    expect(v.parle).toBe(r);
    expect(v.amplitude(0.1)).toBeGreaterThanOrEqual(0);
    expect(v.amplitude(r.duree + 3)).toBe(0);
    expect(titres.at(-1)).toBeNull();
    expect(v.amplitude(20)).toBe(0);
  });
  it('dit un texte libre (le conseil), et se tait sur demande', () => {
    const titres = [];
    const v = creerVoix({ sousTitre: (t) => titres.push(t) });
    v.dire('conseil', 0, 'Avec 16, je tirerais.');
    expect(titres[0]).toBe('Avec 16, je tirerais.');
    v.taire();
    expect(v.parle).toBeNull();
  });
  it('joue le son enregistré si le manifeste en a un, avec l’enveloppe fournie', async () => {
    const contexte = fauxAudio();
    const depart = vi.fn();
    contexte.createBufferSource = () => ({ connect() {}, start: depart, stop() {} });
    const recuperer = vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(4) }));
    const v = creerVoix({ manifeste: { carte: { url: '/c.ogg', texte: 'Carte ?', duree: 1, enveloppe: [0.5, 0.5] } }, contexte, recuperer });
    expect(v.dire('carte', 0).env).toEqual([0.5, 0.5]);
    await vi.waitFor(() => expect(depart).toHaveBeenCalled());
    // deuxième fois : le tampon est en cache
    v.dire('carte', 1);
    await vi.waitFor(() => expect(depart).toHaveBeenCalledTimes(2));
    expect(recuperer).toHaveBeenCalledTimes(1);
    expect(v.basculer()).toBe(false);
    expect(v.actif).toBe(false);
    v.dire('carte', 2);
    expect(depart).toHaveBeenCalledTimes(2);
  });
  it('un son qui ne se décode pas ne casse rien', async () => {
    const contexte = { ...fauxAudio(), decodeAudioData: async () => { throw new Error('format'); } };
    const v = creerVoix({ manifeste: { carte: { url: '/c.ogg' } }, contexte, recuperer: async () => ({ arrayBuffer: async () => new ArrayBuffer(1) }) });
    expect(v.dire('carte', 0).texte).toBe('Carte ?');
  });
});

describe('les sons du casino', () => {
  it('passent par le lecteur partagé du musée, se coupent, et se taisent sans lecteur', () => {
    const joues = [];
    const lecteur = { actif: true, jouer: (url, o) => (joues.push([url, o.volume]), {}) };
    const s = creerSons(lecteur);
    expect(s.actif).toBe(true);
    for (const f of ['levier', 'rouleaux', 'jackpot', 'carte', 'jeton']) expect(s[f]()).toBe(true);
    expect(s.arret(2)).toBe(true);
    expect(s.arret(9)).toBe(true);
    expect(joues.map(([u]) => u)).toEqual(['levier', 'rouleaux', 'jackpot', 'carte', 'jeton', 'arret-3', 'arret-3'].map((n) => `${DOSSIER_SONS}${n}.wav`));
    expect(SONS).toHaveLength(8);
    expect(s.basculer()).toBe(false);
    expect(s.carte()).toBe(false);
    expect(s.basculer()).toBe(true);
    lecteur.actif = false;
    expect(s.levier()).toBe(false);
    expect(s.actif).toBe(false);
    const muet = creerSons(null);
    expect(muet.levier()).toBe(false);
    expect(muet.basculer()).toBe(false);
  });
  it('chaque son a son fichier', () => {
    for (const n of SONS) expect(existsSync(`www/musee/casino/sons/${n}.wav`)).toBe(true);
  });
});
