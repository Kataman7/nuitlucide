// @vitest-environment happy-dom
// La visite guidée pas à pas (www/visite-guidee.js) sur la vraie page de la visite.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { lireVisites } from '../../src/data/visites.js';
import { renderVisite, renderVisitesGuidees } from '../../src/musee/visite.js';
import { creerVisiteGuidee, lireParcours } from '../../www/visite-guidee.js';

const musee = chargerMusee();
const visites = lireVisites();
const page = renderVisite(musee, lireEditions(), visites);
const corps = page.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');
const soigner = visites.find((v) => v.id === 'soigner-le-monde');

function monter(options = {}) {
  document.body.innerHTML = corps;
  const lampe = { viser: vi.fn() };
  const guide = creerVisiteGuidee(document, { lampe, planifier: (fn) => fn(), ...options });
  return { guide, lampe };
}
const $ = (id) => document.getElementById(id);
// La typographie française du serveur pose des espaces insécables avant : ; ? !
const simple = (s) => s.replace(/[  ]/g, ' ');
const touche = (key, cible = document) => cible.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

afterEach(() => {
  document.body.innerHTML = '';
  delete document.body.dataset.visiteGuidee;
});

describe('les visites guidées dans la page', () => {
  it('se lisent sans script : chaque étape dit la phrase du gardien puis mène à l’œuvre', () => {
    const html = renderVisitesGuidees(visites, musee);
    expect(html).toContain('<h2 id="titre-visites" data-i18n="visitesTitre">Suivre une visite guidée</h2>');
    expect(html).toContain('<span class="visite-guidee-titre">Soigner le monde</span> · 8 étapes');
    expect(html).toContain(`href="#oeuvre-${soigner.etapes[0].oeuvre}"`);
    expect(html).toContain('data-suivre="soigner-le-monde" data-i18n="suivreVisite" hidden');
    expect(renderVisitesGuidees([], musee)).toBe('');
    expect(renderVisitesGuidees([{ id: 'x', titre: 'X', chapeau: 'C', etapes: [{ oeuvre: 'inconnue', transition: 'T' }] }], musee)).toContain('>inconnue</a>');
  });

  it('relit les parcours dans la page', () => {
    document.body.innerHTML = corps;
    const parcours = lireParcours(document);
    expect([...parcours.keys()]).toEqual(visites.map((v) => v.id));
    const premiere = parcours.get('soigner-le-monde').etapes[0];
    expect({ ...premiere, transition: simple(premiere.transition) }).toEqual({ cible: `oeuvre-${soigner.etapes[0].oeuvre}`, transition: soigner.etapes[0].transition });
    // Une étape de salle vise la salle entière.
    expect(parcours.get('jury').etapes.at(-1).cible).toBe('salle-baie');
  });
});

describe('suivre une visite guidée', () => {
  it('montre les boutons « Suivre cette visite » seulement avec le script', () => {
    monter();
    expect([...document.querySelectorAll('[data-suivre]')].every((b) => !b.hidden)).toBe(true);
  });

  it('ouvre le bandeau, dit la phrase du gardien et braque la lampe sur la première œuvre', () => {
    const { lampe } = monter();
    document.querySelector('[data-suivre="soigner-le-monde"]').click();
    expect($('guide-visite').hidden).toBe(false);
    expect($('guide-visite-titre').textContent).toBe('Soigner le monde · 1 sur 8');
    expect(simple($('guide-visite-transition').textContent)).toBe(soigner.etapes[0].transition);
    expect($('guide-precedente').disabled).toBe(true);
    expect(document.activeElement.id).toBe('guide-suivante');
    expect(lampe.viser).toHaveBeenCalledTimes(1);
    expect(document.body.dataset.visiteGuidee).toBe('soigner-le-monde');
  });

  it('avance au bouton et aux flèches, recule, puis finit la visite et le fait savoir', () => {
    const { guide } = monter();
    const finie = vi.fn();
    document.addEventListener('visite-guidee-finie', finie);
    guide.suivre('soigner-le-monde');
    $('guide-suivante').click();
    touche('ArrowRight');
    expect(guide.etape).toBe(2);
    touche('ArrowLeft');
    $('guide-precedente').click();
    expect(guide.etape).toBe(0);
    guide.avancer(-1);
    expect(guide.etape).toBe(0);
    for (let k = 0; k < soigner.etapes.length - 1; k += 1) guide.avancer(1);
    expect($('guide-suivante').textContent).toBe('Terminer');
    $('guide-suivante').click();
    expect($('guide-visite').hidden).toBe(true);
    expect(finie.mock.calls[0][0].detail).toEqual({ id: 'soigner-le-monde' });
    expect(document.activeElement.dataset.suivre).toBe('soigner-le-monde');
    document.removeEventListener('visite-guidee-finie', finie);
  });

  it('se quitte au bouton ou à Échap, sans dire qu’elle est finie, et ignore les touches dans un champ', () => {
    const { guide } = monter();
    const finie = vi.fn();
    document.addEventListener('visite-guidee-finie', finie);
    guide.suivre('aller-plus-loin');
    const champ = document.createElement('input');
    document.body.append(champ);
    touche('ArrowRight', champ);
    expect(guide.etape).toBe(0);
    touche('Escape');
    expect(guide.visite).toBeNull();
    guide.suivre('aller-plus-loin');
    $('guide-quitter').click();
    expect(guide.etape).toBe(-1);
    touche('ArrowRight');
    guide.avancer(1);
    guide.terminer();
    expect(finie).not.toHaveBeenCalled();
    expect(guide.suivre('inconnue')).toBe(false);
    document.removeEventListener('visite-guidee-finie', finie);
  });

  it('parle anglais quand l’interface est en anglais, et suit la bascule', () => {
    const { guide } = monter();
    document.documentElement.lang = 'en';
    guide.suivre('soigner-le-monde');
    expect($('guide-visite-titre').textContent).toBe('Soigner le monde · 1 of 8');
    expect($('guide-suivante').textContent).toBe('Next');
    document.documentElement.lang = 'fr';
    document.dispatchEvent(new CustomEvent('langue-changee', { detail: { lang: 'fr' } }));
    expect($('guide-suivante').textContent).toBe('Suivante');
    guide.terminer();
    document.dispatchEvent(new CustomEvent('langue-changee', { detail: { lang: 'fr' } }));
  });

  it('marche sans lampe et avec les valeurs par défaut', async () => {
    document.body.innerHTML = corps;
    vi.useFakeTimers();
    const guide = creerVisiteGuidee(document);
    expect(guide.suivre('heros-discrets')).toBe(true);
    const lampe = { viser: vi.fn() };
    const avecLampe = creerVisiteGuidee(document, { lampe, reduit: true });
    avecLampe.suivre('heros-discrets');
    await vi.runAllTimersAsync();
    expect(lampe.viser).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
