// La disposition du musée en 3D (src/data/disposition.js, champ `disposition` de salles.json).
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { chevauchent, dansSalle, emprise, verifierDisposition } from '../../src/data/disposition.js';
import { createLogger } from '../../src/logs/logger.js';

const musee = chargerMusee();
const copie = () => structuredClone({ salles: musee.salles, oeuvres: musee.oeuvres });
const salle = (m, id) => m.salles.find((s) => s.id === id);

describe('la disposition du musée', () => {
  it('se tient : portes réciproques, aucun chevauchement, chaque œuvre posée une fois, 20 lucioles', () => {
    expect(verifierDisposition(musee.salles, musee.oeuvres)).toEqual([]);
  });

  it('forme un grand musée : hall au centre, galerie au nord, plus de 100 m de l’entrée au fond', () => {
    const hall = salle(musee, 'hall').disposition;
    expect(hall.centre).toEqual([0, 0]);
    expect(hall.portes.some((p) => p.vers === 'entree' && p.mur === 'sud')).toBe(true);
    const zMin = Math.min(...musee.salles.map((s) => emprise(s.disposition)[2]));
    expect(emprise(hall)[3] - zMin).toBeGreaterThan(100);
    expect(salle(musee, 'galerie').type).toBe('couloir');
  });

  it('pose un objet 3D décrit pour chaque œuvre, et les bornes du guide, de la machine et du labo', () => {
    for (const o of musee.oeuvres) expect(o.objet3d.length, o.id).toBeGreaterThan(30);
    const bornes = musee.salles.flatMap((s) => s.disposition.bornes.map((b) => b.type));
    for (const t of ['guide', 'machine', 'labo', 'plan', 'horloge', 'cartes-editions']) expect(bornes).toContain(t);
  });

  it('calcule les emprises et les chevauchements', () => {
    const a = { centre: [0, 0], taille: [10, 10] };
    expect(emprise(a)).toEqual([-5, 5, -5, 5]);
    expect(chevauchent(a, { centre: [10, 0], taille: [10, 10] })).toBe(false);
    expect(chevauchent(a, { centre: [9, 0], taille: [10, 10] })).toBe(true);
    expect(dansSalle([5, -5], [10, 10])).toBe(true);
    expect(dansSalle([5.1, 0], [10, 10])).toBe(false);
  });

  it('ne vérifie rien quand aucune salle n’est disposée', () => {
    const m = copie();
    for (const s of m.salles) delete s.disposition;
    expect(verifierDisposition(m.salles, m.oeuvres)).toEqual([]);
  });

  it('signale chaque défaut', () => {
    const m = copie();
    delete salle(m, 'labo').disposition;
    const sante = salle(m, 'sante').disposition;
    sante.portes.push({ vers: 'grenier', mur: 'plafond' }, { vers: 'climat', mur: 'nord', largeur: 2 });
    sante.oeuvres[0].support = 'étagère';
    sante.oeuvres[0].orientation = 400;
    sante.oeuvres[1].position = [50, 0];
    sante.oeuvres[2].y = 99;
    sante.oeuvres.push({ id: 'inconnue', position: [0, 0], orientation: 0, support: 'socle' }, { ...salle(m, 'climat').disposition.oeuvres[0] });
    sante.lucioles[0].position = [0, -1, 0];
    sante.lucioles.push({ annee: 2007, position: [0, 1, 0] });
    sante.bornes.push({ type: 'fontaine', position: [99, 0] });
    sante.ambiance = { mur: 'gris' };
    salle(m, 'climat').disposition.centre = [-16, -24];
    salle(m, 'espace').disposition.taille = 'grande';
    const p = verifierDisposition(m.salles, m.oeuvres).join('\n');
    for (const attendu of ['n’ont pas de disposition', '« grenier » inconnue', 'mur « plafond »', 'porte sans largeur', 'support « étagère »', 'orientation', 'hors de la salle', 'plus haut que le plafond', 'œuvre inconnue', 'posée 2 fois', 'luciole', 'borne « fontaine »', 'borne fontaine hors', 'ambiance incomplète', 'se chevauchent', 'centre, taille ou hauteur', 'porte sans retour', 'une luciole par édition']) {
      expect(p).toContain(attendu);
    }
  });

  it('signale une œuvre posée dans une autre salle que la sienne', () => {
    const m = copie();
    const [o] = salle(m, 'sante').disposition.oeuvres.splice(0, 1);
    salle(m, 'climat').disposition.oeuvres.push(o);
    expect(verifierDisposition(m.salles, m.oeuvres).join()).toContain(`posée dans climat au lieu de sante`);
  });

  it('est servie avec les éditions par /api/musee', async () => {
    const res = await request(createApp({ logger: createLogger() })).get('/api/musee');
    expect(res.body.salles.find((s) => s.id === 'hall').disposition.taille).toEqual([28, 28]);
    expect(res.body.editions).toHaveLength(20);
    expect(res.body.oeuvres[0].objet3d).toBeTruthy();
  });
});
