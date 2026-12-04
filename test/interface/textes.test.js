// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { EN, langueVisiteur, tr } from '../../www/musee/interface/textes.js';
import { creerInterface } from '../../www/musee/interface/interface.js';
import { annonceDe, GROUPES } from '../../www/musee/interface/panneau.js';
import { ETAPES } from '../../www/musee/interface/didacticiel.js';

const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

describe('la langue de l’interface', () => {
  beforeEach(() => {
    document.documentElement.lang = 'fr';
    document.body.className = '';
    document.body.innerHTML = '<div id="manette"><button class="manette-ouvrir"></button></div><div class="calque-modules"></div>';
  });

  it('suit la préférence du site, le français par défaut', () => {
    expect(langueVisiteur(document, memoire())).toBe('fr');
    expect(langueVisiteur(document, memoire({ lang: 'en' }))).toBe('en');
    expect(langueVisiteur(document, { getItem: () => { throw new Error('bloqué'); } })).toBe('fr');
    document.documentElement.lang = 'en';
    expect(langueVisiteur(document, memoire())).toBe('en');
  });

  it('traduit, pose les valeurs, et laisse une phrase inconnue telle quelle', () => {
    expect(tr('en', 'Réglages')).toBe('Settings');
    expect(tr('fr', 'Réglages')).toBe('Réglages');
    expect(tr('en', '{r} / {t} souvenirs', { r: 2, t: 7 })).toBe('2 / 7 memories');
    expect(tr('fr', 'Lucioles retrouvées : {n} / {t}', { n: 1 })).toBe('Lucioles retrouvées : 1 / {t}');
    expect(tr('en', 'Santé')).toBe('Santé');
  });

  it('chaque libellé affiché a sa traduction', () => {
    const libelles = GROUPES.flatMap((g) => [g.titre, ...g.controles.flatMap((c) => [c.libelle, ...(c.options ?? []).map(([, t]) => t)])]);
    const consignes = ETAPES.flatMap((e) => Object.values(e.textes).map(([, t]) => t));
    for (const l of [...libelles, ...consignes]) expect(EN[l], l).toBeTruthy();
    // et toutes les phrases passées à la traduction dans le code de l'interface
    for (const f of ['manette', 'panneau', 'carte', 'didacticiel', 'progression', 'photo']) {
      const code = readFileSync(`www/musee/interface/${f}.js`, 'utf8');
      for (const [, phrase] of code.matchAll(/\bT\('([^']+)'/g)) expect(EN[phrase], `${f} : ${phrase}`).toBeTruthy();
    }
    expect(annonceDe('contraste', true, 'en')).toBe('Saved: High contrast, on.');
    expect(annonceDe(null, null, 'en')).toBe('Settings reset.');
  });

  it('monte toute l’interface en anglais quand le visiteur l’a choisi', () => {
    const ui = document.querySelector('.calque-modules');
    const position = { x: 0, z: 5 };
    const plan = { places: [], exposition: [], phares: [] };
    const ctx = { ui, joueur: { position, cap: 0 }, planActuel: () => plan };
    const i = creerInterface({ doc: document, fenetre: window, stockage: memoire({ lang: 'en' }) });
    i.monter(ctx);
    expect(i.lang).toBe('en');
    const coin = ui.querySelector('.nl-coin');
    expect(coin.lang).toBe('en');
    expect(coin.querySelector('.nl-manette-bouton').textContent).toBe('Turn your phone into a controller');
    expect(coin.querySelector('.nl-plan-bouton').textContent).toBe('Map');
    expect(coin.querySelector('.nl-reglages-bouton').textContent).toBe('Settings');
    i.surImage(1, ctx);
    i.carte.ouvrir();
    expect(i.carte.dialogue.lang).toBe('en');
    expect(i.carte.dialogue.querySelector('button[data-zone="hall"]').textContent).toBe('The hall · you are here');
    expect(i.panneau.dialogue.querySelector('legend').textContent).toBe('Looking around');
    expect(i.photo.cadre.querySelector('[data-prendre]').textContent).toBe('Take the photo');
    expect(i.didacticiel.element.querySelector('.nl-passer').textContent).toBe('Skip');
    i.demonter();
  });
});
