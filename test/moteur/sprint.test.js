import { describe, expect, it } from 'vitest';
import { boiteDuMur, deplacer } from '../../www/musee/moteur/collisions.js';
import { avancer, BORD_JOYSTICK, champDeVision, COURSE, creerEtat, FOV_COURSE, intention, MARCHE } from '../../www/musee/moteur/controles.js';

const courir = (etat, secondes, dt = 1 / 60) => {
  for (let t = 0; t < secondes; t += dt) avancer(etat, dt);
};

describe('le sprint', () => {
  it('court deux fois plus vite qu’on ne marche, et marche plus vite qu’avant', () => {
    expect(COURSE / MARCHE).toBeCloseTo(2, 5);
    expect(MARCHE).toBeGreaterThan(1.9);
  });

  it('Maj maintenue, joystick poussé au bord ou bouton « Courir » : trois façons de courir', () => {
    const e = creerEtat();
    e.actions.add('avant');
    expect(intention(e).courir).toBe(false);
    e.actions.add('courir');
    expect(intention(e).courir).toBe(true);
    const j = creerEtat();
    j.joystick = { x: 0, y: -0.5 };
    expect(intention(j).courir).toBe(false);
    j.joystick = { x: 0, y: -BORD_JOYSTICK };
    expect(intention(j).courir).toBe(true);
    const b = creerEtat();
    b.courirTactile = true;
    expect(intention(b).courir).toBe(true);
  });

  it('accélère en douceur, ralentit un peu plus vite, et atteint la vitesse de course', () => {
    const e = creerEtat();
    e.actions.add('avant');
    e.actions.add('courir');
    avancer(e, 1 / 60);
    // pas de démarrage sec : la première image reste loin de la pleine vitesse
    expect(-e.vz).toBeLessThan(COURSE * 0.15);
    courir(e, 2);
    expect(-e.vz).toBeCloseTo(COURSE, 2);
    // relâcher : l'arrêt est plus rapide que le départ, sans glissade
    e.actions.clear();
    courir(e, 0.25);
    expect(-e.vz).toBeLessThan(COURSE * 0.15);
  });

  it('l’élan élargit le champ de vision à la course, jamais avec le mouvement réduit', () => {
    const e = creerEtat();
    expect(champDeVision(70, e)).toBe(70);
    e.actions.add('avant');
    e.actions.add('courir');
    courir(e, 3);
    expect(e.elan).toBeGreaterThan(0.9);
    expect(champDeVision(70, e)).toBeGreaterThan(70 + FOV_COURSE * 0.9);
    expect(champDeVision(70, e, true)).toBe(70);
    // à la marche, pas d'élargissement
    e.actions.delete('courir');
    courir(e, 3);
    expect(e.elan).toBeLessThan(0.05);
  });

  it('les collisions tiennent à pleine course, même avec une image lente', () => {
    const mur = boiteDuMur({ x0: -5, z0: -2, x1: 5, z1: -2 }, 0.3);
    const p = { x: 0, z: 0 };
    // 2 s de course droit dans le mur, par images de 100 ms (la borne de dt)
    for (let i = 0; i < 20; i++) deplacer(p, 0, -COURSE * 0.1, 0.32, [mur]);
    expect(p.z).toBeGreaterThanOrEqual(mur.maxZ + 0.32 - 1e-9);
  });
});
