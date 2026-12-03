// @vitest-environment happy-dom
// Les 20 lucioles (www/lucioles.js) et leur place dans la visite (src/musee/visite.js).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { FINAL, pasLucioles, placerLucioles, renderVisite } from '../../src/musee/visite.js';
import { CLE, creerLucioles, TOTAL } from '../../www/lucioles.js';

const musee = chargerMusee();
const editions = lireEditions();
const corps = renderVisite(musee, editions).match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

function monter() {
  document.body.innerHTML = corps;
  for (const l of document.querySelectorAll('[data-luciole]')) {
    l.getBoundingClientRect = () => ({ left: 100, top: 100, width: 44, height: 44 });
    l.scrollIntoView = vi.fn();
  }
  for (const c of document.querySelectorAll('.edition')) c.scrollIntoView = vi.fn();
}

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('placement des lucioles', () => {
  it('cache une luciole par édition, à une place fixe, dans les salles', () => {
    const salles = musee.salles.filter((s) => s.id !== 'hall' && s.type !== 'couloir');
    const places = placerLucioles(editions, salles);
    const html = Object.values(places).join('');
    expect(html.match(/data-luciole=/g)).toHaveLength(editions.length);
    expect(Object.values(places).filter(Boolean).length).toBeGreaterThan(5);
    expect(placerLucioles(editions, salles)).toEqual(places);
    expect(html).toContain('aria-label="Une luciole : la Nuit de l’Info 2007"');
  });

  it('visite toutes les salles, même quand leur nombre est pair', () => {
    expect([pasLucioles(9), pasLucioles(10), pasLucioles(12), pasLucioles(1)]).toEqual([4, 3, 5, 4]);
    const salles = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}` }));
    const places = placerLucioles(editions, salles);
    expect(Object.values(places).filter(Boolean)).toHaveLength(10);
  });

  it('prépare le final des fondateurs, caché au départ', () => {
    expect(FINAL).toContain('hidden');
    expect(FINAL).toContain('Pierre-Alain Muller');
    // Le récit du sujet se referme : retour en 2026, juste avant la 20e édition.
    expect(FINAL).toContain('Nous sommes le 3 décembre 2026, quelques minutes avant la 20<sup>e</sup> édition.');
    expect(corps).toContain('id="final"');
    expect(corps).toContain('/ 20 Nuits retrouvées');
  });
});

describe('attraper les lucioles', () => {
  it('révèle les lucioles proches de la lampe seulement', () => {
    monter();
    const l = creerLucioles(document);
    l.eclairer(110, 110);
    const toutes = document.querySelectorAll('[data-luciole]');
    expect([...toutes].every((x) => x.hasAttribute('data-visible'))).toBe(true);
    l.eclairer(900, 900);
    expect(document.querySelector('[data-visible]')).toBeNull();
    l.eclairer(110, 110, false);
    expect(document.querySelector('[data-visible]')).toBeNull();
  });

  it('une luciole attrapée ouvre sa carte, compte et s’annonce une fois', () => {
    monter();
    const l = creerLucioles(document);
    const luciole = document.querySelector('[data-luciole="2014"]');
    luciole.click();
    expect(luciole.hasAttribute('data-trouvee')).toBe(true);
    expect(document.getElementById('edition-2014').hasAttribute('data-trouvee')).toBe(true);
    expect(document.getElementById('edition-2014').scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(document.getElementById('nuits-nombre').textContent).toBe('1');
    expect(document.getElementById('annonce').textContent).toBe('Nuit 2014 retrouvée : 1 sur 20.');
    expect(l.trouver('2014')).toBe(false);
    expect(JSON.parse(localStorage.getItem(CLE))).toEqual(['2014']);
  });

  it('prévient une seule fois par luciole retrouvée, pour le jeton qu’elle rapporte', () => {
    monter();
    const surTrouvee = vi.fn();
    const l = creerLucioles(document, { surTrouvee });
    l.trouver(2014);
    l.trouver('2014');
    l.trouver(2015);
    expect(surTrouvee.mock.calls).toEqual([['2014'], ['2015']]);
  });

  it('les vingt réunies déclenchent le final de 16:39', () => {
    monter();
    const surFinal = vi.fn();
    const l = creerLucioles(document, { surFinal });
    for (const e of editions.slice(0, -1)) l.trouver(e.annee);
    const derniere = document.querySelector(`[data-luciole="${editions.at(-1).annee}"]`);
    derniere.click();
    expect(document.getElementById(`edition-${editions.at(-1).annee}`).scrollIntoView).not.toHaveBeenCalled();
    expect(l.trouvees).toBe(TOTAL);
    expect(document.getElementById('final').hidden).toBe(false);
    expect(document.activeElement.id).toBe('titre-final');
    expect(surFinal).toHaveBeenCalledTimes(1);
    l.terminer();
    expect(surFinal).toHaveBeenCalledTimes(1);
  });

  it('se souvient des lucioles trouvées, et du final, d’une visite à l’autre', () => {
    localStorage.setItem(CLE, JSON.stringify(editions.map((e) => e.annee)));
    monter();
    const surFinal = vi.fn();
    creerLucioles(document, { surFinal });
    expect(document.getElementById('nuits-nombre').textContent).toBe('20');
    expect(document.getElementById('final').hidden).toBe(false);
    expect(document.activeElement.id).not.toBe('titre-final');
    expect(surFinal).not.toHaveBeenCalled();
  });

  it('résiste à un stockage illisible ou bloqué', () => {
    localStorage.setItem(CLE, 'n’importe quoi');
    monter();
    expect(creerLucioles(document).trouvees).toBe(0);
    localStorage.setItem(CLE, '{"a":1}');
    expect(creerLucioles(document).trouvees).toBe(0);
    const bloque = { getItem: () => null, setItem: () => { throw new Error('bloqué'); } };
    const l = creerLucioles(document, { stockage: bloque });
    expect(l.trouver('2010')).toBe(true);
  });

  it('fonctionne sur une page sans compteur ni carte', () => {
    document.body.innerHTML = '<button data-luciole="2009"></button>';
    const l = creerLucioles(document);
    expect(l.trouver('2009')).toBe(true);
    l.terminer();
  });
});
