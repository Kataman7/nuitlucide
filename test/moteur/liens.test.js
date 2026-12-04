// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { OEUVRES } from '../../www/musee/moteur/hall.js';
import { agirBorne, attribuerPhares, brancherJetons, chargerFiches, chargerMusee, fusionnerFiches, oeuvreDeAncre, ouvrirGuide, placeDevant } from '../../www/musee/moteur/liens.js';

const copies = () => OEUVRES.map((o) => ({ ...o }));

describe('les liens de la 3D avec le reste du musée', () => {
  it('lit les fiches de /api/musee, et rend une liste vide si le serveur ne répond pas', async () => {
    const fiches = [{ id: 'film-trou-noir-2036', titre: 'T' }];
    const envoyer = vi.fn(async () => ({ ok: true, json: async () => ({ salles: [], oeuvres: fiches }) }));
    await expect(chargerFiches(envoyer)).resolves.toEqual(fiches);
    expect(envoyer).toHaveBeenCalledWith('/api/musee');
    await expect(chargerFiches(async () => ({ ok: false }))).resolves.toEqual([]);
    await expect(chargerFiches(async () => ({ ok: true, json: async () => ({}) }))).resolves.toEqual([]);
    await expect(chargerFiches(async () => { throw new Error('hors ligne'); })).resolves.toEqual([]);
    await expect(chargerFiches(null)).resolves.toEqual([]);
  });

  it('met à jour les textes des œuvres exposées, sans toucher à leur forme ni à leur place', () => {
    const oeuvres = copies();
    const tn = oeuvres.find((o) => o.id === 'film-trou-noir-2036');
    const n = fusionnerFiches(oeuvres, [
      { id: 'film-trou-noir-2036', titre: 'Nouveau titre', resume: 'Nouvelle phrase', qui: null, forme: 'cube', x: 99 },
      { id: 'absente-2040', titre: 'Pas dans la 3D' },
    ]);
    expect(n).toBe(1);
    expect(tn).toMatchObject({ titre: 'Nouveau titre', resume: 'Nouvelle phrase', forme: 'anneau', x: 0 });
    // un champ vide de la fiche ne remplace pas le texte exposé
    expect(tn.qui).toBe(OEUVRES.find((o) => o.id === 'film-trou-noir-2036').qui);
    // la liste de départ n’est pas modifiée
    expect(OEUVRES.find((o) => o.id === 'film-trou-noir-2036').titre).not.toBe('Nouveau titre');
  });

  it('donne aux places du hall les phares des données, sans garder l’ancienne fiche', () => {
    const hall = copies().filter((o) => o.salle === 'hall');
    const [, deuxieme] = hall;
    const forme = deuxieme.forme;
    expect(attribuerPhares(hall, [hall[0].id, 'nouvel-id-2031'])).toBe(1);
    expect(deuxieme).toMatchObject({ id: 'nouvel-id-2031', forme, x: -3.4 });
    expect(deuxieme.titre).toBeUndefined();
    expect(deuxieme.qui).toBeUndefined();
    // la fiche arrive ensuite par la fusion
    fusionnerFiches(hall, [{ id: 'nouvel-id-2031', titre: 'L’atelier à vaccins de quartier' }]);
    expect(deuxieme.titre).toBe('L’atelier à vaccins de quartier');
    expect(attribuerPhares(hall, [])).toBe(0);
  });

  it('reconnaît l’ancre #oeuvre-<id> d’une œuvre exposée', () => {
    const oeuvres = copies();
    expect(oeuvreDeAncre('#oeuvre-film-trou-noir-2036', oeuvres).id).toBe('film-trou-noir-2036');
    expect(oeuvreDeAncre('#oeuvre-ciel%2Dautre%2Dterre%2D2045', oeuvres).id).toBe('ciel-autre-terre-2045');
    expect(oeuvreDeAncre('#oeuvre-absente-2040', oeuvres)).toBeNull();
    expect(oeuvreDeAncre('#salle-espace', oeuvres)).toBeNull();
    expect(oeuvreDeAncre('', oeuvres)).toBeNull();
    expect(oeuvreDeAncre(undefined, oeuvres)).toBeNull();
    expect(oeuvreDeAncre('#oeuvre-%E0%A4%A', oeuvres)).toBeNull();
  });

  it('place le visiteur devant l’œuvre, tourné vers elle', () => {
    expect(placeDevant({ x: 3.4, z: -14 })).toEqual({ x: 3.4, z: -11.6, yaw: 0, pitch: -0.12 });
    expect(placeDevant({ x: 0, z: 0 }, 3).z).toBe(3);
  });

  it('lit salles, œuvres, éditions et visites d’un coup', async () => {
    const corps = { salles: [{ id: 'hall' }], oeuvres: [{ id: 'a' }], editions: [{ annee: 2007 }], visites: [{ id: 'jury' }] };
    await expect(chargerMusee(async () => ({ ok: true, json: async () => corps }))).resolves.toEqual(corps);
    await expect(chargerMusee(async () => ({ ok: true, json: async () => ({ salles: 'x' }) }))).resolves.toEqual({ salles: [], oeuvres: [], editions: [], visites: [] });
  });

  it('une borne de lien mène à sa page, une borne du guide ouvre le guide', async () => {
    const assign = vi.fn();
    const exitPointerLock = vi.fn();
    document.exitPointerLock = exitPointerLock;
    expect(agirBorne({ action: { type: 'lien', href: '/machine' } }, { fenetre: { location: { assign } }, doc: document })).toBe(true);
    expect(assign).toHaveBeenCalledWith('/machine');
    expect(exitPointerLock).toHaveBeenCalled();
    document.body.innerHTML = '<dialog id="guide-dialogue"><div data-guide></div></dialog>';
    const dialogue = document.querySelector('#guide-dialogue');
    dialogue.showModal = vi.fn();
    const monterAssistant = vi.fn();
    expect(agirBorne({ action: { type: 'guide' } }, { doc: document, importer: async () => ({ monterAssistant }) })).toBe(true);
    await vi.waitFor(() => expect(dialogue.showModal).toHaveBeenCalled());
    expect(monterAssistant).toHaveBeenCalledWith(dialogue.querySelector('[data-guide]'));
    // monté une seule fois
    await ouvrirGuide(dialogue, async () => ({ monterAssistant }));
    expect(monterAssistant).toHaveBeenCalledTimes(1);
    expect(agirBorne(null)).toBe(false);
    expect(agirBorne({ action: { type: 'autre' } }, { doc: document })).toBe(false);
  });

  it('le guide indisponible laisse un mot, et rien sans boîte de dialogue', async () => {
    document.body.innerHTML = '<dialog id="g"><div data-guide></div></dialog>';
    const d = document.querySelector('#g');
    d.showModal = vi.fn();
    await ouvrirGuide(d, async () => { throw new Error('absent'); });
    expect(d.querySelector('[data-guide]').textContent).toContain('se repose');
    await expect(ouvrirGuide(null)).resolves.toBe(false);
  });

  it('branche les jetons de la machine sur document, et ignore leur absence', async () => {
    const ecouterReveils = vi.fn(() => 'detacher');
    await expect(brancherJetons(document, async () => ({ ecouterReveils }))).resolves.toBe('detacher');
    expect(ecouterReveils).toHaveBeenCalledWith(document);
    await expect(brancherJetons(document, async () => { throw new Error('absent'); })).resolves.toBeNull();
  });
});
