// Les visites guidées (src/data/visites.json et .js) : la visite express du jury, puis 5
// parcours thématiques ; des étapes qui existent (œuvres ou salles), une phrase du gardien
// avant chacune. /api/musee les sert à la 3D.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { lireVisites, TRANSITION_MAX, verifierVisites } from '../../src/data/visites.js';
import { createLogger } from '../../src/logs/logger.js';

const musee = chargerMusee();
const visites = lireVisites();

describe('les visites guidées', () => {
  it('se tiennent : la visite du jury puis 5 parcours, des étapes qui existent, une transition avant chacune', () => {
    expect(verifierVisites(visites, musee.oeuvres, musee.salles)).toEqual([]);
    expect(visites.map((v) => v.titre)).toEqual(['La visite express du jury', 'Soigner le monde', 'Réparer la planète', 'Les héros discrets', 'Aller plus loin', 'Apprendre ensemble']);
  });

  it('mènent le jury aux trois phares du hall, à une œuvre suspendue, aux vingt ans et à la baie', () => {
    const jury = visites[0].etapes.map((e) => e.oeuvre ?? e.salle);
    expect(jury).toEqual(['tuile-mer-2034', 'atelier-vaccins-2031', 'courbe-redescend-2033', 'filet-orbital-2043', 'nuit-info', 'baie']);
  });

  it('font voir au moins 35 œuvres différentes du musée', () => {
    const vues = new Set(visites.flatMap((v) => v.etapes.map((e) => e.oeuvre).filter(Boolean)));
    expect(vues.size).toBeGreaterThanOrEqual(35);
  });

  it('signalent chaque défaut', () => {
    const casse = structuredClone(visites.slice(1, 3));
    casse[1].id = casse[0].id;
    casse[0].titre = '';
    casse[0].etapes = casse[0].etapes.slice(0, 2);
    casse[0].etapes.push(
      { oeuvre: 'inconnue', transition: 'x'.repeat(TRANSITION_MAX + 1) },
      { ...casse[0].etapes[0] },
      { salle: 'grenier', transition: 'T' },
      { salle: 'baie', oeuvre: 'tuile-mer-2034', transition: 'T' },
    );
    const p = verifierVisites([...casse, { id: 'Mauvais Id' }], musee.oeuvres, musee.salles).join('\n');
    for (const attendu of ['id en double', 'titre ou chapeau', 'étape « inconnue » inconnue', 'étape « grenier » inconnue', 'pas les deux', 'trop longue', 'vue deux fois', 'id invalide', '0 étapes']) {
      expect(p).toContain(attendu);
    }
    expect(verifierVisites([{ ...visites[1], etapes: visites[1].etapes.slice(0, 5) }], musee.oeuvres).join()).toContain('5 étapes');
    expect(verifierVisites(undefined, [])).toEqual([]);
  });

  it('sont servies à la 3D par /api/musee', async () => {
    const res = await request(createApp({ logger: createLogger() })).get('/api/musee');
    expect(res.body.visites.map((v) => v.id)).toEqual(visites.map((v) => v.id));
    expect(res.body.visites[0].etapes.at(-1)).toEqual({ salle: 'baie', transition: visites[0].etapes.at(-1).transition });
  });
});
