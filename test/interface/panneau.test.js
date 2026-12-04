// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { annonceDe, GROUPES, monterReglages } from '../../www/musee/interface/panneau.js';
import { creerReglages } from '../../www/musee/interface/reglages.js';

const memoire = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const verrou = (el) => Object.defineProperty(document, 'pointerLockElement', { value: el, configurable: true });
const touche = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }));

describe('le panneau Réglages', () => {
  let coin;
  let reglages;
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = '<canvas id="scene"></canvas><div class="coin"></div>';
    coin = document.querySelector('.coin');
    reglages = creerReglages({ stockage: memoire() });
    verrou(null);
  });

  it('ne se monte pas sans magasin', () => {
    expect(monterReglages({ doc: document, conteneur: coin })).toBeNull();
  });

  it('montre les contrôles de l’ordinateur, sans la vue tant que le moteur ne l’a pas', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages });
    const cles = [...p.dialogue.querySelectorAll('input[data-cle]')].map((i) => i.dataset.cle);
    expect(cles).toContain('regard.souris');
    expect(cles).toContain('regard.manette');
    expect(cles).not.toContain('regard.tactile');
    expect(cles).not.toContain('vue');
    expect(p.bouton.textContent).toBe('Réglages');
    p.demonter();
    expect(document.querySelector('.nl-reglages')).toBeNull();
  });

  it('sur tactile, le doigt ; avec la vue du moteur, le choix de la caméra', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages, tactile: true, vue: true });
    const cles = [...p.dialogue.querySelectorAll('input[data-cle]')].map((i) => i.dataset.cle);
    expect(cles).toContain('regard.tactile');
    expect(cles).not.toContain('regard.souris');
    expect(cles).toContain('vue');
    expect(GROUPES.find((g) => g.vue)).toBeTruthy();
  });

  it('écrit chaque contrôle dans le magasin, et suit le magasin', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages });
    p.ouvrir();
    const souris = p.dialogue.querySelector('input[data-cle="regard.souris"]');
    souris.value = '2';
    souris.dispatchEvent(new Event('input', { bubbles: true }));
    expect(reglages.valeurs['regard.souris']).toBe(2);
    expect(souris.parentElement.querySelector('output').textContent).toBe('200 %');
    const contraste = p.dialogue.querySelector('input[data-cle="contraste"]');
    contraste.checked = true;
    contraste.dispatchEvent(new Event('change', { bubbles: true }));
    expect(reglages.valeurs.contraste).toBe(true);
    const aucune = p.dialogue.querySelector('input[data-cle="voix"][value="aucune"]');
    aucune.checked = true;
    aucune.dispatchEvent(new Event('input', { bubbles: true }));
    expect(reglages.valeurs.voix).toBe('aucune');
    // un bouton radio qu'on quitte ne compte pas
    const toutes = p.dialogue.querySelector('input[data-cle="voix"][value="toutes"]');
    toutes.dispatchEvent(new Event('change', { bubbles: true }));
    expect(reglages.valeurs.voix).toBe('aucune');
    // le téléphone change la sensibilité : le curseur suit
    reglages.definir('regard.manette', 2.5);
    expect(p.dialogue.querySelector('input[data-cle="regard.manette"]').value).toBe('2.5');
    p.dialogue.querySelector('[data-retablir]').click();
    expect(reglages.valeurs['regard.souris']).toBe(1);
    expect(toutes.checked).toBe(true);
    expect(contraste.checked).toBe(false);
  });

  it('s’ouvre au bouton, rend la souris au jeu avec « Reprendre la visite »', () => {
    const canvas = document.querySelector('#scene');
    canvas.requestPointerLock = vi.fn(() => Promise.resolve());
    document.exitPointerLock = vi.fn();
    const p = monterReglages({ doc: document, conteneur: coin, reglages, canvas });
    verrou(canvas);
    p.bouton.click();
    expect(p.ouvert).toBe(true);
    expect(document.exitPointerLock).toHaveBeenCalled();
    verrou(null);
    expect(p.ouvrir()).toBe(false);
    p.dialogue.querySelector('[value="reprendre"]').click();
    expect(canvas.requestPointerLock).toHaveBeenCalled();
    p.fermer();
    expect(p.fermer()).toBe(false);
    p.bouton.click();
    p.bouton.click();
    expect(p.ouvert).toBe(false);
  });

  it('Échap, souris libre et rien en cours : s’ouvre au relâchement', () => {
    let occupe = false;
    const p = monterReglages({ doc: document, conteneur: coin, reglages, occupe: () => occupe });
    touche('keyup', 'Escape');
    expect(p.ouvert).toBe(false);
    touche('keydown', 'Escape');
    touche('keyup', 'Escape');
    expect(p.ouvert).toBe(true);
    p.fermer();
    // assis ou devant le guide : Échap leur revient
    occupe = true;
    touche('keydown', 'Escape');
    touche('keyup', 'Escape');
    expect(p.ouvert).toBe(false);
    occupe = false;
    // souris verrouillée : Échap la libère seulement
    verrou(document.body);
    touche('keydown', 'Escape');
    verrou(null);
    touche('keyup', 'Escape');
    expect(p.ouvert).toBe(false);
    touche('keydown', 'KeyW');
    touche('keyup', 'KeyW');
    expect(p.ouvert).toBe(false);
    // le moteur a pris la touche (guide refusé, visiteur relevé) : on n'ouvre pas
    const moteur = (e) => e.key === 'Escape' && e.preventDefault();
    window.addEventListener('keydown', moteur);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    touche('keyup', 'Escape');
    expect(p.ouvert).toBe(false);
    window.removeEventListener('keydown', moteur);
  });

  it('les touches tapées dans le panneau ne vont pas au jeu', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages });
    const jeu = vi.fn();
    window.addEventListener('keydown', jeu);
    p.ouvrir();
    p.dialogue.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    expect(jeu).not.toHaveBeenCalled();
    window.removeEventListener('keydown', jeu);
  });

  it('annonce ce qui vient d’être enregistré, et donne la valeur des curseurs en pourcentage', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages });
    p.ouvrir();
    const annonce = p.dialogue.querySelector('.nl-annonce');
    expect(annonce.getAttribute('role')).toBe('status');
    expect(p.dialogue.getAttribute('aria-modal')).toBe('true');
    reglages.definir('contraste', true);
    expect(annonce.textContent).toBe('Enregistré : Contraste élevé, activé.');
    reglages.definir('voix', 'essentielles');
    expect(annonce.textContent).toBe('Enregistré : Voix, Essentielles.');
    reglages.definir('regard.souris', 1.5);
    expect(annonce.textContent).toBe('Enregistré : Voix, Essentielles.');
    expect(p.dialogue.querySelector('input[data-cle="regard.souris"]').getAttribute('aria-valuetext')).toBe('150 %');
    reglages.retablir();
    expect(annonce.textContent).toBe('Réglages rétablis.');
    expect(annonceDe('inconnu', 1)).toBeNull();
    expect(annonceDe('contraste', false)).toBe('Enregistré : Contraste élevé, désactivé.');
    expect(annonceDe('voix', 'fort')).toBe('Enregistré : Voix, fort.');
    p.fermer();
    reglages.definir('contraste', true);
    p.ouvrir();
    expect(annonce.textContent).toBe('');
  });

  it('se replie sans <dialog> natif', () => {
    const p = monterReglages({ doc: document, conteneur: coin, reglages, tactile: true });
    p.dialogue.showModal = undefined;
    p.dialogue.close = undefined;
    Object.defineProperty(p.dialogue, 'open', { get: () => p.dialogue.hasAttribute('open'), configurable: true });
    expect(p.ouvrir()).toBe(true);
    expect(p.dialogue.hasAttribute('open')).toBe(true);
    p.dialogue.querySelector('[value="reprendre"]').click();
    expect(p.fermer()).toBe(true);
    expect(p.dialogue.hasAttribute('open')).toBe(false);
  });
});
