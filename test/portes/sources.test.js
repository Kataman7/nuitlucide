// Le labo relit les sources des racines : jugement d'une page, relevé daté, confrontation aux
// cartels du jour, API, terminal et page.
// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { executer, FICHIER_RELECTURES, FICHIER_RELEVE, lireReleve } from '../../src/labo/relever.js';
import { routeurLabo } from '../../src/labo/routes.js';
import { bilanSources, juger, lirePage, PREUVES, racinesDe, relever, texteDePage, titreDePage } from '../../src/labo/sources.js';
import { chargerMusee } from '../../src/mcp/musee.js';

const dossier = mkdtempSync(path.join(os.tmpdir(), 'sources-'));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

const PAGE = '<html><head><title>Communiqu&eacute; &#8211; 2020</title><style>.x{}</style></head><body><script>var Doudna = 1;</script><p>Emmanuelle&nbsp;Charpentier a reçu le prix en 2020 pour les &#x0063;iseaux.</p></body></html>';
const reponse = (status, html) => async () => ({ status, text: async () => html });
const oeuvre = (id, source) => ({ id, titre: `Œuvre ${id}`, racine: { titre: `Racine ${id}`, annee: 2020, source, sourceNom: 'Comité' } });

describe('lire une page', () => {
  it('garde le texte et le titre, sans le code ni les balises', () => {
    expect(texteDePage(PAGE)).toContain('Emmanuelle Charpentier a reçu le prix en 2020 pour les ciseaux.');
    expect(texteDePage(PAGE)).not.toContain('var Doudna');
    expect(titreDePage(PAGE)).toBe('Communiqué – 2020');
    expect(texteDePage('&inconnue; &#99999999;')).toBe('&inconnue; &#99999999;');
    expect(titreDePage(undefined)).toBe('');
  });

  it('confirme quand chaque preuve est un mot de la page, sans casse ni accents', () => {
    expect(juger({ statut: 200, html: PAGE, preuves: ['CHARPENTIER', 'recu', '2020'] }).verdict).toBe('confirmee');
    expect(juger({ statut: 200, html: PAGE, preuves: ['Charpentier', 'Doudna'] })).toMatchObject({ verdict: 'partielle', preuves: [{ trouvee: true }, { texte: 'Doudna', trouvee: false }] });
    expect(juger({ statut: 200, html: PAGE, preuves: ['202', 'iseaux'] }).verdict).toBe('a-revoir');
    expect(juger({ statut: 200, html: PAGE }).verdict).toBe('a-revoir');
  });

  it('dit quand la page n’a pas été lue : erreur, vide ou mur contre les robots', () => {
    for (const page of [{ statut: 403, html: PAGE }, { statut: 200, html: '' }, { statut: 200, html: '<p>Request unsuccessful. Incapsula incident ID: 1</p>' }, { html: PAGE }]) {
      expect(juger({ ...page, preuves: ['Charpentier'] })).toMatchObject({ verdict: 'non-lue', titrePage: '', preuves: [{ trouvee: false }] });
    }
    expect(juger({ statut: 200, html: `<p>Access denied ${'mot '.repeat(600)}Charpentier</p>`, preuves: ['Charpentier'] }).verdict).toBe('confirmee');
  });

  it('demande la page avec un nom neutre, et survit à une panne', async () => {
    const chercher = vi.fn(reponse(200, PAGE));
    expect(await lirePage('https://exemple.test/a', chercher)).toEqual({ statut: 200, html: PAGE });
    expect(chercher.mock.calls[0][1].headers['User-Agent']).toBe('verificateur-de-sources/1.0');
    expect(await lirePage('https://exemple.test/a', async () => Promise.reject(new Error('réseau')))).toEqual({ statut: 0, html: '' });
  });
});

describe('le relevé des racines', () => {
  const oeuvres = [oeuvre('a', 'https://s.test/a'), { id: 'sans', titre: 'Sans racine' }, oeuvre('b', 'https://s.test/b')];

  it('lit chaque source citée et date la lecture', async () => {
    const r = await relever({ oeuvres, chercher: reponse(200, PAGE), maintenant: () => Date.UTC(2026, 11, 3, 23), preuves: { 'https://s.test/a': ['Charpentier'] } });
    expect(r.releveLe).toBe('2026-12-03T23:00:00.000Z');
    expect(r.resultats.map((x) => [x.id, x.verdict])).toEqual([['a', 'confirmee'], ['b', 'a-revoir']]);
  });

  it('confronte le relevé aux cartels du jour : une source changée est à relire', async () => {
    const releve = await relever({ oeuvres, chercher: reponse(200, PAGE), preuves: { 'https://s.test/a': ['Charpentier'], 'https://s.test/b': ['Charpentier'] } });
    const b = bilanSources([oeuvres[0], oeuvre('b', 'https://s.test/nouvelle')], releve);
    expect(b).toMatchObject({ total: 2, confirmees: 1, aRevoir: 1, phrase: '1 racines sur 2 confirmées par la page citée.' });
    expect(b.racines[1]).toMatchObject({ verdict: 'a-revoir', preuves: [], racine: 'Racine b', source: 'https://s.test/nouvelle' });
    expect(bilanSources(oeuvres, null)).toMatchObject({ releveLe: null, confirmees: 0, aRevoir: 2 });
  });

  it('relit les racines du musée avec des preuves et un relevé commité', () => {
    const musee = chargerMusee();
    const racines = racinesDe(musee.oeuvres);
    expect(racines.length).toBeGreaterThanOrEqual(24);
    // Une source changée depuis la lecture s'affiche « à relire » sur le labo, sans rien casser.
    const b = bilanSources(musee.oeuvres, lireReleve());
    expect(b.confirmees + b.partielles + b.nonLues + b.aRevoir).toBe(b.total);
    expect(b.confirmees).toBeGreaterThanOrEqual(18);
    expect(racines.filter((o) => PREUVES[o.racine.source]).length).toBeGreaterThanOrEqual(20);
    expect(Object.values(PREUVES).every((p) => p.length >= 2)).toBe(true);
  });

  it('s’écrit dans un fichier relisible, et un fichier absent n’arrête rien', async () => {
    const fichier = path.join(dossier, 'releve.json');
    const dire = vi.fn();
    const ecrit = await executer({ musee: { oeuvres }, chercher: reponse(403, ''), fichier, dire });
    expect(JSON.parse(readFileSync(fichier, 'utf8'))).toEqual(ecrit);
    expect(dire).toHaveBeenCalledWith('non-lue    403 a');
    const logger = { warn: vi.fn() };
    expect(lireReleve(path.join(dossier, 'absent.json'), logger)).toBeNull();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(lireReleve(path.join(dossier, 'absent.json'))).toBeNull();
    expect(path.basename(FICHIER_RELEVE)).toBe('releve-sources.json');
  });
});

describe('les sources au labo', () => {
  const app = express();
  app.use(routeurLabo({ musee: { oeuvres: [oeuvre('a', 'https://s.test/a')] }, releve: { releveLe: '2026-12-03T23:00:00.000Z', resultats: [{ id: 'a', source: 'https://s.test/a', verdict: 'non-lue', statut: 403, preuves: [] }] } }));

  it('se lisent en JSON', async () => {
    const r = await request(app).get('/api/labo/sources');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({ total: 1, nonLues: 1, racines: [{ id: 'a', verdict: 'non-lue' }] });
  });

  it('se lisent au terminal, avec ce qui reste à relire', async () => {
    const r = await request(app).get('/labo').set('User-Agent', 'curl/8.4.0');
    expect(r.text).toContain('0 racines sur 1 confirmées');
    expect(r.text.replace(/\s+/g, ' ')).toContain('Racine a : page refusée au robot, à lire à la main');
    expect(r.text).toContain('/api/labo/sources');
  });

  it('disent au terminal et en JSON ce qu’une relecture au navigateur a vu', async () => {
    const relue = express();
    relue.use(routeurLabo({
      musee: { oeuvres: [oeuvre('a', 'https://s.test/a')] },
      releve: { releveLe: null, resultats: [{ id: 'a', source: 'https://s.test/a', verdict: 'non-lue', statut: 403, preuves: [] }] },
      relectures: [{ id: 'a', source: 'https://s.test/a', le: '2026-12-04', verdict: 'confirmee', preuves: [], note: 'La page porte les deux noms.' }],
    }));
    const json = await request(relue).get('/api/labo/sources');
    expect(json.body).toMatchObject({ relues: 1, racines: [{ verdict: 'non-lue', relecture: { verdict: 'confirmee' } }] });
    const texte = (await request(relue).get('/labo').set('User-Agent', 'curl/8.4.0')).text.replace(/\s+/g, ' ');
    expect(texte).toContain('relue au navigateur le 4 décembre : confirmée. La page porte les deux noms.');
  });
});

describe('les pages relues au navigateur', () => {
  const musee = chargerMusee();
  const bilan = () => bilanSources(musee.oeuvres, lireReleve(), lireReleve(FICHIER_RELECTURES));

  it('gardent le verdict du robot et ajoutent la relecture, datée et expliquée', () => {
    const relues = bilan().racines.filter((r) => r.relecture);
    expect(bilan().relues).toBe(relues.length);
    for (const r of relues) {
      expect(r.verdict).toBe('non-lue');
      expect(r.relecture.le).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(r.relecture.note.length).toBeGreaterThan(20);
      expect(r.relecture.preuves.length).toBeGreaterThan(1);
    }
    expect(bilan().phrase).toContain('relues au navigateur');
  });

  it('ne s’appliquent ni à une autre adresse ni à une page que le robot a lue', () => {
    const [o] = racinesDe(musee.oeuvres);
    const releve = { resultats: [{ id: o.id, source: o.racine.source, verdict: 'confirmee', statut: 200, preuves: [] }] };
    const vue = { id: o.id, source: o.racine.source, le: '2026-12-04', verdict: 'confirmee' };
    expect(bilanSources([o], releve, [vue]).racines[0].relecture).toBeUndefined();
    const fermee = { resultats: [{ ...releve.resultats[0], verdict: 'non-lue' }] };
    expect(bilanSources([o], fermee, [{ ...vue, source: 'https://ailleurs.test/' }]).relues).toBe(0);
    expect(bilanSources([o], fermee, [vue]).racines[0].relecture).toEqual({ le: '2026-12-04', verdict: 'confirmee', preuves: [], note: '' });
    expect(bilanSources([o], fermee, null).relues).toBe(0);
  });
});
