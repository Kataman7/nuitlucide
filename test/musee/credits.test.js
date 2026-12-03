// La page des crédits, rendue depuis les données (src/musee/credits.js, route /credits).
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { createStore } from '../../src/data/store.js';
import { createLogger } from '../../src/logs/logger.js';
import { natureVisuel, renderCredits } from '../../src/musee/credits.js';

const musee = chargerMusee();

describe('crédits', () => {
  it('créditent chaque visuel et citent chaque source d’œuvre réelle', () => {
    const html = renderCredits(musee);
    for (const o of musee.oeuvres.filter((x) => x.visuel)) expect(html).toContain(`href="/visite#oeuvre-${o.id}"`);
    for (const o of musee.oeuvres.filter((x) => x.type === 'reelle')) expect(html).toContain(o.source.replaceAll('&', '&amp;'));
    expect(html).toContain('Commissioner');
    expect(html).toContain('Atkinson Hyperlegible Next');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it('lie le crédit à la page de la licence quand on la connaît', () => {
    const html = renderCredits({ oeuvres: [{ id: 'a', titre: 'A', type: 'reelle', annee: 2010, visuel: '/x', credit: 'Auteur, CC BY 4.0', creditUrl: 'https://exemple.org/a', source: 'https://s', sourceNom: 'S', sourceDate: '2026-12-03' }] });
    expect(html).toContain('<a href="https://exemple.org/a">Auteur, CC BY 4.0</a>');
    expect(html).toContain('Photographie recadrée');
  });

  it('distingue les photographies des objets évocateurs générés', () => {
    expect(natureVisuel({ credit: 'NASA, domaine public' })).toContain('Photographie');
    expect(natureVisuel({ credit: 'Image générée, direction artistique de Nuit Lucide' })).toContain('Objet évocateur');
    expect(natureVisuel({})).toContain('Photographie');
  });

  it('sont servis sur /credits', async () => {
    const app = createApp({ store: createStore([]), logger: createLogger() });
    const res = await request(app).get('/credits');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('Sources des faits');
  });
});
