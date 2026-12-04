// La visite sans 3D : rendu serveur (src/musee/visite.js), route /visite et /api/musee.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { chargerMusee, lireEditions } from '../../src/data/musee.js';
import { createLogger } from '../../src/logs/logger.js';
import { dateCartel, dateLongue, esc, renderEdition, renderFalc, renderOeuvre, renderRacine, renderSalle, renderVisite, typo } from '../../src/musee/visite.js';

const musee = chargerMusee();
const editions = lireEditions();
const app = createApp({ logger: createLogger() });

describe('rendu de la visite', () => {
  it('échappe le HTML et soigne la typographie française', () => {
    expect(esc('<b>"x" & \'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
    expect(typo('Ici : « oui » ? 2 °C, 16 h')).toBe('Ici : « oui » ? 2 °C, 16 h');
    expect(esc(null)).toBe('');
  });

  it('écrit les dates en toutes lettres', () => {
    expect(dateLongue('2019-04-10')).toBe('10 avril 2019');
    expect(dateLongue('2015-12-01')).toBe('1er décembre 2015');
    expect(dateLongue('2020-12')).toBe('décembre 2020');
    expect(dateLongue('2020')).toBe('2020');
    expect(dateLongue('hier')).toBe('');
    expect(dateCartel({ type: 'futur', annee: 2034 })).toBe('Souvenir du futur, vers 2034');
    expect(dateCartel({ type: 'reelle', annee: 2018, date: null })).toBe('2018');
  });

  it('rend un souvenir du futur avec sa racine réelle, sourcée et datée', () => {
    const film = renderOeuvre(musee.oeuvre('film-trou-noir-2036'));
    expect(film).toContain('id="oeuvre-film-trou-noir-2036"');
    expect(film).toContain('data-reveil="film-trou-noir-2036"');
    expect(film).toContain('cartel-futur');
    expect(film).toContain('Souvenir du futur, vers 2036');
    expect(film).toContain('<span class="racine-mot" data-i18n="sesRacines">Ses racines</span> La première image d’un trou noir, 10 avril 2019');
    expect(film).toContain('href="https://www.eso.org/public/news/eso1907/"');
    expect(film).toContain('<summary data-i18n="histoireVraie">L’histoire vraie</summary>');
    expect(film).toContain('src="/assets/oeuvres/trou-noir-2019-800.webp"');
    expect(film).toContain('Event Horizon Telescope Collaboration, CC BY 4.0');
    // Pas de repère (aside) dans un cartel : axe le refuse, et 24 repères du même nom égareraient le lecteur d'écran.
    expect(film).toContain('<div class="cartel-racine">');
    expect(film).not.toContain('<aside');
  });

  it('rend un souvenir inventé de toutes pièces avec son visuel, sans racine', () => {
    const futur = renderOeuvre(musee.oeuvre('tuile-mer-2034'));
    expect(futur).toContain('cartel-futur');
    expect(futur).toContain('src="/assets/futur-tuile-dessalement-800.webp"');
    expect(futur).toContain('rien ne prouve encore');
    expect(futur).not.toContain('cartel-racine');
    expect(renderRacine({ titre: 'T', annee: 2010, qui: 'Q', resume: 'R', texte: 'X' })).toContain('T, 2010');
  });

  it('propose la lecture facile à déplier, qui rappelle d’abord que le souvenir est imaginé', () => {
    const html = renderFalc({ type: 'futur', falc: 'Une tuile. Elle boit la mer.' });
    expect(html).toContain('<details class="cartel-falc"><summary data-i18n="lectureFacile">Lecture facile</summary>');
    expect(html).toContain('C’est un souvenir du futur. Il n’est pas encore arrivé.');
    expect(html).toContain('<p>Une tuile. Elle boit la mer.</p>');
    expect(renderFalc({ type: 'reelle', falc: 'A. B.' })).not.toContain('souvenir du futur');
    expect(renderFalc({ type: 'futur' })).toBe('');
  });

  it('rend les éditions de la Nuit de l’Info, chiffres absents compris', () => {
    expect(renderEdition(editions.find((e) => e.annee === 2007))).toContain('1re édition');
    expect(renderEdition(editions.find((e) => e.annee === 2025))).toMatch(/6 177 participants/);
    expect(renderEdition(editions.find((e) => e.annee === 2026))).toContain('En cours');
    expect(renderEdition({ annee: 2030, edition: 24, theme: null, participants: null, source: 'https://x' })).toContain('Chiffres absents');
  });

  it('donne aux salles spéciales leur action', () => {
    expect(renderSalle(musee.salle('guide'), [])).toContain('id="guide"');
    expect(renderSalle(musee.salle('machine'), [])).toContain('href="/machine"');
    expect(renderSalle(musee.salle('labo'), [])).toContain('href="/labo/"');
    expect(renderSalle(musee.salle('nuit-info'), [], editions)).toContain('id="edition-2007"');
    expect(renderSalle(musee.salle('nuit-info'), [])).not.toContain('visite-editions');
  });

  it('rend toute la visite : un h1, toutes les salles sauf le hall, toutes les œuvres', () => {
    const html = renderVisite(musee, editions);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<html lang="fr">');
    for (const s of musee.salles.filter((x) => x.id !== 'hall' && x.type !== 'couloir')) expect(html).toContain(`id="salle-${s.id}"`);
    expect(html).not.toContain('id="salle-hall"');
    expect(html).not.toContain('id="salle-galerie"');
    for (const o of musee.oeuvres) expect(html).toContain(`id="oeuvre-${o.id}"`);
    expect(html).toContain(`/ ${musee.oeuvres.length} souvenirs réveillés`);
  });

  it('dit dès l’entrée que le musée est en 2046 et que ses racines se vérifient', () => {
    const html = renderVisite(musee, editions);
    expect(html).toContain('Nous sommes en 2046.');
    expect(html).toContain(`Les ${musee.oeuvres.length} souvenirs du musée sont des réussites de 2026 à 2046`);
    expect(html).toContain(`${musee.oeuvres.filter((o) => o.racine).length} d’entre eux gardent leurs racines`);
  });

  it('finit sur la baie d’observation, qui renvoie vers la Terre dans le musée en 3D', () => {
    const html = renderVisite(musee, editions);
    expect(html).toContain('id="salle-baie"');
    expect(html).toContain('la Terre de 2046');
    expect(html).toContain('Voir la Terre depuis la baie, dans le musée en 3D');
    // Le mur de l'exposition se lit aussi sans 3D.
    expect(html).toContain('<a class="bouton-second" href="/exposition">Lire le mur « Ton souvenir du futur »</a>');
  });

  it('mène à la page de sobriété depuis son pied de page', () => {
    expect(renderVisite(musee, editions)).toContain('<a href="/sobriete" data-i18n="sobriete">Sobriété</a>');
  });

  it('ouvre la salle de jeu des souvenirs, avec la machine à portée de main', () => {
    const html = renderVisite(musee, editions);
    expect(html).toContain('id="salle-casino"');
    expect(html).toContain('On n’y mise que des jetons gagnés en visitant');
    expect(html).toContain('href="/machine">Ou tirer la machine à souvenirs ici</a>');
  });
});

describe('routes du musée', () => {
  it('/visite sert la page, revalidée à chaque visite', async () => {
    const res = await request(app).get('/visite');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('Visite sans 3D');
  });

  it('/api/musee renvoie les salles et les œuvres', async () => {
    const res = await request(app).get('/api/musee');
    expect(res.status).toBe(200);
    expect(res.body.salles).toHaveLength(musee.salles.length);
    expect(res.body.oeuvres.map((o) => o.id)).toContain('film-trou-noir-2036');
  });
});
