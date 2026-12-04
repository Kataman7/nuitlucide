// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import module, { appliquerLecture, chargerStyle, creerInterface, NOM, URL_STYLE } from '../../www/musee/interface/interface.js';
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

  it('sans magasin du moteur, garde le sien dans le stockage du navigateur', () => {
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter();
    expect(document.body.querySelector('.nl-coin')).not.toBeNull();
    expect(i.reglages.valeurs.voix).toBe('toutes');
    appliquerLecture({}, {});
  });
});
