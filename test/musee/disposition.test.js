// Le contenu des salles (src/data/disposition.js) : places des œuvres, lucioles, bornes et
// ambiance, sans jamais toucher à la géométrie, qui appartient au moteur 3D.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { verifierDisposition } from '../../src/data/disposition.js';
import { createLogger } from '../../src/logs/logger.js';

const musee = chargerMusee();
const copie = () => structuredClone({ salles: musee.salles, oeuvres: musee.oeuvres });
const salle = (m, id) => m.salles.find((s) => s.id === id);
const lucioles = () => Array.from({ length: 20 }, (_, k) => ({ annee: 2007 + k, position: [k - 10, 0.4, -20] }));

describe('le contenu des salles', () => {
  it('se tient dans les vraies données', () => {
    expect(verifierDisposition(musee.salles, musee.oeuvres)).toEqual([]);
    expect(musee.salles.filter((s) => s.disposition).map((s) => s.id)).toEqual(['sante', 'climat', 'espace', 'savoir', 'entraide']);
  });

  it('refuse toute géométrie : elle appartient au moteur 3D', () => {
    const m = copie();
    Object.assign(salle(m, 'sante').disposition, { centre: [0, 0], taille: [28, 28], portes: [] });
    expect(verifierDisposition(m.salles, m.oeuvres).join()).toContain('centre, taille, portes appartiennent au moteur 3D');
  });

  it('signale chaque défaut des œuvres posées', () => {
    const m = copie();
    const d = salle(m, 'sante').disposition;
    d.oeuvres[0].support = 'étagère';
    d.oeuvres[0].orientation = 400;
    d.oeuvres[1].position = [30, 0];
    d.oeuvres[2].y = 99;
    d.oeuvres.push({ id: 'inconnue', position: [0, 0], orientation: 0, support: 'socle' }, { ...salle(m, 'climat').disposition.oeuvres[0] }, { ...d.oeuvres[3] });
    const p = verifierDisposition(m.salles, m.oeuvres).join('\n');
    for (const attendu of ['support « étagère »', 'orientation', 'hors de la salle', 'hauteur', 'œuvre inconnue', 'au lieu de climat', 'posée 2 fois']) expect(p).toContain(attendu);
  });

  it('vérifie les lucioles, les bornes et l’ambiance quand on les donne', () => {
    const m = copie();
    const d = salle(m, 'espace').disposition;
    d.lucioles = lucioles();
    d.bornes = [{ type: 'plan', position: [0, 0], orientation: 0 }];
    d.ambiance = { mur: '#4d4f57', sol: '#5a5c63', lune: 0.25 };
    expect(verifierDisposition(m.salles, m.oeuvres)).toEqual([]);
    d.lucioles.pop();
    d.lucioles.push({ annee: 2007, position: [0, -1] });
    d.bornes.push({ type: 'fontaine' });
    d.ambiance = { mur: 'gris' };
    const p = verifierDisposition(m.salles, m.oeuvres).join('\n');
    for (const attendu of ['une luciole par édition', 'position [x, y, z]', 'borne « fontaine »', 'borne fontaine sans position', 'ambiance incomplète']) expect(p).toContain(attendu);
  });

  it('compte une œuvre posée dans plusieurs salles en une seule passe', () => {
    const m = copie();
    const o = salle(m, 'climat').disposition.oeuvres[0];
    salle(m, 'espace').disposition.oeuvres.push({ ...o });
    salle(m, 'savoir').disposition.oeuvres.push({ ...o });
    expect(verifierDisposition(m.salles, m.oeuvres).join('\n')).toContain('posée 3 fois');
  });

  it('rend le rapport de vérification non modifiable', () => {
    expect(Object.isFrozen(verifierDisposition(musee.salles, musee.oeuvres))).toBe(true);
  });

  it('ne demande rien quand aucune salle n’a de contenu', () => {
    const m = copie();
    for (const s of m.salles) delete s.disposition;
    expect(verifierDisposition(m.salles, m.oeuvres)).toEqual([]);
  });

  it('sert les éditions et les objets 3D par /api/musee', async () => {
    const res = await request(createApp({ logger: createLogger() })).get('/api/musee');
    expect(res.body.editions).toHaveLength(20);
    expect(res.body.oeuvres[0].objet3d).toBeTruthy();
    expect(res.body.salles.find((s) => s.id === 'espace').disposition.oeuvres).toHaveLength(8);
  });
});
