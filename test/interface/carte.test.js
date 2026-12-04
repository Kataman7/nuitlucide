// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bornes,
  cadrer,
  couleursDe,
  dessinerPlan,
  FONDU_MS,
  lireLucioles,
  monterCarte,
  pointEntree,
  RECUL,
  rectEcran,
  angleEcran,
  versEcran,
  versMonde,
  zonesDuPlan,
} from '../../www/musee/interface/carte.js';
import { GALERIE } from '../../www/musee/moteur/plan.js';
import { creerSuivi } from '../../www/musee/interface/suivi.js';

const ouest = { id: 'sante', nom: 'Santé', x0: -17, x1: -3, z0: -21, z1: -10, porte: { x: -3, z: -15.5, axe: 'z' } };
const est = { id: 'espace', nom: 'Espace', x0: 3, x1: 17, z0: -21, z1: -10, porte: { x: 3, z: -15.5, axe: 'z' } };
const nord = { id: 'nuit-info', nom: '20 ans', x0: -8, x1: 8, z0: -73, z1: -57, porte: { x: 0, z: -57, axe: 'x' } };
const plan = {
  places: [ouest, est, nord],
  phares: ['p1'],
  exposition: [{ salle: ouest, oeuvres: [{ id: 'a' }, { id: 'b' }] }],
  lucioles: [
    { annee: 2007, position: [-16, 1, -20] },
    { annee: 2008, position: [16, 1, -11] },
  ],
};
const memoire = (depart = {}) => {
  const m = new Map(Object.entries(depart));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
// une toile 2D qui note ce qu'on lui demande
const toile2d = () => {
  const appels = [];
  const c = { appels, measureText: (t) => ({ width: t.length * 6 }) };
  for (const m of ['setTransform', 'fillRect', 'strokeRect', 'fillText', 'beginPath', 'arc', 'fill', 'moveTo', 'closePath']) {
    c[m] = (...a) => appels.push([m, ...a]);
  }
  return c;
};
const couleurs = { fond: '#0b0f18', sombre: '#06080d', salle: '#121826', filet: '#2b3549', brume: '#8d98ac', lune: '#d9dfe8', lampe: '#ffd49a', luciole: '#d3f06a', police: 'sans-serif' };

describe('le plan du musée : géométrie', () => {
  it('pose le hall, la galerie et les salles', () => {
    const z = zonesDuPlan(plan);
    expect(z.map((v) => v.id)).toEqual(['hall', 'galerie', 'sante', 'espace', 'nuit-info']);
    expect(zonesDuPlan(null)).toHaveLength(2);
  });

  it('entre dans une salle juste après sa porte, face au fond', () => {
    const o = pointEntree(ouest);
    expect(o.x).toBeCloseTo(-3 - RECUL);
    expect(o.z).toBe(-15.5);
    // regard vers l'ouest : (-sin cap, -cos cap) = (-1, 0)
    expect(-Math.sin(o.yaw)).toBeCloseTo(-1);
    const e = pointEntree(est);
    expect(-Math.sin(e.yaw)).toBeCloseTo(1);
    const n = pointEntree(nord);
    expect(n.z).toBeCloseTo(-57 - RECUL);
    expect(-Math.cos(n.yaw)).toBeCloseTo(-1);
    expect(pointEntree({ id: 'hall' }).z).toBe(7.2);
    expect(pointEntree({ id: 'galerie' }).z).toBe(GALERIE.z1 - 2);
    expect(pointEntree({ id: 'x', x0: 0, x1: 2, z0: 0, z1: 4 })).toEqual({ x: 1, z: 2, yaw: 0 });
  });

  it('couche le plan, nord à droite, et revient au monde sans erreur', () => {
    const b = bornes(zonesDuPlan(plan));
    expect(b).toEqual({ x0: -17, x1: 17, z0: -73, z1: 9 });
    const c = cadrer(b, 820, 340, 10);
    const [u0] = versEcran(c, 0, 9);
    const [u1] = versEcran(c, 0, -73);
    expect(u1).toBeGreaterThan(u0);
    const [, vOuest] = versEcran(c, -17, 0);
    const [, vEst] = versEcran(c, 17, 0);
    expect(vEst).toBeGreaterThan(vOuest);
    const [x, z] = versMonde(c, ...versEcran(c, -8, -15));
    expect(x).toBeCloseTo(-8);
    expect(z).toBeCloseTo(-15);
  });

  it('sur une toile haute, garde le nord en haut', () => {
    const b = bornes(zonesDuPlan(plan));
    const c = cadrer(b, 340, 700, 10);
    expect(c.couche).toBe(false);
    const [, vSud] = versEcran(c, 0, 9);
    const [, vNord] = versEcran(c, 0, -73);
    expect(vNord).toBeLessThan(vSud);
    const [x, z] = versMonde(c, ...versEcran(c, -8, -15));
    expect(x).toBeCloseTo(-8);
    expect(z).toBeCloseTo(-15);
    const [rx, ry, rl, rh] = rectEcran(c, ouest);
    expect(rl / rh).toBeCloseTo(14 / 11);
    expect([rx, ry]).toEqual(versEcran(c, -17, -21));
    // regard vers le nord : vers le haut de la toile ; couchée, vers la droite
    expect(angleEcran(c, 0)).toBeCloseTo(-Math.PI / 2);
    expect(angleEcran(cadrer(b, 820, 340), 0)).toBeCloseTo(0);
    const [cx, cy, cl] = rectEcran(cadrer(b, 820, 340), ouest);
    expect(cl).toBeGreaterThan(0);
    expect(Number.isFinite(cx + cy)).toBe(true);
  });

  it('lit les lucioles retrouvées et les jetons de couleur', () => {
    expect([...lireLucioles(memoire({ 'nl-lucioles': '[2007,"2010"]' }))]).toEqual(['2007', '2010']);
    expect(lireLucioles(memoire({ 'nl-lucioles': '{x' })).size).toBe(0);
    expect(lireLucioles(memoire({ 'nl-lucioles': '{}' })).size).toBe(0);
    document.documentElement.style.setProperty('--lampe', '#ffd49a');
    expect(couleursDe(document).lampe).toBe('#ffd49a');
    expect(couleursDe(null).lampe).toBeNull();
  });
});

describe('le plan du musée : dessin', () => {
  it('dessine les salles, les comptes, les lucioles et le regard', () => {
    const c = toile2d();
    const cadre = dessinerPlan(c, {
      largeur: 820,
      hauteur: 340,
      dpr: 2,
      zones: zonesDuPlan(plan),
      visitees: new Set(['hall', 'sante']),
      zone: 'sante',
      compte: new Map([['sante', { total: 2, reveillees: 1 }]]),
      joueur: { x: -8, z: -15, cap: 0.4 },
      lucioles: [[-16, -20]],
      couleurs,
    });
    expect(cadre.s).toBeGreaterThan(0);
    const textes = c.appels.filter((a) => a[0] === 'fillText').map((a) => a[1]);
    expect(textes).toContain('Santé');
    expect(textes).toContain('1/2');
    expect(c.appels.filter((a) => a[0] === 'arc').length).toBe(3);
    expect(c.appels[0]).toEqual(['setTransform', 2, 0, 0, 2, 0, 0]);
  });

  it('raccourcit un nom trop long et se passe du visiteur', () => {
    const c = toile2d();
    const long = { ...est, nom: 'Un nom de salle beaucoup trop long pour la plaque' };
    dessinerPlan(c, { largeur: 820, hauteur: 340, zones: [long], visitees: new Set(), zone: null, compte: new Map(), joueur: null, couleurs });
    const t = c.appels.find((a) => a[0] === 'fillText')[1];
    expect(t.endsWith('…')).toBe(true);
    expect(c.appels.some((a) => a[0] === 'arc')).toBe(false);
  });
});

describe('le plan du musée : la fenêtre', () => {
  let ligne;
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = '<canvas id="scene"></canvas><div class="ligne"></div>';
    ligne = document.querySelector('.ligne');
  });
  const monter = (opts = {}) => {
    const suivi = creerSuivi({ doc: document, depart: { visitees: ['hall', 'sante'] } });
    suivi.maj(1, -8, -15, plan.places);
    const aller = vi.fn();
    const c = monterCarte({
      doc: document,
      conteneur: ligne,
      suivi,
      planDe: () => plan,
      joueur: () => ({ x: -8, z: -15, cap: 0 }),
      aller,
      stockage: memoire({ 'nl-lucioles': '["2007"]' }),
      minuterie: (fn) => fn(),
      ...opts,
    });
    const c2 = toile2d();
    c.dialogue.querySelector('canvas').getContext = () => c2;
    return { c, aller, suivi, c2 };
  };

  it('ne se monte pas sans suivi', () => {
    expect(monterCarte({ doc: document, conteneur: ligne })).toBeNull();
  });

  it('s’ouvre au bouton, liste les salles et les lucioles', () => {
    const { c } = monter();
    c.bouton.click();
    expect(c.ouvert).toBe(true);
    const boutons = [...c.dialogue.querySelectorAll('button[data-zone]')];
    const hall = boutons.find((b) => b.dataset.zone === 'hall');
    expect(hall.textContent).toContain('Le hall');
    expect(hall.disabled).toBe(false);
    expect(boutons.find((b) => b.dataset.zone === 'sante').textContent).toContain('tu es ici');
    expect(boutons.find((b) => b.dataset.zone === 'espace').disabled).toBe(true);
    expect(c.dialogue.querySelector('.nl-carte-lucioles').textContent).toBe('Lucioles retrouvées : 1 / 20');
    expect(c.ouvrir()).toBe(false);
  });

  it('emmène dans une salle visitée après un fondu, et rend la souris', () => {
    const canvas = document.querySelector('#scene');
    canvas.requestPointerLock = vi.fn(() => Promise.resolve());
    const { c, aller } = monter({ canvasJeu: canvas });
    c.ouvrir();
    c.dialogue.querySelector('button[data-zone="hall"]').click();
    expect(aller).toHaveBeenCalledWith({ x: 0, z: 7.2, yaw: 0 });
    expect(c.ouvert).toBe(false);
    expect(canvas.requestPointerLock).toHaveBeenCalled();
    // ni une salle pas encore vue, ni celle où l'on est
    expect(c.allerA('espace')).toBe(false);
    expect(c.allerA('sante')).toBe(false);
  });

  it('un clic sur la toile choisit la salle dessous', () => {
    const { c, aller } = monter({ calme: () => true });
    c.ouvrir();
    const toile = c.dialogue.querySelector('canvas');
    toile.getBoundingClientRect = () => ({ left: 0, top: 0 });
    // le hall au point (0, 5) du monde, ramené sur la toile
    const zones = zonesDuPlan(plan);
    const cadre = cadrer(bornes(zones), toile.clientWidth || 480, toile.clientHeight || 480);
    const [u, v] = versEcran(cadre, 0, 5);
    toile.dispatchEvent(new MouseEvent('click', { clientX: u, clientY: v, bubbles: true }));
    expect(aller).toHaveBeenCalledWith({ x: 0, z: 7.2, yaw: 0 });
    expect(FONDU_MS).toBeGreaterThan(0);
  });

  it('M ou le bouton Fermer referment ; les touches ne vont pas au jeu', () => {
    const { c } = monter({ tactile: true });
    const jeu = vi.fn();
    window.addEventListener('keydown', jeu);
    c.ouvrir();
    c.dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    expect(c.ouvert).toBe(true);
    c.dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', bubbles: true }));
    expect(c.ouvert).toBe(false);
    expect(jeu).not.toHaveBeenCalled();
    window.removeEventListener('keydown', jeu);
    c.basculer();
    c.dialogue.querySelector('[data-fermer]').click();
    expect(c.ouvert).toBe(false);
    expect(c.fermer()).toBe(false);
    expect(c.dessiner()).toBe(false);
    c.demonter();
    expect(document.querySelector('.nl-carte')).toBeNull();
  });

  it('redessine quand un souvenir se réveille, sans toile 2D se replie', () => {
    const { c, c2 } = monter();
    c.ouvrir();
    const avant = c2.appels.length;
    document.dispatchEvent(new CustomEvent('souvenir-reveille', { detail: { id: 'a' } }));
    expect(c2.appels.length).toBeGreaterThan(avant);
    expect(c.dialogue.querySelector('button[data-zone="sante"]').textContent).toContain('tu es ici');
    c.dialogue.querySelector('canvas').getContext = () => null;
    expect(c.dessiner()).toBe(false);
  });
});
