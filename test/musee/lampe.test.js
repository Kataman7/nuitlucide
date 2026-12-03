// @vitest-environment happy-dom
// La lampe du visiteur (www/lampe.js) : suivi, réveil, oubli, clavier, plein feu.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerLampe, distanceAuRect, DUREE_REVEIL_MS, LISSAGE, mouvementReduit } from '../../www/lampe.js';

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

function scene({ reduit = true } = {}) {
  document.body.innerHTML = `
    <section id="zone">
      <article id="a" data-reveil="oeuvre-a" tabindex="0">A</article>
      <article id="b" data-reveil="oeuvre-b" data-etat="reveille">B</article>
      <button id="hors">hors</button>
    </section>`;
  const zone = document.getElementById('zone');
  zone.getBoundingClientRect = () => rect(0, 0, 1000, 600);
  document.getElementById('a').getBoundingClientRect = () => rect(100, 100, 200, 100);
  document.getElementById('b').getBoundingClientRect = () => rect(700, 100, 200, 100);
  document.getElementById('hors').getBoundingClientRect = () => rect(500, 500, 10, 10);
  let t = 0;
  const file = [];
  const lampe = creerLampe(zone, { reduit, rayon: 100, maintenant: () => t, planifier: (f) => file.push(f) });
  const images = (n = 1) => {
    for (let i = 0; i < n; i += 1) file.splice(0).forEach((f) => f());
  };
  return { zone, lampe, images, avancer: (ms) => { t += ms; }, file };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('distanceAuRect', () => {
  it('vaut 0 dedans et la distance au bord dehors', () => {
    const r = rect(0, 0, 10, 10);
    expect(distanceAuRect(5, 5, r)).toBe(0);
    expect(distanceAuRect(13, 14, r)).toBe(5);
    expect(distanceAuRect(-3, 5, r)).toBe(3);
  });
});

describe('mouvementReduit', () => {
  it('lit la préférence du système, faux sans matchMedia', () => {
    expect(mouvementReduit({ matchMedia: () => ({ matches: true }) })).toBe(true);
    expect(mouvementReduit({ matchMedia: () => ({ matches: false }) })).toBe(false);
    expect(mouvementReduit({})).toBe(false);
  });
});

describe('creerLampe', () => {
  it('endort les œuvres au départ et garde les réveillées', () => {
    const { zone } = scene();
    expect(zone.dataset.lampe).toBe('eteinte');
    expect(document.getElementById('a').dataset.etat).toBe('endormi');
    expect(document.getElementById('b').dataset.etat).toBe('reveille');
  });

  it('éclaire, puis réveille une œuvre restée dans la lumière, et émet souvenir-reveille', () => {
    const { zone, lampe, images, avancer } = scene();
    const recus = [];
    zone.addEventListener('souvenir-reveille', (e) => recus.push(e.detail.id));
    lampe.viser(200, 150);
    images();
    expect(zone.dataset.lampe).toBe('allumee');
    expect(zone.style.getPropertyValue('--lx')).toBe('200px');
    expect(zone.style.getPropertyValue('--ly')).toBe('150px');
    expect(document.getElementById('a').dataset.etat).toBe('eclaire');
    avancer(DUREE_REVEIL_MS);
    images();
    expect(document.getElementById('a').dataset.etat).toBe('reveille');
    expect(recus).toEqual(['oeuvre-a']);
  });

  it('rendort une œuvre quittée avant son réveil', () => {
    const { lampe, images, avancer } = scene();
    lampe.viser(200, 150);
    images();
    avancer(500);
    lampe.viser(600, 400);
    images();
    expect(document.getElementById('a').dataset.etat).toBe('endormi');
  });

  it('lisse le mouvement de la lampe quand le mouvement n’est pas réduit', () => {
    const { lampe, images, file } = scene({ reduit: false });
    const depart = lampe.position.x;
    lampe.viser(depart + 100, lampe.position.y);
    images();
    expect(lampe.position.x).toBeCloseTo(depart + 100 * LISSAGE);
    expect(file.length).toBe(1);
    images(80);
    expect(lampe.position.x).toBe(depart + 100);
    expect(file.length).toBe(0);
  });

  it('suit le pointeur et s’éteint quand il sort', () => {
    const { zone, lampe, images } = scene();
    zone.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 120 }));
    images();
    expect(lampe.position).toEqual({ x: 150, y: 120, allumee: true });
    zone.dispatchEvent(new PointerEvent('pointerleave'));
    images();
    expect(zone.dataset.lampe).toBe('eteinte');
    expect(document.getElementById('a').dataset.etat).toBe('endormi');
  });

  it('suit le focus clavier et garde éclairée l’œuvre qui a le focus', () => {
    const { zone, lampe, images, avancer } = scene();
    const a = document.getElementById('a');
    a.focus();
    images();
    expect(lampe.position).toEqual({ x: 200, y: 150, allumee: true });
    expect(a.dataset.etat).toBe('eclaire');
    document.getElementById('hors').focus();
    images();
    expect(a.dataset.etat).toBe('endormi');
    a.focus();
    images();
    avancer(DUREE_REVEIL_MS);
    images();
    expect(a.dataset.etat).toBe('reveille');
    expect(zone.dataset.lampe).toBe('allumee');
  });

  it('tout éclairer réveille tout, et le plein feu survit à l’extinction', () => {
    const { zone, lampe, images } = scene();
    const recus = [];
    zone.addEventListener('souvenir-reveille', (e) => recus.push(e.detail.id));
    lampe.toutEclairer();
    expect(zone.dataset.lampe).toBe('plein-feu');
    expect(document.getElementById('a').dataset.etat).toBe('reveille');
    expect(recus).toEqual(['oeuvre-a']);
    lampe.viser(10, 10);
    lampe.eteindre();
    images();
    expect(zone.dataset.lampe).toBe('plein-feu');
  });

  it('signale chaque déplacement de la lampe', () => {
    document.body.innerHTML = '<div id="z"></div>';
    const z = document.getElementById('z');
    z.getBoundingClientRect = () => rect(0, 0, 100, 100);
    const file = [];
    const surDeplacement = vi.fn();
    const lampe = creerLampe(z, { reduit: true, planifier: (f) => file.push(f), surDeplacement });
    lampe.viser(30, 40);
    file.splice(0).forEach((f) => f());
    expect(surDeplacement).toHaveBeenCalledWith(30, 40, true);
  });

  it('se détache de la page', () => {
    const { zone, lampe, file } = scene();
    lampe.detruire();
    zone.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 120 }));
    expect(file.length).toBe(0);
    expect(zone.dataset.lampe).toBe('eteinte');
  });

  it('utilise l’horloge et requestAnimationFrame du navigateur par défaut', () => {
    document.body.innerHTML = '<div id="z"><p data-reveil="x">x</p></div>';
    const raf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const lampe = creerLampe(document.getElementById('z'));
    lampe.viser(1, 1);
    lampe.viser(2, 2);
    expect(raf).toHaveBeenCalledTimes(1);
    raf.mock.calls[0][0]();
    expect(raf).toHaveBeenCalledTimes(2);
  });
});
