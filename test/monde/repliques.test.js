// @vitest-environment happy-dom
// Tests de www/musee/monde/repliques.js : phrases du conservateur, sous-titres, voix seulement si le son est actif.
import { describe, expect, it, vi } from 'vitest';
import { chargerRepliques, creerSousTitre, creerSuite, creerVoix, dureeSousTitre, indexerRepliques, REPLIQUES_REPLI } from '../../www/musee/monde/repliques.js';

const voix = {
  sons: [
    { id: 'conservateur-accueil', personnage: 'conservateur', declencheur: { type: 'evenement', cle: 'entree-avec-son' }, texte: 'Approche.', url: 'a.mp3' },
    { id: 'monde-baie-revelation', declencheur: { type: 'assise', cle: 'baie' }, texte: 'Oui, c’est elle.', url: 'r.mp3', duree: 6.5, volume: 0.8 },
    { id: 'monde-baie-nouvelle', declencheur: { type: 'assise', cle: 'baie' }, texte: 'Une nouvelle phrase.', url: 'n.mp3' },
    { id: 'sans-texte', declencheur: { type: 'assise', cle: 'baie' } },
  ],
};

describe('indexerRepliques', () => {
  it('range les phrases par clé, avec le repli tant que /api/voix ne les a pas', () => {
    const i = indexerRepliques(null);
    expect(i.baie.length).toBe(REPLIQUES_REPLI.filter((r) => r.cle === 'baie').length);
    expect(i.galerie.length).toBe(3);
    expect(i.aurore[0].id).toBe('monde-aurore');
  });
  it('préfère la version de /api/voix (texte, fichier, durée) et ignore le reste', () => {
    const i = indexerRepliques(voix);
    const r = i.baie.find((x) => x.id === 'monde-baie-revelation');
    expect(r).toMatchObject({ texte: 'Oui, c’est elle.', url: 'r.mp3', duree: 6.5, volume: 0.8 });
    expect(i.baie.some((x) => x.id === 'monde-baie-nouvelle')).toBe(true);
    expect(i['entree-avec-son']).toBeUndefined();
    expect(i.baie.some((x) => x.id === 'sans-texte')).toBe(false);
  });
});

describe('dureeSousTitre et creerSuite', () => {
  it('garde le sous-titre le temps de la voix, ou de la lecture, au moins 4 s', () => {
    expect(dureeSousTitre({ texte: 'court', duree: 6 })).toBeCloseTo(7.2);
    expect(dureeSousTitre({ texte: 'court' })).toBeCloseTo(5.2);
    expect(dureeSousTitre({ texte: 'x'.repeat(200) })).toBeCloseTo(14.2);
    expect(dureeSousTitre(null)).toBeCloseTo(5.2);
  });
  it('donne les phrases tour à tour, sans hasard, la révélation d’abord', () => {
    const s = creerSuite(indexerRepliques(null));
    const premieres = [s.suivante('baie'), s.suivante('baie')].map((r) => r.id);
    expect(premieres).toEqual(['monde-baie-revelation', 'monde-baie-feux']);
    for (let i = 0; i < 5; i++) s.suivante('baie');
    expect(s.suivante('baie').id).toBe('monde-baie-revelation');
    expect(s.suivante('inconnue')).toBeNull();
  });
});

describe('chargerRepliques', () => {
  it('lit /api/voix, et garde le repli si la route échoue', async () => {
    const ok = vi.fn(async () => ({ ok: true, json: async () => voix }));
    expect((await chargerRepliques(ok)).baie.some((x) => x.id === 'monde-baie-nouvelle')).toBe(true);
    expect(ok).toHaveBeenCalledWith('/api/voix');
    expect((await chargerRepliques(async () => ({ ok: false }))).baie.length).toBeGreaterThan(0);
    expect((await chargerRepliques(async () => Promise.reject(new Error('hors ligne')))).galerie.length).toBe(3);
  });
});

describe('creerSousTitre', () => {
  it('affiche « Le conservateur » et la phrase, l’annonce, puis l’efface', () => {
    vi.useFakeTimers();
    const calque = document.createElement('div');
    const st = creerSousTitre(calque, { doc: document, minuterie: globalThis });
    expect(st.element.getAttribute('aria-live')).toBe('polite');
    expect(st.element.hidden).toBe(true);
    expect(st.montrer(null)).toBe(0);
    const s = st.montrer({ texte: 'Oui, c’est bien elle.', duree: 3 });
    expect(s).toBeCloseTo(4.2);
    expect(st.element.hidden).toBe(false);
    expect(st.element.textContent).toBe('Le conservateur Oui, c’est bien elle.');
    st.montrer({ texte: 'Une autre.', duree: 3 });
    vi.advanceTimersByTime(4300);
    expect(st.element.hidden).toBe(true);
    st.montrer({ texte: 'Encore.' });
    st.cacher();
    expect(st.element.textContent).toBe('');
    vi.useRealTimers();
  });
});

describe('creerVoix', () => {
  it('ne joue rien tant que le son est coupé', () => {
    const fabriquer = vi.fn();
    expect(creerVoix({ sons: { actif: false }, fabriquer }).jouer({ url: 'a.mp3' })).toBe(false);
    expect(creerVoix({ sons: null, fabriquer }).jouer({ url: 'a.mp3' })).toBe(false);
    expect(creerVoix({ sons: { actif: true }, fabriquer }).jouer({ texte: 'sans fichier' })).toBe(false);
    expect(fabriquer).not.toHaveBeenCalled();
  });
  it('passe d’abord par la file de voix unique du moteur (sons.dire), en priorité conservateur', async () => {
    const passe = Object.assign(Promise.resolve({}), { pause: vi.fn() });
    const sons = { actif: true, dire: vi.fn(() => passe), jouer: vi.fn() };
    const v = creerVoix({ sons });
    const surRefus = vi.fn();
    expect(v.jouer({ id: 'monde-baie-feux', url: 'f.mp3', texte: 'Tu vois…', duree: 7 }, { surRefus })).toBe('file');
    expect(sons.dire).toHaveBeenCalledWith({ id: 'monde-baie-feux', url: 'f.mp3', texte: 'Tu vois…', duree: 7, volume: 1, priorite: 'conservateur' });
    expect(sons.jouer).not.toHaveBeenCalled();
    await passe;
    expect(surRefus).not.toHaveBeenCalled();
    // la voix ne passe pas (réglage « aucune », file pleine) : promesse tenue avec null
    const refus = Object.assign(Promise.resolve(null), { pause: vi.fn() });
    sons.dire.mockReturnValueOnce(refus);
    expect(v.jouer({ url: 'g.mp3', texte: 'x' }, { surRefus })).toBe('file');
    await refus;
    await Promise.resolve();
    expect(surRefus).toHaveBeenCalledTimes(1);
    // rien du tout rendu : refus immédiat
    sons.dire.mockReturnValueOnce(undefined);
    expect(v.jouer({ url: 'h.mp3', texte: 'y' }, { surRefus })).toBe(false);
    expect(surRefus).toHaveBeenCalledTimes(2);
    // l'arrêt passe par pause()
    v.jouer({ url: 'i.mp3', texte: 'z' });
    v.arreter();
    expect(passe.pause).toHaveBeenCalled();
  });
  it('passe par le lecteur du moteur s’il existe', () => {
    const lecteur = { pause: vi.fn() };
    const sons = { actif: true, jouer: vi.fn(() => lecteur) };
    const v = creerVoix({ sons });
    expect(v.jouer({ url: 'a.mp3', volume: 0.5 })).toBe(true);
    expect(sons.jouer).toHaveBeenCalledWith('a.mp3', { volume: 0.5 });
    v.jouer({ url: 'b.mp3' });
    expect(lecteur.pause).toHaveBeenCalledTimes(1);
  });
  it('sinon, un élément audio, une voix à la fois', () => {
    const audio = { play: vi.fn(async () => {}), pause: vi.fn() };
    const v = creerVoix({ sons: { actif: true }, fabriquer: () => audio });
    expect(v.jouer({ url: 'a.mp3', volume: 3 })).toBe(true);
    expect(audio.volume).toBe(1);
    expect(audio.play).toHaveBeenCalled();
    v.arreter();
    expect(audio.pause).toHaveBeenCalled();
  });
});
