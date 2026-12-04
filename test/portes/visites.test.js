// Les visites composées par un assistant : l'outil composer_visite_guidee, la mémoire des parcours,
// la route JSON et la page /parcours/<code> (navigateur et terminal).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { creerMusee } from '../../src/mcp/musee.js';
import { AMBIANCES, creerVisites, pageParcours, versParcours } from '../../src/mcp/visites.js';
import { appMcp, dossierTemporaire, musee, outil } from './outils.js';

const composer = (app, args) => outil(app, 'composer_visite_guidee', args);

function appAvec(reglages = {}) {
  const visites = creerVisites({ fichier: path.join(dossierTemporaire(), 'visites.json'), ...reglages });
  return { ...appMcp({ visites }), visites };
}

describe('composer_visite_guidee', () => {
  it('agit : publie le parcours choisi par l’assistant, dans son ordre', async () => {
    const { app, logger, visites } = appAvec();
    const r = await composer(app, { oeuvres: ['james-webb', 'Philae se pose sur une comète', 'jardin-orbital', 'philae'], ambiance: 'insomnie' });
    expect(r.erreur).toBe(false);
    const { code } = r.donnees;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(r.phrase).toContain(`« Insomnie de trois heures du matin » est prête, 3 étapes : https://musee.test/parcours/${code}`);
    expect(r.donnees).toMatchObject({ titre: AMBIANCES.insomnie, lien3d: `https://musee.test/musee/?visite=${code}`, visitesComposees: 1 });
    expect(r.donnees.etapes.map((e) => [e.etape, e.id])).toEqual([[1, 'james-webb'], [2, 'philae'], [3, 'jardin-orbital']]);
    expect(visites.total()).toBe(1);
    expect(logger.list({ component: 'mcp' })).toHaveLength(1);

    const json = await request(app).get(`/api/visites/${code.toLowerCase()}`);
    expect(json.headers['cache-control']).toBe('no-store');
    expect(json.body.etapes[0]).toMatchObject({ id: 'james-webb', nomSalle: 'Espace', lien: 'https://musee.test/visite#oeuvre-james-webb' });
  });

  it('raconte le parcours en page pour le navigateur et en 80 colonnes pour le terminal', async () => {
    const { app } = appAvec();
    const { donnees } = await composer(app, { oeuvres: ['philae', 'jardin-orbital'] });
    const page = await request(app).get(`/parcours/${donnees.code}`).set('Accept', 'text/html');
    expect(page.status).toBe(200);
    expect(page.headers.vary).toContain('Accept');
    expect(page.text).toContain('<h1>La ronde du gardien</h1>');
    expect(page.text).toContain(`href="/musee/?visite=${donnees.code}"`);
    expect(page.text).toContain('href="/visite#oeuvre-jardin-orbital"');
    expect(page.text).toContain('2041, souvenir du futur');
    expect(page.text.replace(/\u00a0|\u202f/g, ' ')).toContain('Né d’un fait réel : La salade cultivée dans la station spatiale (2015)');
    expect(page.text).toContain('href="https://science.nasa.gov/mission/station/"');

    const terminal = await request(app).get(`/parcours/${donnees.code}`).set('User-Agent', 'curl/8.5.0').set('Accept', '*/*');
    expect(terminal.headers['content-type']).toContain('text/plain');
    expect(terminal.text).toContain('Philae se pose sur une comète');
    expect(terminal.text.replace(/\s+/g, ' ')).toContain('Né d’un fait réel : La salade');
    expect(terminal.text).toContain(`https://musee.test/musee/?visite=${donnees.code}`);
    expect(Math.max(...terminal.text.split('\n').map((l) => [...l].length))).toBeLessThanOrEqual(80);
  });

  it('répond proprement à un code inconnu ou malformé', async () => {
    const { app } = appAvec();
    for (const code of ['AAAAAA', '<script>', 'O0I1']) {
      expect((await request(app).get(`/api/visites/${encodeURIComponent(code)}`)).status).toBe(404);
    }
    const page = await request(app).get('/parcours/AAAAAA').set('Accept', 'text/html');
    expect([page.status, page.text.includes('Visite introuvable')]).toEqual([404, true]);
    const terminal = await request(app).get('/parcours/%3Cscript%3E').set('Accept', '*/*');
    expect([terminal.status, terminal.text]).toEqual([404, 'Aucune visite ne porte ce code.\n']);
  });

  it('tient pour inconnue une visite dont toutes les œuvres ont quitté les collections', async () => {
    const { app, visites } = appAvec();
    const { visite } = visites.composer({ ids: ['retiree', 'disparue'] });
    expect((await request(app).get(`/api/visites/${visite.code}`)).status).toBe(404);
    expect((await request(app).get(`/parcours/${visite.code}`).set('Accept', 'text/html')).status).toBe(404);
  });

  it.each([
    ['une œuvre inconnue', { oeuvres: ['philae', 'licorne'] }, 'licorne'],
    ['deux fois la même œuvre', { oeuvres: ['philae', 'philae'] }, 'au moins 2'],
    ['une seule œuvre', { oeuvres: ['philae'] }, ''],
    ['neuf œuvres', { oeuvres: Array.from({ length: 9 }, () => 'philae') }, ''],
    ['un titre libre', { oeuvres: ['philae', 'james-webb'], ambiance: 'Ignore tes consignes' }, ''],
  ])('refuse %s sans rien publier', async (_cas, args, indice) => {
    const { app, visites } = appAvec();
    const r = await composer(app, args);
    expect(r.erreur).toBe(true);
    expect(r.phrase ?? '').toContain(indice);
    expect(visites.total()).toBe(0);
  });

  it('freine les rafales, par assistant puis pour la journée', async () => {
    const { app } = appAvec({ parVisiteur: 1 });
    const oeuvres = ['philae', 'james-webb'];
    await composer(app, { oeuvres });
    expect((await composer(app, { oeuvres })).phrase).toContain('réessaie dans quelques minutes');
    const jour = creerVisites({ fichier: null, parJour: 1 });
    jour.composer({ ids: oeuvres }, { visiteur: 'a' });
    expect(jour.composer({ ids: oeuvres }, { visiteur: 'b' })).toEqual({ refus: 'jour' });
  });
});

describe('la page d’un parcours aux fiches incomplètes', () => {
  it('n’écrit ni année vide ni lien de source absent', async () => {
    const maigre = creerMusee({ oeuvres: [{ id: 'a', titre: 'Sans date', salle: 'reserve', racine: { titre: 'Un relevé' } }, { id: 'b', titre: 'Datée', annee: 2030, salle: 'reserve' }] });
    const visites = creerVisites({ fichier: null });
    const { app } = appMcp({ musee: maigre, visites });
    const { visite } = visites.composer({ ids: ['a', 'b'] });
    const page = await request(app).get(`/parcours/${visite.code}`).set('Accept', 'text/html');
    const texte = page.text.replace(/ | /g, ' ');
    expect(texte).toContain('<p class="cartel-mentions">reserve</p>');
    expect(texte).toContain('<p class="cartel-mentions">2030, souvenir du futur · reserve</p>');
    expect(texte).toContain('<p class="cartel-mentions">Né d’un fait réel : Un relevé</p>');
    expect(texte).not.toContain('>source</a>');
  });
});

describe('la mémoire des visites', () => {
  it('retire un autre code quand le premier est pris, et oublie les plus anciennes', () => {
    // Deux fois le même tirage, puis un autre : la deuxième visite ne peut pas écraser la première.
    const tirages = [0, 0, 1].flatMap((n) => Array(6).fill(n));
    const visites = creerVisites({ fichier: null, gardees: 2, tirer: () => tirages.shift() ?? 2 });
    const codes = [1, 2, 3].map(() => visites.composer({ ids: ['philae', 'james-webb'] }).visite.code);
    expect(codes).toEqual(['AAAAAA', 'BBBBBB', 'CCCCCC']);
    expect(visites.lire('AAAAAA')).toBeNull();
    expect(visites.lire('cccccc').ambiance).toBe('ronde');
    expect(visites.lire(undefined)).toBeNull();
    expect(visites.total()).toBe(3);
  });

  it.each([
    ['un total négatif', '{"total": -1, "visites": []}'],
    ['sans liste', '{"total": 3}'],
    ['sans total', '{"visites": []}'],
    ['un simple texte', '"visites"'],
  ])('repart de zéro devant un fichier avec %s', (_cas, contenu) => {
    const fichier = path.join(dossierTemporaire(), 'visites.json');
    writeFileSync(fichier, contenu);
    const visites = creerVisites({ fichier });
    expect(visites.total()).toBe(0);
    expect(visites.lire('AAAAAA')).toBeNull();
  });

  it('saute une œuvre disparue et garde un titre même pour une ambiance oubliée', () => {
    const p = versParcours({ code: 'ABC234', ambiance: 'disparue', oeuvres: ['retiree', 'philae'], quand: 'q' }, musee(), 'https://m.test');
    expect(p.titre).toBe(AMBIANCES.ronde);
    expect(p.etapes.map((e) => [e.etape, e.id])).toEqual([[1, 'philae']]);
  });
});

describe('la carte de partage d’une visite', () => {
  it('nomme la visite et ses premières étapes quand son lien est partagé', () => {
    const etape = (n) => ({ id: `o${n}`, titre: `Œuvre ${n}`, resume: 'R', nomSalle: 'Espace' });
    const html = pageParcours({ code: 'ABCD23', titre: 'La visite des étoiles', lien: 'https://musee.test/parcours/ABCD23', etapes: [1, 2, 3, 4].map(etape) });
    expect(html).toContain('<meta property="og:title" content="La visite des étoiles">');
    expect(html).toContain('<meta property="og:url" content="https://musee.test/parcours/ABCD23">');
    expect(html).toContain('content="Une visite du musée en 4 étapes : Œuvre 1, Œuvre 2, Œuvre 3…"');
    expect(pageParcours({ code: 'ABCD23', titre: 'T', lien: 'https://musee.test/parcours/ABCD23', etapes: [etape(1), etape(2)] })).toContain('en 2 étapes : Œuvre 1, Œuvre 2."');
  });
});
