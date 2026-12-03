// L'accueil du terminal : « curl -sL nuitlucide.fr » doit raconter le musée, sur 80 colonnes.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee } from '../../src/data/musee.js';
import { createLogger } from '../../src/logs/logger.js';
import { lignesOeuvre, pageAccueil } from '../../src/render/accueil.js';
import { sansBarreFinale } from '../../src/render/adresse.js';
import { displayWidth, WIDTH, wrap } from '../../src/render/terminal.js';

const SITE = 'https://nuitlucide.fr';
const CURL = { 'User-Agent': 'curl/8.5.0', Accept: '*/*' };
const musee = chargerMusee();
const page = pageAccueil(musee, { site: `${SITE}/` });
const aPlat = page.replace(/\s+/g, ' ');

describe('adresse du site', () => {
  it.each([
    ['https://nuitlucide.fr', 'https://nuitlucide.fr'],
    ['https://nuitlucide.fr///', 'https://nuitlucide.fr'],
    [`http://localhost:3000/a/b${'/'.repeat(5000)}`, 'http://localhost:3000/a/b'],
    ['', ''],
  ])('retire les barres finales', (avant, apres) => {
    expect(sansBarreFinale(avant)).toBe(apres);
  });
});

describe('accueil du terminal', () => {
  it('tient sur 80 colonnes, sans HTML', () => {
    const trop = page.split('\n').filter((l) => displayWidth(l) > WIDTH);
    expect(trop).toEqual([]);
    expect(page).not.toMatch(/<html|<body|<div/i);
  });

  it('propose deux commandes qui répondent vraiment : une salle, puis un cartel', async () => {
    const commandes = [...page.matchAll(/curl -sL https:\/\/nuitlucide\.fr(\/(?:salle|oeuvre)\/\S+)/g)].map((m) => m[1]);
    expect(commandes.map((c) => c.split('/')[1])).toEqual(['salle', 'oeuvre']);
    const app = createApp({ logger: createLogger() });
    for (const chemin of commandes) expect((await request(app).get(chemin).set(CURL)).status).toBe(200);
  });

  it('porte le titre, l’univers et les heures d’ouverture', () => {
    expect(page).toContain('NUIT LUCIDE');
    expect(page).toContain('Ouvert de 16h39 à 8h01.');
    expect(aPlat).toContain('ta lampe les réveille');
  });

  it('liste chaque salle et chaque œuvre, avec son année et sa phrase', () => {
    for (const s of musee.salles.filter((x) => x.type !== 'accueil')) expect(aPlat).toContain(s.nom);
    for (const o of musee.oeuvres) {
      expect(aPlat).toContain(String(o.annee));
      expect(aPlat).toContain(o.titre.replace(/\s+/g, ' '));
      expect(aPlat).toContain(o.resume.replace(/\s+/g, ' '));
      expect(aPlat).toContain((o.racine?.titre ?? o.titre).replace(/\s+/g, ' '));
    }
  });

  const petit = (oeuvres) => pageAccueil({ oeuvres, salles: [{ id: 's', nom: 'Salle', type: 'theme' }], oeuvresDe: () => oeuvres }, { site: SITE }).replace(/\s+/g, ' ');

  it('raconte un musée de souvenirs, avec la racine réelle sous chacun', () => {
    const futur = petit([{ annee: 2031, type: 'futur', titre: 'Un titre', resume: 'Une phrase.', racine: { titre: 'Un fait', annee: 2020 } }]);
    expect(futur).toContain('Il fait nuit, en 2046 : 1 souvenirs');
    expect(futur).toContain('Né d’un fait réel : Un fait (2020).');
    expect(futur).toContain('Ces souvenirs sont imaginés, et 1 d’entre eux est né d’une réussite bien réelle, notée dessous.');
    const sans = petit([{ annee: 2031, type: 'futur', titre: 'T', resume: 'r' }, { annee: 2032, type: 'futur', titre: 'U', resume: 's' }]);
    expect(sans).toContain('Ces souvenirs sont imaginés.');
    const deux = petit([1, 2].map((n) => ({ annee: 2030 + n, type: 'futur', titre: `T${n}`, resume: 'r', racine: { titre: `F${n}` } })));
    expect(deux).toContain('et 2 d’entre eux sont nés d’une réussite');
    expect(futur).not.toContain('2031*');
  });

  it('garde l’étoile quand des faits côtoient les souvenirs imaginés', () => {
    const melange = petit([{ annee: 2019, type: 'reelle', titre: 'Fait', resume: 'x' }, { annee: 2031, type: 'futur', titre: 'Rêve', resume: 'y', racine: { titre: 'Racine sans année' } }]);
    expect(melange).toContain('2031* Rêve');
    expect(melange).toContain('Né d’un fait réel : Racine sans année.');
    expect(melange).toContain('Une étoile (*)');
  });

  it('marque les souvenirs imaginés et aligne les phrases sous le titre', () => {
    const [premiere, seconde] = lignesOeuvre({ annee: 2031, type: 'futur', titre: 'Un titre', resume: 'Une phrase.' });
    expect(premiere).toBe('  2031* Un titre');
    expect(seconde).toBe('        Une phrase.');
    expect(lignesOeuvre({ annee: 2019, type: 'reelle', titre: 'Autre', resume: 'x' })[0]).toBe('  2019  Autre');
  });

  it('donne les adresses utiles et la façon de brancher le serveur MCP', () => {
    for (const chemin of ['/musee/', '/visite', '/labo', '/mcp', '/api/souvenirs']) expect(page).toContain(`${SITE}${chemin}`);
    expect(page).toContain('claude mcp add --transport http nuit-lucide \\');
    expect(page).toContain('"method":"tools/list"');
    expect(page).not.toContain(`${SITE}//`);
  });

  it('ne laisse rien du squelette', () => {
    expect(page).not.toMatch(/Exemple|NOTRE APPLICATION|api\/items|elements\//i);
  });
});

describe('coupure des lignes en français', () => {
  it('ne laisse jamais un deux-points ou un guillemet orphelin', () => {
    expect(wrap('Une question : la voici', 12)).toEqual(['Une', 'question :', 'la voici']);
    expect(wrap('Le mot « nuit » dort', 9)).toEqual(['Le mot', '« nuit »', 'dort']);
    expect(wrap('url?q=1 ?q=2', 40)).toEqual(['url?q=1 ?q=2']);
  });
});

describe('route /', () => {
  const app = createApp({ logger: createLogger(), publicUrl: SITE });

  it('répond la même page à curl, et laisse le navigateur à la page web', async () => {
    const texte = await request(app).get('/').set(CURL);
    expect(texte.status).toBe(200);
    expect(texte.type).toBe('text/plain');
    expect(texte.text).toBe(page);
    const web = await request(app).get('/').set({ 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' });
    expect(web.type).toBe('text/html');
  });

  it('une adresse inconnue renvoie vers l’accueil et la visite', async () => {
    const r = await request(app).get('/elements/1').set(CURL);
    expect(r.status).toBe(404);
    expect(r.text.replace(/\s+/g, ' ')).toContain('Essaie / ou /visite.');
  });
});

describe('accueil du terminal d’un musée encore vide', () => {
  it('ne propose aucune commande vers une salle sans cartel', () => {
    const vide = { salles: [{ id: 'reserve', nom: 'La réserve', description: 'En préparation.', type: 'theme' }], oeuvres: [], oeuvresDe: () => [] };
    const texte = pageAccueil(vide, { site: SITE });
    expect(texte).not.toContain('Entrer dans une salle');
    expect(texte).not.toContain('/oeuvre/');
    expect(texte).toContain('La réserve : En préparation.');
    expect(texte).toContain(`claude mcp add --transport http nuit-lucide`);
  });
});
