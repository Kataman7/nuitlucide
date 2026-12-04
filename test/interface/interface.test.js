// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import module, { appliquerLecture, chargerStyle, creerInterface, NOM, toucheJeu, URL_STYLE } from '../../www/musee/interface/interface.js';
import { creerReglages } from '../../www/musee/interface/reglages.js';

const memoire = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

describe('le module interface', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.className = '';
    document.body.innerHTML = '<div id="manette" class="entree-manette"><button class="manette-ouvrir"></button></div><div class="calque-modules"></div>';
    for (const a of ['data-texte', 'data-contraste', 'data-mouvement']) document.documentElement.removeAttribute(a);
  });

  it('se branche par l’export par défaut, pose sa feuille de style une fois', () => {
    const m = module();
    expect(m.nom).toBe(NOM);
    expect(chargerStyle(document)).toBe(chargerStyle(document));
    expect(document.head.querySelectorAll(`link[href="${URL_STYLE}"]`)).toHaveLength(1);
    expect(chargerStyle({ head: null })).toBeNull();
  });

  it('monte le coin dans le calque des modules, avec le bouton du téléphone', () => {
    const ui = document.querySelector('.calque-modules');
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter({ ui });
    expect(ui.querySelector('.nl-coin .nl-manette-bouton')).not.toBeNull();
    expect(i.manette.connecte).toBe(false);
    i.demonter();
    expect(ui.querySelector('.nl-coin')).toBeNull();
  });

  it('suit le magasin de réglages du moteur, et applique la lecture à chaud', () => {
    const reglages = creerReglages({ stockage: memoire() });
    const i = creerInterface({ doc: document, fenetre: window });
    document.body.classList.add('tactile');
    i.monter({ reglages });
    expect(i.reglages).toBe(reglages);
    expect(i.manette).toBeNull();
    const html = document.documentElement;
    reglages.definir('texte', 'grand');
    reglages.definir('contraste', true);
    reglages.definir('mouvementReduit', true);
    expect(html.dataset.texte).toBe('grand');
    expect(html.dataset.contraste).toBe('eleve');
    expect(html.dataset.mouvement).toBe('reduit');
    reglages.retablir();
    expect(html.hasAttribute('data-texte')).toBe(false);
    expect(html.hasAttribute('data-contraste')).toBe(false);
    i.demonter();
    reglages.definir('texte', 'tres-grand');
    expect(html.hasAttribute('data-texte')).toBe(false);
  });

  it('suit la salle à chaque image, ouvre le plan avec M, et y voyage par l’API du moteur', async () => {
    const ui = document.querySelector('.calque-modules');
    const position = { x: 0, z: 5 };
    const plan = { places: [{ id: 'sante', nom: 'Santé', x0: -17, x1: -3, z0: -21, z1: -10, porte: { x: -3, z: -15.5, axe: 'z' } }], exposition: [], phares: [] };
    const aller = vi.fn();
    const ctx = { ui, joueur: { position, cap: 0 }, planActuel: () => plan, aller };
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter(ctx);
    expect(i.surImage(0.016)).toBe(false);
    i.surImage(1, ctx);
    position.x = -8;
    position.z = -15;
    i.surImage(1, ctx);
    expect(i.suivi.zone).toBe('sante');
    expect([...i.suivi.visitees]).toEqual(['hall', 'sante']);
    // M : ni tenue, ni avec un modificateur, ni dans un champ
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', repeat: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true }));
    expect(i.carte.ouvert).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'M' }));
    expect(i.carte.ouvert).toBe(true);
    i.carte.allerA('hall');
    await vi.waitFor(() => expect(aller).toHaveBeenCalledWith({ x: 0, z: 7.2, yaw: 0 }));
    i.demonter();
  });

  it('sans API de voyage, passe par le jeu lancé ; une touche dans un champ ne compte pas', () => {
    const teleporter = vi.fn();
    const rendre = vi.fn();
    const fen = Object.assign(Object.create(window), { __musee: { teleporter, salles: { plan: { places: [] } } } });
    fen.addEventListener = window.addEventListener.bind(window);
    fen.removeEventListener = window.removeEventListener.bind(window);
    const i = creerInterface({ doc: document, fenetre: fen, stockage: memoire() });
    const ctx = { joueur: { position: { x: 0, z: 5 }, cap: 0 }, assise: { rendre }, signalerMouvement: vi.fn() };
    i.monter(ctx);
    i.surImage(1, ctx);
    i.surImage(1, { ...ctx, joueur: { position: { x: 0, z: -30 }, cap: 0 } });
    i.carte.ouvrir();
    i.carte.allerA('hall');
    return vi.waitFor(() => {
      expect(rendre).toHaveBeenCalled();
      expect(teleporter).toHaveBeenCalledWith(0, 7.2, 0);
      expect(toucheJeu({ key: 'm', target: document.createElement('input') })).toBeNull();
      expect(toucheJeu({ key: 'P', target: document.body })).toBe('p');
      i.demonter();
    });
  });

  it('lance le didacticiel une fois le rideau levé, suit la manette et sa sensibilité, H le passe', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="voile" class="voile"></div>');
    const ui = document.querySelector('.calque-modules');
    const ctx = { ui, joueur: { position: { x: 0, z: 5 }, cap: 0 }, torche: { allumee: true } };
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter(ctx);
    i.surImage(5, ctx);
    expect(i.didacticiel.actif).toBe(false);
    document.querySelector('#voile').classList.add('leve');
    i.surImage(0.5, ctx);
    i.surImage(1, ctx);
    expect(i.didacticiel.actif).toBe(true);
    i.surImage(0.1, ctx);
    window.dispatchEvent(new CustomEvent('manette', { detail: { type: 'joystick', x: 0, y: 0 } }));
    expect(i.didacticiel.mode).toBe('manette');
    window.dispatchEvent(new CustomEvent('manette', { detail: { type: 'sensibilite', sens: 2 } }));
    expect(i.reglages.valeurs['regard.manette']).toBe(2);
    window.dispatchEvent(new CustomEvent('manette', { detail: null }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    expect(i.didacticiel.mode).toBe('clavier');
    expect(i.didacticiel.fini).toBe(true);
    i.demonter();
  });

  it('P passe en mode photo, Échap en sort, M attend la fin de la photo', () => {
    const position = { x: 8, z: -27 };
    const plan = { places: [{ id: 'savoir', nom: 'Savoir', x0: 3, x1: 17, z0: -33, z1: -22 }] };
    const ctx = { ui: document.querySelector('.calque-modules'), joueur: { position, cap: 0 }, planActuel: () => plan, renderer: null };
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter(ctx);
    i.surImage(1, ctx);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    expect(i.photo.actif).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    expect(i.carte.ouvert).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(i.photo.actif).toBe(false);
    // la salle du cartouche : son nom dans le plan
    ctx.renderer = { domElement: null };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    expect(i.photo.actif).toBe(false);
    i.demonter();
  });

  it('sans magasin du moteur, garde le sien dans le stockage du navigateur', () => {
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter();
    expect(document.body.querySelector('.nl-coin')).not.toBeNull();
    expect(i.reglages.valeurs.voix).toBe('toutes');
    appliquerLecture({}, {});
  });
});
