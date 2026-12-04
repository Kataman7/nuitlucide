// La page des crédits, rendue depuis les données (src/musee/credits.js, route /credits).
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { createLogger } from '../../src/logs/logger.js';
import { natureVisuel, renderCredits } from '../../src/musee/credits.js';

const musee = chargerMusee();

describe('crédits', () => {
  it('créditent chaque visuel, celui de l’œuvre et celui de sa racine, et citent chaque source', () => {
    const html = renderCredits(musee);
    for (const o of musee.oeuvres.filter((x) => x.visuel || x.racine?.visuel)) expect(html).toContain(`href="/visite#oeuvre-${o.id}"`);
    for (const { racine } of musee.oeuvres.filter((x) => x.racine)) {
      expect(html).toContain(racine.source.replaceAll('&', '&amp;'));
      if (racine.creditUrl) expect(html).toContain(racine.creditUrl.replaceAll('&', '&amp;'));
    }
    expect(html).toContain('Commissioner');
    expect(html).toContain('Atkinson Hyperlegible Next');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it('lie le crédit à la page de la licence quand on la connaît', () => {
    const racine = { titre: 'R', annee: 2010, visuel: '/x', credit: 'Auteur, CC BY 4.0', creditUrl: 'https://exemple.org/a', source: 'https://s', sourceNom: 'S', sourceDate: '2026-12-03' };
    const html = renderCredits({ oeuvres: [{ id: 'a', titre: 'A', type: 'futur', annee: 2031, visuel: '/y', credit: 'Image générée, direction artistique de Nuit Lucide', racine }] });
    expect(html).toContain('<a href="https://exemple.org/a">Auteur, CC BY 4.0</a>');
    expect(html).toContain('Photographie recadrée');
    expect(html).toContain('R, racine de <a href="/visite#oeuvre-a">A</a>');
    expect(html).toContain('l’objet n’existe pas encore');
  });

  it('distingue les photographies des objets évocateurs générés', () => {
    expect(natureVisuel({ credit: 'NASA, domaine public' })).toContain('Photographie');
    expect(natureVisuel({ credit: 'Image générée, direction artistique de Nuit Lucide' })).toContain('Objet évocateur');
    expect(natureVisuel({})).toContain('Photographie');
  });

  it('créditent aussi la Terre de la baie, la voix, les sons et les objets du casino', () => {
    const html = renderCredits(musee);
    expect(html).toContain('<h2>Images, sons et objets 3D</h2>');
    expect(html).toContain('Reto Stöckli, NASA Earth Observatory');
    expect(html).toContain('href="https://commons.wikimedia.org/wiki/File:Earth%27s_City_Lights_by_DMSP,_1994-1995_(large).jpg"');
    for (const mot of ['La voix du croupier', 'Les sons du casino', 'Les objets 3D du casino']) expect(html).toContain(mot);
    // La Voie lactée du ciel de la station est sous CC BY : l'attribution est obligatoire.
    expect(html).toContain('<a href="https://www.eso.org/public/images/eso0932a/">ESO/S. Brunier, CC BY 4.0</a>');
  });

  it('sont servis sur /credits', async () => {
    const app = createApp({ logger: createLogger() });
    const res = await request(app).get('/credits');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('Sources des faits');
  });
});
