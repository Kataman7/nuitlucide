// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIGNES, monterAide } from '../../www/musee/interface/aide.js';
import { EN } from '../../www/musee/interface/textes.js';
import { creerInterface } from '../../www/musee/interface/interface.js';
import { creerDidacticiel } from '../../www/musee/interface/didacticiel.js';

const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const colonnes = (a) => [...a.dialogue.querySelectorAll('thead th')].map((th) => th.textContent);

describe('la carte des commandes', () => {
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = '<div class="calque-modules"></div>';
  });

  it('montre clavier et téléphone sur ordinateur, le doigt sur tactile', () => {
    const a = monterAide({ doc: document });
    expect(colonnes(a)).toEqual(['Action', 'Clavier et souris', 'Téléphone-manette']);
    expect(a.dialogue.querySelectorAll('tbody tr')).toHaveLength(LIGNES.length);
    const lampe = [...a.dialogue.querySelectorAll('tbody tr')].find((r) => r.querySelector('th').textContent === 'Allume ou éteins ta lampe');
    expect([...lampe.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['F', 'Lampe']);
    expect(a.dialogue.getAttribute('aria-modal')).toBe('true');
    a.demonter();
    const t = monterAide({ doc: document, tactile: true });
    expect(colonnes(t)).toEqual(['Action', 'Écran tactile']);
  });

  it('chaque cellule a sa traduction, et s’affiche en anglais', () => {
    // une touche d'une lettre (F, E, A, M, P) et le tiret se lisent pareil dans les deux langues
    for (const ligne of LIGNES) for (const cellule of ligne.filter((c) => c.length > 2)) expect(EN[cellule], cellule).toBeTruthy();
    const a = monterAide({ doc: document, lang: 'en' });
    expect(a.dialogue.lang).toBe('en');
    expect(a.dialogue.querySelector('h2').textContent).toBe('Controls');
    expect(colonnes(a)).toEqual(['Action', 'Keyboard and mouse', 'Phone controller']);
  });

  it('s’ouvre et se ferme, H le referme, les touches ne vont pas au jeu', () => {
    document.exitPointerLock = vi.fn();
    Object.defineProperty(document, 'pointerLockElement', { value: document.body, configurable: true });
    const a = monterAide({ doc: document });
    expect(a.ouvrir()).toBe(true);
    Object.defineProperty(document, 'pointerLockElement', { value: null, configurable: true });
    expect(document.exitPointerLock).toHaveBeenCalled();
    expect(a.ouvrir()).toBe(false);
    const jeu = vi.fn();
    window.addEventListener('keydown', jeu);
    a.dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    expect(a.ouvert).toBe(true);
    a.dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    expect(a.ouvert).toBe(false);
    expect(jeu).not.toHaveBeenCalled();
    window.removeEventListener('keydown', jeu);
    a.basculer();
    a.dialogue.querySelector('[data-fermer]').click();
    expect(a.ouvert).toBe(false);
    expect(a.fermer()).toBe(false);
  });

  it('se replie sans <dialog> natif', () => {
    const a = monterAide({ doc: document });
    a.dialogue.showModal = undefined;
    a.dialogue.close = undefined;
    Object.defineProperty(a.dialogue, 'open', { get: () => a.dialogue.hasAttribute('open'), configurable: true });
    expect(a.basculer()).toBe(true);
    expect(a.basculer()).toBe(true);
    expect(a.dialogue.hasAttribute('open')).toBe(false);
  });

  it('dans le module : H ou ? l’ouvrent et passent le didacticiel ; « Commandes » des Réglages aussi', () => {
    const ctx = { ui: document.querySelector('.calque-modules'), joueur: { position: { x: 0, z: 5 }, cap: 0 } };
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire() });
    i.monter(ctx);
    i.didacticiel.demarrer();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    expect(i.aide.ouvert).toBe(true);
    expect(i.didacticiel.fini).toBe(true);
    i.aide.fermer();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
    expect(i.aide.ouvert).toBe(true);
    i.aide.fermer();
    i.panneau.ouvrir();
    const commandes = i.panneau.dialogue.querySelector('[data-commandes]');
    expect(commandes.hidden).toBe(false);
    commandes.click();
    expect(i.panneau.ouvert).toBe(false);
    expect(i.aide.ouvert).toBe(true);
    i.demonter();
  });

  it('les touches du téléphone gardent leur nom dans le didacticiel anglais', () => {
    const d = creerDidacticiel({ doc: document, conteneur: document.body, stockage: memoire(), mode: 'manette', lang: 'en' });
    d.demarrer();
    d.maj(10);
    d.maj(10);
    expect(d.element.querySelector('.nl-touche').textContent).toBe('Courir');
    d.changerMode('clavier');
    expect(d.element.querySelector('.nl-touche').textContent).toBe('Shift');
  });
});
