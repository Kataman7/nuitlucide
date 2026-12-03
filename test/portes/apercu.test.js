// Un lien partagé doit montrer son titre et son image : les robots d'aperçu envoient « */* » comme
// curl, mais c'est dans la page qu'ils lisent la carte.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { aiguiller } from '../../edge/aiguillage.js';
import { createApp } from '../../src/app.js';
import { isTerminalClient } from '../../src/render/negotiate.js';

const ROBOTS = [
  ['Discord', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'],
  ['LinkedIn', 'LinkedInBot/1.0 (compatible; Mozilla/5.0; +http://www.linkedin.com)'],
  ['Facebook et iMessage', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'],
  ['X', 'Twitterbot/1.0'],
  ['Slack', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'],
  ['Telegram', 'TelegramBot (like TwitterBot)'],
  ['WhatsApp', 'WhatsApp/2.23.20.0 A'],
];

const demande = (agent, query = {}) => ({ query, headers: { 'user-agent': agent, accept: '*/*' } });

describe.each(ROBOTS)('le robot d’aperçu de %s', (_nom, agent) => {
  it('reçoit la page, à l’edge comme au serveur', () => {
    expect(isTerminalClient(demande(agent))).toBe(false);
    const url = new URL('https://nuitlucide.fr/');
    expect(aiguiller({ methode: 'GET', url, entetes: new Headers(demande(agent).headers) })).toEqual({ type: 'statique' });
  });
});

describe('le terminal garde son texte', () => {
  it.each(['curl/8.5.0', 'Wget/1.21.4', 'HTTPie/3.2.2', 'curl/8 nuitlucide-secours-bot'])('%s', (agent) => {
    expect(isTerminalClient(demande(agent))).toBe(true);
  });

  it('même sous un nom de robot quand le texte est demandé', () => {
    expect(isTerminalClient(demande(ROBOTS[0][1], { format: 'text' }))).toBe(true);
  });
});

describe('l’accueil vu par un robot d’aperçu', () => {
  it('porte le titre et l’image de la carte', async () => {
    const r = await request(createApp()).get('/').set('User-Agent', ROBOTS[0][1]).set('Accept', '*/*');
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.text).toContain('property="og:title"');
    expect(r.text).toContain('property="og:image"');
  });
});

describe('la carte du labo', () => {
  it('annonce son titre, sa question et une image que le site sert vraiment', async () => {
    const app = createApp();
    const r = await request(app).get('/labo/').set('User-Agent', ROBOTS[1][1]).set('Accept', '*/*');
    expect(r.headers['content-type']).toContain('text/html');
    const carte = Object.fromEntries([...r.text.matchAll(/<meta property="og:(\w+)" content="([^"]+)">/g)].map((m) => [m[1], m[2]]));
    expect(carte.title).toBe('Le labo de vérification · Nuit Lucide');
    expect(carte.url).toBe('https://nuitlucide.fr/labo/');
    const image = new URL(carte.image);
    expect(image.origin).toBe('https://nuitlucide.fr');
    expect((await request(app).get(image.pathname)).headers['content-type']).toBe('image/webp');
  });
});
