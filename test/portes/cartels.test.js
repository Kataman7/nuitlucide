// Les salles et les cartels au terminal : mêmes collections, 80 colonnes, commandes copiables.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { chargerMusee, creerMusee } from '../../src/mcp/musee.js';
import { pageOeuvre, pageSalle, pageVisite } from '../../src/render/cartels.js';
import { displayWidth, WIDTH } from '../../src/render/terminal.js';
import { appMcp, musee } from './outils.js';

const CURL = { 'User-Agent': 'curl/8.5.0', Accept: '*/*' };
const SITE = 'https://nuitlucide.fr';
const aPlat = (texte) => texte.replace(/\s+/g, ' ');
const tropLarges = (texte) => texte.split('\n').filter((l) => displayWidth(l) > WIDTH);

describe('la visite sans 3D au terminal', () => {
  const fixtures = musee();

  it('donne pour chaque cartel la commande qui l’ouvre, sur 80 colonnes', async () => {
    const r = await request(appMcp().app).get('/visite').set(CURL);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/plain');
    expect(r.headers.vary).toContain('User-Agent');
    expect(tropLarges(r.text)).toEqual([]);
    expect(r.text).toContain('LA VISITE, SALLE PAR SALLE');
    for (const o of fixtures.oeuvres) expect(r.text).toContain(`curl -sL https://musee.test/oeuvre/${o.id}\n`);
    expect(r.text).toContain('▌ Espace');
    expect(r.text).not.toContain('▌ Savoir et numérique'); // salle sans cartel
  });

  it('laisse la page au navigateur et aux demandes sans en-tête', async () => {
    const { app } = appMcp();
    app.get('/visite', (_req, res) => res.type('html').send('<h1>La visite</h1>'));
    const navigateur = await request(app).get('/visite').set('Accept', 'text/html');
    expect(navigateur.headers['content-type']).toContain('text/html');
    expect((await request(app).get('/visite')).headers['content-type']).toContain('text/html');
    expect((await request(app).get('/visite?format=text')).headers['content-type']).toContain('text/plain');
  });

  it('le dit quand les collections sont vides', () => {
    const page = pageVisite({ musee: creerMusee(), site: SITE });
    expect(page).toContain('Aucun cartel à lire pour le moment.');
    expect(page).not.toContain('/oeuvre/');
  });
});

describe('les cartels au terminal', () => {
  it('raconte une œuvre avec sa racine et sa source, sur 80 colonnes', async () => {
    const r = await request(appMcp().app).get('/oeuvre/jardin-orbital').set(CURL);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/plain');
    expect(tropLarges(r.text)).toEqual([]);
    expect(aPlat(r.text)).toContain('Souvenir du futur, imaginé pour le musée.');
    expect(aPlat(r.text)).toContain('Ses racines : une réussite bien réelle');
    expect(aPlat(r.text)).toContain('La salade cultivée dans la station spatiale (2015)');
    expect(r.text).toContain('Source (NASA) : https://science.nasa.gov/mission/station/');
    expect(r.text).toContain('https://musee.test/visite#oeuvre-jardin-orbital');
  });

  it('donne la source d’une réussite réelle qui n’a pas de racine', () => {
    const fixtures = musee();
    const reelle = fixtures.oeuvres.find((o) => !o.racine && o.source);
    const page = pageOeuvre(reelle, { musee: fixtures, site: SITE });
    expect(page).toContain(reelle.source);
    expect(page).not.toContain('imaginé pour le musée');
  });

  it('liste une salle avec la commande de chaque cartel', async () => {
    const { app } = appMcp();
    const r = await request(app).get('/salle/Espace').set(CURL);
    expect(tropLarges(r.text)).toEqual([]);
    for (const o of musee().dansSalle('espace')) expect(r.text).toContain(`  curl -sL https://musee.test/oeuvre/${o.id}`);
    expect(aPlat(r.text)).toContain('Ses racines : La salade cultivée dans la station spatiale (2015)');
  });

  it.each([
    ['/salle/espace', '/visite#salle-espace'],
    ['/oeuvre/jardin-orbital', '/visite#oeuvre-jardin-orbital'],
  ])('renvoie un navigateur de %s vers la visite', async (chemin, vers) => {
    const r = await request(appMcp().app).get(chemin).set('Accept', 'text/html');
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe(vers);
  });

  it.each(['/salle/cave', '/oeuvre/inconnue', `/oeuvre/${'a'.repeat(81)}`])('rend le plan des salles pour %s, sans recopier la saisie', async (chemin) => {
    const r = await request(appMcp().app).get(chemin).set(CURL);
    expect(r.status).toBe(404);
    expect(r.text).toContain('  curl -sL https://musee.test/salle/espace');
    expect(r.text).not.toContain(chemin);
    expect(tropLarges(r.text)).toEqual([]);
  });

  it('laisse un navigateur à la page d’erreur du site', async () => {
    const r = await request(appMcp().app).get('/salle/cave').set('Accept', 'text/html');
    expect(r.status).toBe(404);
    expect(r.headers['content-type']).toContain('text/html');
  });

  it('dit qu’une salle sans cartel se parcourt ailleurs, et mène au contrôle du labo', async () => {
    const r = await request(appMcp({ musee: chargerMusee() }).app).get('/salle/labo').set(CURL);
    expect(aPlat(r.text)).toContain('Aucun cartel à lire ici');
    expect(r.text).toContain('Le contrôle au terminal : https://musee.test/labo');
  });

  it('tient sur 80 colonnes pour toutes les salles et œuvres du musée', () => {
    const vrai = chargerMusee();
    const pages = [...vrai.salles.map((s) => pageSalle(s, { musee: vrai, site: SITE })), ...vrai.oeuvres.map((o) => pageOeuvre(o, { musee: vrai, site: SITE }))];
    expect(pages.flatMap(tropLarges)).toEqual([]);
  });
});

describe('un cartel presque vide', () => {
  const maigre = creerMusee({ oeuvres: [{ id: 'nue', titre: 'La carte sans date', salle: 'reserve', resume: 'Une carte retrouvée.', racine: { titre: 'Un relevé ancien' } }] });

  it('donne le résumé à la place du texte, sans année vide ni source inventée', () => {
    const page = pageOeuvre(maigre.oeuvre('nue'), { musee: maigre, site: SITE });
    expect(aPlat(page)).toContain('Souvenir du futur, imaginé pour le musée. Une carte retrouvée.');
    expect(aPlat(page)).toContain('Ses racines : une réussite bien réelle');
    expect(page).not.toMatch(/\(\)|undefined|null|Source/);
    expect(tropLarges(page)).toEqual([]);
  });

  it('liste la salle sans parenthèses vides', () => {
    const page = pageSalle(maigre.salle('reserve'), { musee: maigre, site: SITE });
    expect(page).toContain('La carte sans date');
    expect(page).not.toContain('()');
  });
});
