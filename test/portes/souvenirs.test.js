import { existsSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/logs/logger.js';
import { creerSouvenirs } from '../../src/mcp/souvenirs.js';
import { appMcp, dossierTemporaire } from './outils.js';

describe('compteur des réveils', () => {
  const oeuvre = { id: 'a', titre: 'A' };

  it('survit à un redémarrage', () => {
    const fichier = path.join(dossierTemporaire(), 'souvenirs.json');
    creerSouvenirs({ fichier }).reveiller(oeuvre);
    const apres = creerSouvenirs({ fichier });
    expect(apres.reveiller(oeuvre, { visiteur: 'v' })).toEqual({ deja: false, total: 2, reveils: 2 });
    expect(existsSync(fichier)).toBe(true);
    expect(apres.etat().plusReveilles).toEqual([{ id: 'a', titre: 'a', reveils: 2 }]);
  });

  it('ne compte qu’une fois la même œuvre par visiteur sur le site, et plafonne la journée', () => {
    let t = 0;
    const s = creerSouvenirs({ fichier: null, maintenant: () => t, fenetreMs: 1000, parJour: 3 });
    expect(s.reveiller(oeuvre, { visiteur: 'v', unique: true }).total).toBe(1);
    expect(s.reveiller(oeuvre, { visiteur: 'v', unique: true })).toEqual({ deja: true, total: 1, reveils: 1 });
    expect(s.reveiller({ id: 'b', titre: 'B' }, { visiteur: 'v', unique: true }).total).toBe(2);
    t = 1001;
    expect(s.reveiller(oeuvre, { visiteur: 'v', unique: true }).total).toBe(3);
    expect(s.reveiller(oeuvre).refus).toBe('jour');
    expect(s.etat().plusReveilles.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('ne cite plus une œuvre sortie des collections, sans toucher au total', () => {
    const s = creerSouvenirs({ fichier: null });
    s.reveiller(oeuvre);
    s.reveiller({ id: 'retiree', titre: 'Ancienne' });
    const etat = s.etat((id) => (id === 'a' ? 'A' : undefined));
    expect(etat).toMatchObject({ total: 2, dernier: null, plusReveilles: [{ id: 'a', titre: 'A', reveils: 1 }] });
    expect(s.etat((id) => id).dernier.id).toBe('retiree');
  });

  it('s’ouvre au site par une route JSON validée', async () => {
    const { app, logger } = appMcp({ souvenirs: creerSouvenirs({ fichier: null, parVisiteur: 3 }) });
    for (const corps of [{}, { id: '' }, { id: { $gt: '' } }, { id: 'x'.repeat(81) }]) {
      expect((await request(app).post('/api/souvenirs').send(corps)).status).toBe(400);
    }
    expect((await request(app).post('/api/souvenirs').send({ id: 'inconnu' })).status).toBe(404);
    const un = await request(app).post('/api/souvenirs').set('CF-Connecting-IP', '203.0.113.9').send({ id: 'james-webb' });
    expect(un.body).toEqual({ total: 1, deja: false, oeuvre: { id: 'james-webb', titre: 'Le télescope James Webb', reveils: 1 } });
    const deux = await request(app).post('/api/souvenirs').set('CF-Connecting-IP', '203.0.113.9').send({ id: 'james-webb' });
    expect(deux.body.deja).toBe(true);
    await request(app).post('/api/souvenirs').set('CF-Connecting-IP', '203.0.113.9').send({ id: 'philae' });
    const trop = await request(app).post('/api/souvenirs').set('CF-Connecting-IP', '203.0.113.9').send({ id: 'philae' });
    expect(trop.status).toBe(429);
    expect(logger.list({ component: 'souvenirs' })).toHaveLength(2);
  });
});
