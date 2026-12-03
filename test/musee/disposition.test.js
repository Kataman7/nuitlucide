// La disposition du musée en 3D (src/data/disposition.js), vérifiée sur un petit musée fictif :
// les vraies données de salles.json ne la portent pas encore (le plan suit celui du moteur 3D).
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { chevauchent, dansSalle, emprise, verifierDisposition } from '../../src/data/disposition.js';
import { createLogger } from '../../src/logs/logger.js';

const ambiance = { matiere: 'calcaire', mur: '#8a8174', sol: '#b3a690', lune: 0.5, lampe: '#ffd49a' };
const lucioles = (debut, n) => Array.from({ length: n }, (_, k) => ({ annee: debut + k, position: [k * 0.5 - 4, 0.3, -5] }));

// Un hall et deux salles au nord, reliés par des portes réciproques.
function petitMusee() {
  const salles = [
    { id: 'hall', disposition: { centre: [0, 0], taille: [14, 18], hauteur: 6.5, portes: [{ vers: 'entree', mur: 'sud', decalage: 0, largeur: 3 }, { vers: 'a', mur: 'nord', decalage: -4, largeur: 3 }, { vers: 'b', mur: 'nord', decalage: 4, largeur: 3 }], oeuvres: [], lucioles: lucioles(2007, 10), bornes: [{ type: 'plan', position: [0, 6], orientation: 0 }], ambiance } },
    { id: 'a', disposition: { centre: [-4, -15], taille: [8, 12], hauteur: 5, portes: [{ vers: 'hall', mur: 'sud', decalage: 0, largeur: 3 }], oeuvres: [{ id: 'o1', position: [0, -4], orientation: 0, support: 'socle' }], lucioles: lucioles(2017, 5), bornes: [], ambiance } },
    { id: 'b', disposition: { centre: [4, -15], taille: [8, 12], hauteur: 5, portes: [{ vers: 'hall', mur: 'sud', decalage: 0, largeur: 3 }], oeuvres: [{ id: 'o2', position: [3.85, 0], orientation: 270, support: 'mur', y: 1.6 }], lucioles: lucioles(2022, 5), bornes: [], ambiance } },
  ];
  const oeuvres = [{ id: 'o1', salle: 'a' }, { id: 'o2', salle: 'b' }];
  return { salles, oeuvres };
}
const salle = (m, id) => m.salles.find((s) => s.id === id);

describe('la disposition du musée', () => {
  it('se tient : portes réciproques, aucun chevauchement, chaque œuvre posée une fois, 20 lucioles', () => {
    const m = petitMusee();
    expect(verifierDisposition(m.salles, m.oeuvres)).toEqual([]);
  });

  it('n’est pas encore portée par les vraies données, qui restent valides', () => {
    const musee = chargerMusee();
    expect(musee.salles.some((s) => s.disposition)).toBe(false);
    expect(verifierDisposition(musee.salles, musee.oeuvres)).toEqual([]);
  });

  it('calcule les emprises et les chevauchements', () => {
    const a = { centre: [0, 0], taille: [10, 10] };
    expect(emprise(a)).toEqual([-5, 5, -5, 5]);
    expect(chevauchent(a, { centre: [10, 0], taille: [10, 10] })).toBe(false);
    expect(chevauchent(a, { centre: [9, 0], taille: [10, 10] })).toBe(true);
    expect(dansSalle([5, -5], [10, 10])).toBe(true);
    expect(dansSalle([5.1, 0], [10, 10])).toBe(false);
  });

  it('signale chaque défaut', () => {
    const m = petitMusee();
    m.salles.push({ id: 'c' });
    const a = salle(m, 'a').disposition;
    a.portes.push({ vers: 'grenier', mur: 'plafond' }, { vers: 'b', mur: 'est', largeur: 2 });
    a.oeuvres[0].support = 'étagère';
    a.oeuvres[0].orientation = 400;
    a.oeuvres.push({ id: 'inconnue', position: [50, 0], orientation: 0, support: 'socle', y: 99 }, { ...salle(m, 'b').disposition.oeuvres[0] });
    a.lucioles[0].position = [0, -1, 0];
    a.lucioles.push({ annee: 2007, position: [0, 1, 0] });
    a.bornes.push({ type: 'fontaine', position: [99, 0] });
    a.ambiance = { mur: 'gris' };
    salle(m, 'b').disposition.centre = [-4, -15];
    salle(m, 'hall').disposition.taille = 'grande';
    const p = verifierDisposition(m.salles, m.oeuvres).join('\n');
    for (const attendu of ['n’ont pas de disposition', '« grenier » inconnue', 'mur « plafond »', 'porte sans largeur', 'support « étagère »', 'orientation', 'hors de la salle', 'plus haut que le plafond', 'œuvre inconnue', 'posée 2 fois', 'luciole', 'borne « fontaine »', 'borne fontaine hors', 'ambiance incomplète', 'se chevauchent', 'centre, taille ou hauteur', 'porte sans retour', 'une luciole par édition']) {
      expect(p).toContain(attendu);
    }
  });

  it('signale une œuvre posée dans une autre salle que la sienne', () => {
    const m = petitMusee();
    const [o] = salle(m, 'a').disposition.oeuvres.splice(0, 1);
    salle(m, 'b').disposition.oeuvres.push(o);
    expect(verifierDisposition(m.salles, m.oeuvres).join()).toContain('posée dans b au lieu de a');
  });

  it('sert les éditions et les objets 3D par /api/musee', async () => {
    const res = await request(createApp({ logger: createLogger() })).get('/api/musee');
    expect(res.body.editions).toHaveLength(20);
    expect(res.body.oeuvres[0].objet3d).toBeTruthy();
    expect(res.body.salles.map((s) => s.id)).not.toContain('galerie');
  });
});
