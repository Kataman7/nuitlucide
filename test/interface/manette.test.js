// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELAI_FERMETURE, monterBoutonManette, nombreTelephones, TEXTES } from '../../www/musee/interface/manette.js';

// le panneau de l'entrée, tel que /manette.js le pose (bouton, puis salon)
const panneauEntree = () => {
  document.body.innerHTML = `<main id="accueil"><div id="manette" class="entree-manette manette">
    <button type="button" class="manette-ouvrir">Piloter avec mon téléphone</button>
    <div class="manette-salon" hidden></div></div></main><div class="calque"><div class="coin"></div></div>`;
  return { panneau: document.querySelector('#manette'), coin: document.querySelector('.coin') };
};

describe('le bouton « Transforme ton téléphone en manette »', () => {
  beforeEach(() => {
    document.body.className = '';
  });

  it('n’apparaît ni sur téléphone, ni sans panneau', () => {
    const { panneau, coin } = panneauEntree();
    expect(monterBoutonManette({ doc: document, conteneur: coin, panneau, tactile: true })).toBeNull();
    expect(monterBoutonManette({ doc: document, conteneur: coin, panneau: null })).toBeNull();
    document.body.classList.add('tactile');
    expect(monterBoutonManette({ doc: document, conteneur: coin })).toBeNull();
    expect(coin.children).toHaveLength(0);
  });

  it('invite à relier un téléphone, ouvre le QR d’un clic et lance le salon', () => {
    const { panneau, coin } = panneauEntree();
    const lancer = vi.fn();
    panneau.querySelector('.manette-ouvrir').addEventListener('click', lancer);
    const m = monterBoutonManette({ doc: document, conteneur: coin });
    expect(m.bouton.textContent).toBe(TEXTES.inviter);
    expect(m.bouton.dataset.etat).toBe('libre');
    expect(m.fenetre.hidden).toBe(true);
    m.bouton.click();
    expect(m.ouvert).toBe(true);
    expect(m.bouton.getAttribute('aria-expanded')).toBe('true');
    expect(m.fenetre.querySelector('#manette')).toBe(panneau);
    expect(lancer).toHaveBeenCalledTimes(1);
    // le salon déjà ouvert n'est pas relancé
    panneau.querySelector('.manette-ouvrir').disabled = true;
    m.bouton.click();
    m.bouton.click();
    expect(lancer).toHaveBeenCalledTimes(1);
    m.fenetre.querySelector('.nl-fermer').click();
    expect(m.ouvert).toBe(false);
    expect(m.fermer()).toBe(false);
  });

  it('devient « Manette connectée » quand un téléphone se relie, et se referme seul', async () => {
    const { panneau, coin } = panneauEntree();
    const minuterie = vi.fn((fn) => fn());
    const m = monterBoutonManette({ doc: document, conteneur: coin, minuterie });
    m.ouvrir();
    panneau.dataset.telephones = '1';
    await vi.waitFor(() => expect(m.connecte).toBe(true));
    expect(m.bouton.textContent).toBe(TEXTES.connecte);
    expect(m.bouton.dataset.etat).toBe('connecte');
    expect(minuterie).toHaveBeenCalledWith(expect.any(Function), DELAI_FERMETURE);
    expect(m.ouvert).toBe(false);
    panneau.dataset.telephones = '0';
    await vi.waitFor(() => expect(m.connecte).toBe(false));
    expect(m.bouton.textContent).toBe(TEXTES.inviter);
    m.demonter();
    expect(coin.children).toHaveLength(0);
  });

  it('Échap ferme la fenêtre sans laisser passer la touche au jeu ; la souris reprise aussi', () => {
    const { panneau, coin } = panneauEntree();
    const m = monterBoutonManette({ doc: document, conteneur: coin, panneau, Observateur: null });
    const jeu = vi.fn();
    window.addEventListener('keydown', jeu);
    m.ouvrir();
    m.fenetre.querySelector('.nl-fermer').focus();
    m.fenetre.dispatchEvent(new KeyboardEvent('keydown', { key: 'KeyW', bubbles: true }));
    expect(m.ouvert).toBe(true);
    m.fenetre.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(m.ouvert).toBe(false);
    expect(jeu).not.toHaveBeenCalled();
    window.removeEventListener('keydown', jeu);
    m.ouvrir();
    Object.defineProperty(document, 'pointerLockElement', { value: document.body, configurable: true });
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(m.ouvert).toBe(false);
    Object.defineProperty(document, 'pointerLockElement', { value: null, configurable: true });
  });

  it('compte les téléphones d’après le panneau', () => {
    expect(nombreTelephones(null)).toBe(0);
    expect(nombreTelephones({ dataset: { telephones: '2' } })).toBe(2);
    expect(nombreTelephones({ dataset: {} })).toBe(0);
  });
});
