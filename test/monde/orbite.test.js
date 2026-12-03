// Tests de www/musee/monde/orbite.js : l'horloge du ciel (lever de soleil, rotation, guérison, événements rares).
import { describe, expect, it } from 'vitest';
import {
  aleaCrypto,
  angleNormalise,
  creerEvenements,
  creerOrbite,
  directionSoleil,
  directionTerre,
  enveloppe,
  guerison,
  lueurLever,
  PERIODE,
  PHASE_CALME,
  rapprocher,
  RAYON_TERRE,
  soleilParLaBaie,
  visibiliteSoleil,
} from '../../www/musee/monde/orbite.js';

const DEG = Math.PI / 180;
const norme = (v) => Math.hypot(...v);
const angleEntre = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norme(a) * norme(b))));

describe('angleNormalise', () => {
  it('ramène tout angle dans ]−π, π]', () => {
    expect(angleNormalise(0)).toBe(0);
    expect(angleNormalise(Math.PI)).toBeCloseTo(Math.PI);
    expect(angleNormalise(-Math.PI)).toBeCloseTo(Math.PI);
    expect(angleNormalise(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(angleNormalise(2 * Math.PI + 0.5)).toBeCloseTo(0.5);
    expect(angleNormalise(-2 * Math.PI - 0.5)).toBeCloseTo(-0.5);
  });
});

describe('directions', () => {
  it('la Terre est au nord, sous l’horizon de la baie', () => {
    const t = directionTerre();
    expect(norme(t)).toBeCloseTo(1);
    expect(t[1]).toBeLessThan(0);
    expect(t[2]).toBeLessThan(0);
  });
  it('à la phase 0, le Soleil est pile derrière la Terre ; il s’en écarte de theta', () => {
    const t = directionTerre();
    expect(angleEntre(directionSoleil(0), t)).toBeCloseTo(0);
    expect(angleEntre(directionSoleil(0.7), t)).toBeCloseTo(0.7);
    expect(norme(directionSoleil(2.1))).toBeCloseTo(1);
  });
  it('le Soleil monte au-dessus du limbe quand theta grandit', () => {
    expect(directionSoleil(RAYON_TERRE + 0.1)[1]).toBeGreaterThan(directionSoleil(RAYON_TERRE)[1]);
  });
});

describe('visibilité et lueur', () => {
  it('le Soleil est caché derrière la Terre, puis entièrement levé', () => {
    expect(visibiliteSoleil(0)).toBe(0);
    expect(visibiliteSoleil(RAYON_TERRE - 2 * DEG)).toBe(0);
    expect(visibiliteSoleil(RAYON_TERRE)).toBeCloseTo(0.5);
    expect(visibiliteSoleil(RAYON_TERRE + 2 * DEG)).toBe(1);
    expect(visibiliteSoleil(Math.PI)).toBe(1);
  });
  it('la lueur du limbe culmine au lever et s’éteint loin de lui', () => {
    expect(lueurLever(RAYON_TERRE)).toBeCloseTo(1);
    expect(lueurLever(-RAYON_TERRE)).toBeCloseTo(1);
    expect(lueurLever(Math.PI)).toBeLessThan(0.01);
  });
  it('le Soleil entre par la vitre juste après le lever, pas quand il est derrière la station', () => {
    expect(soleilParLaBaie(RAYON_TERRE + 5 * DEG)).toBeGreaterThan(0.9);
    expect(soleilParLaBaie(0)).toBe(0);
    expect(soleilParLaBaie(Math.PI)).toBe(0);
    // très haut dans le ciel : il quitte la vitre
    expect(soleilParLaBaie(RAYON_TERRE + 75 * DEG)).toBe(0);
  });
});

describe('creerOrbite', () => {
  it('fait un tour en une période, et la Terre tourne six fois moins vite', () => {
    const o = creerOrbite({ theta: 0 });
    for (let i = 0; i < 100; i++) o.maj(PERIODE / 400);
    expect(o.etat.theta).toBeCloseTo(Math.PI / 2);
    expect(o.etat.rotation).toBeCloseTo(Math.PI / 12);
  });
  it('recale le prochain lever à quelques secondes', () => {
    const o = creerOrbite({ theta: 2 });
    o.recaler(8);
    expect(o.avantLever()).toBeCloseTo(8);
    expect(o.etat.visible).toBe(0);
    o.maj(8.5);
    expect(o.etat.visible).toBeGreaterThan(0.5);
    expect(o.etat.lueur).toBeGreaterThan(0.9);
  });
  it('donne le temps avant le prochain lever, même juste après un lever', () => {
    const o = creerOrbite({ theta: RAYON_TERRE + 0.01 });
    expect(o.avantLever()).toBeGreaterThan(PERIODE * 0.9);
  });
  it('en mouvement réduit, le ciel reste figé juste après le lever', () => {
    const o = creerOrbite({ calme: true });
    expect(o.etat.theta).toBe(PHASE_CALME);
    o.maj(30);
    o.recaler(5);
    expect(o.etat.theta).toBe(PHASE_CALME);
    expect(o.etat.visible).toBe(1);
    expect(o.etat.rotation).toBe(0);
  });
  it('n’alloue rien à chaque image : le même tableau du Soleil est mis à jour', () => {
    const o = creerOrbite();
    const s = o.etat.soleil;
    o.maj(1);
    expect(o.etat.soleil).toBe(s);
  });
});

describe('guérison', () => {
  it('commence en partie guérie et monte avec les souvenirs réveillés', () => {
    expect(guerison(0)).toBeCloseTo(0.3);
    expect(guerison(20)).toBeCloseTo(0.65);
    expect(guerison(40)).toBe(1);
    expect(guerison(80)).toBe(1);
    expect(guerison(-3)).toBeCloseTo(0.3);
    expect(guerison(5, 0)).toBeCloseTo(0.3);
  });
  it('rapprocher avance sans dépasser la cible', () => {
    expect(rapprocher(0, 1, 1, 0.1)).toBeCloseTo(0.1);
    expect(rapprocher(0.95, 1, 1, 0.1)).toBe(1);
    expect(rapprocher(1, 0, 2, 0.1)).toBeCloseTo(0.8);
  });
});

describe('aleaCrypto', () => {
  it('rend des nombres dans [0, 1[ depuis getRandomValues', () => {
    const faux = { getRandomValues: (t) => ((t[0] = 2147483648), t) };
    expect(aleaCrypto(faux)()).toBe(0.5);
    const vrai = aleaCrypto();
    for (let i = 0; i < 20; i++) {
      const x = vrai();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('creerEvenements', () => {
  const suite = (valeurs) => {
    let i = 0;
    return () => valeurs[i++ % valeurs.length];
  };

  it('attend, puis lance un événement, le joue jusqu’au bout et en reprogramme un autre', () => {
    const ev = creerEvenements({ alea: suite([0, 0.2]), attente: [100, 200] });
    expect(ev.avant).toBe(100);
    expect(ev.maj(99)).toBeNull();
    const e = ev.maj(2);
    expect(e.nom).toBe('aurore');
    ev.maj(35);
    expect(ev.courant.progres).toBeCloseTo(35 / 70);
    expect(ev.maj(40)).toBeNull();
    expect(ev.courant).toBeNull();
    expect(ev.avant).toBe(100);
  });
  it('tire un vaisseau ou une aurore', () => {
    const ev = creerEvenements({ alea: suite([0, 0.8]), attente: [1, 1] });
    expect(ev.maj(2).nom).toBe('vaisseau');
  });
  it('en mouvement réduit, aucun vaisseau ne traverse l’écran', () => {
    const ev = creerEvenements({ alea: suite([0, 0.2]), attente: [1, 1], calme: true });
    expect(ev.maj(2).nom).toBe('aurore');
  });
  it('un événement attend son moment, puis on rechoisit au bout d’une minute', () => {
    let ok = false;
    const ev = creerEvenements({ alea: suite([0]), attente: [10, 10], propice: () => ok });
    expect(ev.maj(11)).toBeNull();
    expect(ev.maj(30)).toBeNull();
    expect(ev.maj(40)).toBeNull();
    expect(ev.avant).toBe(10);
    ok = true;
    expect(ev.maj(11).nom).toBe('aurore');
  });
  it('declencher lance tout de suite un événement connu', () => {
    const ev = creerEvenements({ alea: suite([0.5]) });
    expect(ev.declencher('vaisseau').nom).toBe('vaisseau');
    expect(ev.declencher('ovni')).toBeNull();
  });
});

describe('enveloppe', () => {
  it('monte, tient, redescend, sans rien hors de [0, 1]', () => {
    expect(enveloppe(0)).toBe(0);
    expect(enveloppe(1)).toBe(0);
    expect(enveloppe(0.5)).toBe(1);
    expect(enveloppe(0.1)).toBeGreaterThan(0);
    expect(enveloppe(0.1)).toBeLessThan(1);
    expect(enveloppe(0.9)).toBeLessThan(1);
  });
});
