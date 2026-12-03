// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { OEUVRES } from '../../www/musee/moteur/hall.js';
import { brancherJetons, chargerFiches, fusionnerFiches, oeuvreDeAncre, placeDevant } from '../../www/musee/moteur/liens.js';

const copies = () => OEUVRES.map((o) => ({ ...o }));

describe('les liens de la 3D avec le reste du musée', () => {
  it('lit les fiches de /api/musee, et rend une liste vide si le serveur ne répond pas', async () => {
    const fiches = [{ id: 'trou-noir-2019', titre: 'T' }];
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
    const tn = oeuvres.find((o) => o.id === 'trou-noir-2019');
    const n = fusionnerFiches(oeuvres, [
      { id: 'trou-noir-2019', titre: 'Nouveau titre', resume: 'Nouvelle phrase', qui: null, forme: 'cube', x: 99 },
      { id: 'absente-2040', titre: 'Pas dans la 3D' },
    ]);
    expect(n).toBe(1);
    expect(tn).toMatchObject({ titre: 'Nouveau titre', resume: 'Nouvelle phrase', forme: 'anneau', x: 0 });
    // un champ vide de la fiche ne remplace pas le texte exposé
    expect(tn.qui).toBe(OEUVRES.find((o) => o.id === 'trou-noir-2019').qui);
    // la liste de départ n’est pas modifiée
    expect(OEUVRES.find((o) => o.id === 'trou-noir-2019').titre).not.toBe('Nouveau titre');
  });

  it('reconnaît l’ancre #oeuvre-<id> d’une œuvre exposée', () => {
    const oeuvres = copies();
    expect(oeuvreDeAncre('#oeuvre-trou-noir-2019', oeuvres).id).toBe('trou-noir-2019');
    expect(oeuvreDeAncre('#oeuvre-james%2Dwebb%2D2022', oeuvres).id).toBe('james-webb-2022');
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

  it('branche les jetons de la machine sur document, et ignore leur absence', async () => {
    const ecouterReveils = vi.fn(() => 'detacher');
    await expect(brancherJetons(document, async () => ({ ecouterReveils }))).resolves.toBe('detacher');
    expect(ecouterReveils).toHaveBeenCalledWith(document);
    await expect(brancherJetons(document, async () => { throw new Error('absent'); })).resolves.toBeNull();
  });
});
