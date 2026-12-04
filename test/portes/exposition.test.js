// L'exposition éphémère « Ton souvenir du futur » : composition à partir des listes du musée,
// cartel du guide, mur de la nuit et ses limites.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { compterMots } from '../../src/data/musee.js';
import { lireSouvenirFutur } from '../../src/data/souvenir-futur.js';
import { MODELE } from '../../src/mcp/assistant.js';
import { accorder, cartelAcceptable, cartelDeSecours, composer, consigne, creerExposition, creerRedacteur, REFUS_EXPOSITION, routesExposition } from '../../src/mcp/exposition.js';
import { displayWidth } from '../../src/render/terminal.js';
import { pageMur } from '../../src/render/exposition.js';

const donnees = lireSouvenirFutur();
const toutes = () => {
  const [domaines, porteurs, , annees] = donnees.etapes;
  return domaines.choix.flatMap((d) =>
    porteurs.choix.flatMap((p) => donnees.etapes[2].parDomaine[d.id].map((r) => ({ domaine: d.id, porteurs: p.id, reussite: r.id, annee: annees.choix[0].id }))),
  );
};

describe('la composition d’un souvenir', () => {
  it('traduit les identifiants en choix du musée', () => {
    const c = composer(donnees, { domaine: 'ocean', porteurs: 'cm2-brest', reussite: 'poissons', annee: '2035' });
    expect(c).toMatchObject({ domaine: { libelle: 'Les océans' }, porteurs: { libelle: 'Une classe de CM2 de Brest' }, reussite: { id: 'poissons' }, annee: 2035 });
  });

  it('refuse tout ce qui ne vient pas des listes', () => {
    const bon = { domaine: 'ocean', porteurs: 'cm2-brest', reussite: 'poissons', annee: '2035' };
    for (const faux of [
      undefined,
      {},
      { ...bon, domaine: 'lune' },
      { ...bon, porteurs: 'Moi et mon texte libre' },
      { ...bon, reussite: 'repousser' }, // une réussite des forêts, pas des océans
      { ...bon, annee: '1999' },
      { ...bon, annee: 2035 }, // les identifiants sont des textes
      { ...bon, domaine: '__proto__' },
      { ...bon, reussite: '' },
      { ...bon, reussite: null },
    ]) expect(composer(donnees, faux)).toBeNull();
  });

  it('tire une réussite du domaine quand la borne n’en demande pas', () => {
    const sans = { domaine: 'ocean', porteurs: 'cm2-brest', annee: '2035' };
    const oceans = donnees.etapes[2].parDomaine.ocean;
    expect(composer(donnees, sans, () => 0).reussite).toEqual(oceans[0]);
    expect(composer(donnees, sans, (n) => n - 1).reussite).toEqual(oceans.at(-1));
    expect(oceans).toContainEqual(composer(donnees, sans).reussite);
    expect(composer(donnees, { ...sans, porteurs: undefined })).toBeNull();
  });
});

describe('le cartel de secours', () => {
  it('accorde la réussite avec ses porteurs', () => {
    expect(accorder('Une classe de CM2 de Brest', 'ont fait repousser une forêt')).toBe('Une classe de CM2 de Brest a fait repousser une forêt');
    expect(accorder('Des paysans des Andes', 'ont planté un arbre par habitant')).toBe('Des paysans des Andes ont planté un arbre par habitant');
    expect(accorder('Une équipe', 'ont produit plus qu’ils ne consomment')).toBe('Une équipe a produit plus qu’elle ne consomme');
    expect(accorder('Un club de retraités bricoleurs', 'ont produit plus qu’ils ne consomment')).toBe('Un club de retraités bricoleurs a produit plus qu’il ne consomme');
  });

  it('tient en un cartel du musée pour toutes les combinaisons', () => {
    for (const choix of toutes()) {
      const { titre, texte } = cartelDeSecours(composer(donnees, choix));
      expect(titre.length).toBeLessThanOrEqual(40);
      expect(compterMots(texte)).toBeGreaterThanOrEqual(40);
      expect(compterMots(texte)).toBeLessThanOrEqual(70);
      expect(texte).not.toMatch(/undefined|\bUne? [a-zé]+[^.]* ont\b/);
    }
  });

  it('reste écrit même pour un domaine ajouté plus tard', () => {
    const c = cartelDeSecours({ domaine: { id: 'espace' }, porteurs: { libelle: 'Des voisins' }, reussite: { libelle: 'ont regardé les étoiles' }, annee: 2040 });
    expect(c.titre).toBe('Un souvenir du futur');
    expect(c.texte).toContain('En 2040, des voisins ont regardé les étoiles.');
  });
});

const CHOIX = { domaine: 'eau', porteurs: 'voisins', reussite: 'pluie', annee: '2040' };
const TEXTE = 'En 2040, les voisins d’un même immeuble ont posé des cuves sur chaque toit et partagé la pluie d’été entre les balcons. Le potager de la cour n’a plus jamais eu soif. Dans la vitrine, l’arrosoir cabossé du doyen garde une dernière goutte.';
const faux = (reponse) => ({ messages: { parse: vi.fn(async () => (reponse instanceof Error ? Promise.reject(reponse) : reponse)) } });

describe('le cartel écrit par le guide', () => {
  it('n’affiche qu’un texte en forme de cartel', () => {
    expect(cartelAcceptable({ titre: '  La pluie\npartagée ', texte: TEXTE })).toEqual({ titre: 'La pluie partagée', texte: TEXTE });
    const refuses = [
      null,
      { titre: 'Ok', texte: TEXTE },
      { titre: 'a'.repeat(61), texte: TEXTE },
      { titre: 'La pluie', texte: 'Trop court.' },
      { titre: 'La pluie', texte: `${TEXTE} ${TEXTE} ${TEXTE}` },
      { titre: 'La pluie', texte: `${TEXTE} https://exemple.fr` },
      { titre: '**La pluie**', texte: TEXTE },
      { titre: 'La pluie' + String.fromCharCode(27) + '[2J', texte: TEXTE },
    ];
    for (const brut of refuses) expect(cartelAcceptable(brut)).toBeNull();
  });

  it('demande un titre et un texte au modèle du guide, sur les seuls choix du musée', async () => {
    const client = faux({ stop_reason: 'end_turn', parsed_output: { titre: 'La pluie partagée', texte: TEXTE } });
    const rediger = creerRedacteur({ donnees, client });
    expect(await rediger(composer(donnees, CHOIX))).toEqual({ titre: 'La pluie partagée', texte: TEXTE, par: 'guide' });
    const demande = client.messages.parse.mock.calls[0][0];
    expect(demande.model).toBe(MODELE);
    expect(demande.output_config.format.type).toBe('json_schema');
    expect(demande.messages).toEqual([{ role: 'user', content: 'Domaine : L’eau douce. Réussite : Les voisins d’un même immeuble ont récolté la pluie sur chaque toit. Année : 2040.' }]);
    expect(demande.system).toContain(donnees.amorces[0].texte);
    expect(consigne({})).not.toContain('Voici le ton');
  });

  it('compose le cartel sans le guide s’il refuse, déraille, tombe ou n’a pas de clé', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const c = composer(donnees, CHOIX);
    const clients = [faux({ stop_reason: 'refusal', parsed_output: { titre: 'La pluie', texte: TEXTE } }), faux({ stop_reason: 'max_tokens', parsed_output: null }), faux(new Error('réseau')), null];
    for (const client of clients) {
      expect(await creerRedacteur({ donnees, client, logger })(c)).toEqual({ ...cartelDeSecours(c), par: 'secours' });
    }
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(await creerRedacteur({ donnees, client: faux(new Error('sans journal')) })(c)).toMatchObject({ par: 'secours' });
  });
});

const secours = async (c) => ({ ...cartelDeSecours(c), par: 'secours' });
const dossier = mkdtempSync(path.join(os.tmpdir(), 'exposition-'));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

describe('le mur de la nuit', () => {
  it('ouvre avec les cartels d’amorce du musée, numérotés', () => {
    const mur = creerExposition({ fichier: null, rediger: secours });
    const { souvenirs, depots } = mur.liste();
    expect(depots).toBe(0);
    expect(souvenirs.map((s) => s.numero)).toEqual(donnees.amorces.map((_, i) => `NL-EPH-000${i + 1}`));
    expect(souvenirs[0]).toMatchObject({ titre: donnees.amorces[0].titre, qui: donnees.amorces[0].qui, texte: donnees.amorces[0].texte });
    expect(mur.choix().etapes.map((e) => e.id)).toEqual(['domaine', 'porteurs', 'reussite', 'annee']);
  });

  it('accroche le souvenir déposé en tête, et le garde après un redémarrage', async () => {
    const fichier = path.join(dossier, 'mur.json');
    const mur = creerExposition({ fichier, rediger: secours, maintenant: () => Date.UTC(2026, 11, 4, 1) });
    const { souvenir, par } = await mur.deposer(CHOIX, { visiteur: 'a' });
    expect(par).toBe('secours');
    expect(souvenir).toMatchObject({ id: 'futur-1', numero: 'NL-EPH-0007', qui: 'Les voisins d’un même immeuble', annee: 2040, domaine: 'eau', quand: '2026-12-04T01:00:00.000Z' });
    const relu = creerExposition({ fichier, rediger: secours }).liste();
    expect(relu.depots).toBe(1);
    expect(relu.souvenirs[0]).toEqual(souvenir);
    expect(relu.souvenirs).toHaveLength(7);
  });

  it('numérote sans doublon des dépôts simultanés, et ne garde que les plus récents', async () => {
    const lent = (c) => new Promise((ok) => setTimeout(() => ok(secours(c)), 5));
    const mur = creerExposition({ fichier: null, rediger: lent, parVisiteur: 50, gardes: 10 });
    const faits = await Promise.all(Array.from({ length: 14 }, () => mur.deposer(CHOIX, { visiteur: 'b' })));
    expect(new Set(faits.map((f) => f.souvenir.numero)).size).toBe(14);
    const { souvenirs, depots } = mur.liste();
    expect(depots).toBe(14);
    expect(souvenirs).toHaveLength(12);
    expect(souvenirs.filter((s) => s.id.startsWith('futur-'))).toHaveLength(10);
  });

  it('est branché sur le site, à côté du compteur des réveils', async () => {
    const app = createApp({ logger: { info() {}, warn() {}, error() {} } });
    const choix = await request(app).get('/api/souvenirs-futur/choix');
    expect(choix.status).toBe(200);
    expect(choix.body.etapes).toHaveLength(4);
    const mur = await request(app).get('/api/souvenirs-futur');
    expect(mur.body.souvenirs.length).toBeGreaterThanOrEqual(6);
    expect((await request(app).post('/api/souvenirs-futur').send({ choix: {} })).status).toBe(400);
  });

  it('répond au site : choix, mur, dépôt, refus et limites', async () => {
    const app = express();
    app.use(express.json());
    const logger = { info: vi.fn() };
    const mur = creerExposition({ fichier: null, rediger: secours, parVisiteur: 2, parJour: 3 });
    routesExposition(app, { exposition: mur, visiteurDe: (req) => req.headers['x-visiteur'] ?? 'x', logger });
    const choix = await request(app).get('/api/souvenirs-futur/choix');
    expect(choix.body.titre).toBe('Ton souvenir du futur');
    expect(choix.headers['cache-control']).toContain('max-age');
    expect((await request(app).get('/api/souvenirs-futur')).headers['cache-control']).toBe('no-store');
    const deposer = (corps, visiteur = 'x') => request(app).post('/api/souvenirs-futur').set('x-visiteur', visiteur).send(corps);
    for (const corps of [{}, { choix: { ...CHOIX, reussite: 'texte libre' } }]) expect((await deposer(corps)).status).toBe(400);
    const premier = await deposer({ choix: CHOIX });
    expect(premier.status).toBe(201);
    expect(premier.body.souvenir.numero).toBe('NL-EPH-0007');
    expect(logger.info).toHaveBeenCalledWith('exposition', 'Souvenir du futur déposé', { numero: 'NL-EPH-0007', par: 'secours' });
    expect((await deposer({ choix: CHOIX })).status).toBe(201);
    expect((await deposer({ choix: CHOIX })).body).toEqual({ erreur: REFUS_EXPOSITION.visiteur });
    expect((await deposer({ choix: CHOIX }, 'y')).status).toBe(201);
    expect((await deposer({ choix: CHOIX }, 'z')).body).toEqual({ erreur: REFUS_EXPOSITION.jour });
  });

  it('accroche aussi le dépôt de la borne à trois réponses', async () => {
    const app = express();
    app.use(express.json());
    routesExposition(app, { exposition: creerExposition({ fichier: null, rediger: secours }), visiteurDe: () => 'borne' });
    const { reussite, ...trois } = CHOIX;
    const r = await request(app).post('/api/souvenirs-futur').send({ choix: trois });
    expect(r.status).toBe(201);
    expect(r.body.souvenir.texte).toContain('En 2040, ');
    expect(r.body.souvenir.texte).not.toContain('undefined');
  });
});

describe('le mur hors de la 3D', () => {
  const app = express();
  const mur = creerExposition({ fichier: null, rediger: async () => ({ titre: 'La mare <revenue> & ses "voisins"', texte: TEXTE, par: 'guide' }) });
  routesExposition(app, { exposition: mur, visiteurDe: () => 'x', site: 'https://musee.test/' });

  it('s’ouvre dans un navigateur avec les cartels, du plus récent au plus ancien', async () => {
    await mur.deposer(CHOIX);
    const r = await request(app).get('/exposition').set('User-Agent', 'Mozilla/5.0').set('Accept', 'text/html');
    expect(r.status).toBe(200);
    expect(r.type).toBe('text/html');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.text).toContain('<h1>Ton souvenir du futur</h1>');
    expect(r.text).toContain('La mare &lt;revenue&gt; &amp; ses &quot;voisins&quot;');
    expect(r.text.indexOf('NL-EPH-0007')).toBeLessThan(r.text.indexOf('NL-EPH-0001'));
    expect(r.text).toContain('1 souvenir rapporté par les visiteurs.');
    expect(r.text).toContain('href="/musee/"');
    expect(r.text).toContain('imaginés pour le musée');
  });

  it('se lit au terminal sur 80 colonnes', async () => {
    const r = await request(app).get('/exposition').set('User-Agent', 'curl/8.5.0').set('Accept', '*/*');
    expect(r.type).toBe('text/plain');
    expect(r.text).toContain('NL-EPH-0001');
    expect(r.text).toContain('https://musee.test/exposition');
    expect(r.text).not.toContain('<p');
    expect(r.text.split('\n').filter((l) => displayWidth(l) > 80 && !l.includes('https://'))).toEqual([]);
  });

  it('dit que le mur attend son premier visiteur', async () => {
    const vide = express();
    routesExposition(vide, { exposition: creerExposition({ fichier: null, rediger: secours }), visiteurDe: () => 'x' });
    const r = await request(vide).get('/exposition').set('Accept', 'text/html').set('User-Agent', 'Mozilla/5.0');
    expect(r.text).toContain('premier visiteur');
  });
});

describe('la carte de partage du mur', () => {
  it('donne un titre, un résumé et l’image du musée quand le lien est partagé', () => {
    const html = pageMur({ titre: 'Ton "souvenir"', intro: 'Choisis.' }, { souvenirs: [], depots: 0 }, 'https://musee.test');
    expect(html).toContain('<meta property="og:title" content="Ton &quot;souvenir&quot;">');
    expect(html).toContain('<meta property="og:url" content="https://musee.test/exposition">');
    expect(html).toContain('<meta property="og:image" content="https://musee.test/assets/hall-musee.webp">');
    expect(html).toMatch(/<meta name="description" content="Des souvenirs imaginés[^"]+">/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(pageMur({ titre: 'T', intro: 'I' }, { souvenirs: [], depots: 2 })).toContain('content="https://nuitlucide.fr/exposition"');
  });
});
