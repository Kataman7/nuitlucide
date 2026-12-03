// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { monterCartel, texteDate, texteMentions } from '../../www/musee/moteur/cartel.js';
import { chargeurImages, creerOeuvre, OEUVRES } from '../../www/musee/moteur/hall.js';
import { emettreReveil } from '../../www/musee/moteur/reveil.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';
import donnees from '../../src/data/oeuvres.json' with { type: 'json' };

const tuile = OEUVRES.find((o) => o.id === 'tuile-mer-2034');
const trouNoir = OEUVRES.find((o) => o.id === 'film-trou-noir-2036');

describe('les œuvres exposées et leur cartel', () => {
  it('reprennent les fiches du musée de 2046 : même id, inventaire, auteurs et lieu', () => {
    expect(trouNoir).toMatchObject({ inventaire: 'NL-2036-005', salle: 'espace', type: 'futur' });
    expect(OEUVRES.filter((o) => o.salle === 'hall')).toHaveLength(3);
    const fiches = new Map(donnees.map((f) => [f.id, f]));
    for (const o of OEUVRES) {
      const f = fiches.get(o.id);
      expect(f, o.id).toBeDefined();
      expect(o).toMatchObject({ titre: f.titre, annee: f.annee, inventaire: f.inventaire, qui: f.qui, lieu: f.lieu, resume: f.resume });
    }
  });

  it('écrivent l’année et le lieu, puis les mentions du cartel', () => {
    const reelle = { annee: 2019, type: 'reelle', lieu: 'Huit radiotélescopes', inventaire: 'NL-2019-005' };
    expect(texteDate(reelle)).toBe('2019 · Huit radiotélescopes');
    expect(texteDate({ annee: 2021, type: 'reelle' })).toBe('2021');
    expect(texteMentions(reelle)).toBe('Inventaire NL-2019-005');
    expect(texteMentions(tuile)).toBe('Inventaire NL-2034-004 · Souvenir du futur, rien ne prouve encore qu’il aura lieu.');
    expect(texteMentions({ type: 'reelle' })).toBe('');
  });

  it('le cartel affiche les auteurs et les mentions reçus avec l’événement', () => {
    document.body.innerHTML = `<aside id="c"><h2 data-cartel="titre"></h2><p data-cartel="qui"></p><p data-cartel="annee"></p>
      <p data-cartel="resume"></p><p data-cartel="mentions"></p></aside>`;
    const el = document.querySelector('#c');
    const cible = new EventTarget();
    monterCartel(el, { cible });
    const detail = emettreReveil(cible, tuile, 1);
    expect(detail).toMatchObject({ qui: tuile.qui, lieu: tuile.lieu, inventaire: tuile.inventaire, trouvees: 1 });
    expect(el.querySelector('[data-cartel="qui"]').textContent).toBe(tuile.qui);
    expect(el.querySelector('[data-cartel="annee"]').textContent).toBe('Souvenir du futur, vers 2034 · Rufisque, Sénégal');
    expect(el.querySelector('[data-cartel="mentions"]').textContent).toContain('NL-2034-004');
    expect(el.classList.contains('cartel-futur')).toBe(true);
  });

  it('l’événement de réveil remonte jusqu’à window, où la visite et la machine l’écoutent', () => {
    const recu = vi.fn();
    window.addEventListener('souvenir-reveille', recu);
    const detail = emettreReveil(document, trouNoir, 2);
    window.removeEventListener('souvenir-reveille', recu);
    expect(recu).toHaveBeenCalledTimes(1);
    expect(recu.mock.calls[0][0].bubbles).toBe(true);
    expect(detail.id).toBe('film-trou-noir-2036');
  });

  it('le visuel d’une œuvre est chargé en texture et posé dans son cadre', () => {
    const texture = new THREE.Texture();
    const charger = vi.fn(() => texture);
    const oe = creerOeuvre(tuile, creerTorche(), { charger });
    expect(charger).toHaveBeenCalledWith('/assets/futur-tuile-dessalement-800.webp');
    const maps = [];
    oe.groupe.traverse((o) => o.material?.map && maps.push(o.material.map));
    expect(maps).toEqual([texture]);
    // sans chargeur (rendu sans navigateur) : le cadre reste, sans image
    const nue = creerOeuvre(tuile, creerTorche());
    expect(nue.groupe.children[0].children).toHaveLength(2);
    // une œuvre sans visuel : une plaque sombre dans le cadre, jamais un blanc vide
    const sansVisuel = creerOeuvre({ ...tuile, visuel: undefined }, creerTorche(), { charger });
    const plaque = sansVisuel.groupe.children[0].children[1].material;
    expect(plaque.map).toBeNull();
    expect(plaque.color.getHex()).not.toBe(0xffffff);
    expect(creerOeuvre(tuile, creerTorche(), { charger }).groupe.children[0].children[1].material.color.getHex()).toBe(0xffffff);
  });

  it('le chargeur d’images rend des textures sRGB, et rien sans document', () => {
    const charger = chargeurImages(document);
    const t = charger('/assets/essai.webp');
    expect(t).toBeInstanceOf(THREE.Texture);
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(chargeurImages(null)).toBeNull();
  });

  it('l’Accord de Paris et le potager lunaire ont leurs objets, qui restent de face ou tournent', () => {
    const accord = creerOeuvre(OEUVRES.find((o) => o.forme === 'accord'), creerTorche());
    const potager = creerOeuvre(OEUVRES.find((o) => o.forme === 'potager'), creerTorche());
    expect(accord.groupe.children[0].children).toHaveLength(3);
    expect(potager.groupe.children[0].children.length).toBeGreaterThan(5);
    accord.maj({ eveil: 1, progres: 1 }, 1, 1);
    potager.maj({ eveil: 1, progres: 1 }, 1, 1);
    // le pupitre oscille autour de la face, le potager tourne
    expect(Math.abs(accord.groupe.children[0].rotation.y)).toBeLessThan(0.31);
    expect(potager.groupe.children[0].rotation.y).toBeGreaterThan(0.6);
  });
});
