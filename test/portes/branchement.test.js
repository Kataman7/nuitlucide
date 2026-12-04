// L'adresse du serveur MCP ouverte par un humain : la même explication au navigateur et au terminal,
// sans rien changer pour un client MCP.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { NOMS_OUTILS } from '../../src/mcp/mcp.js';
import { OUTILS_EN_CLAIR } from '../../src/render/branchement.js';
import { displayWidth } from '../../src/render/terminal.js';
import { appMcp } from './outils.js';

const NAVIGATEUR = { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'Mozilla/5.0' };
const CURL = { Accept: '*/*', 'User-Agent': 'curl/8.9.1' };
const ouvrir = (entetes) => request(appMcp().app).get('/mcp').set(entetes);

describe('l’adresse du serveur MCP', () => {
  it('explique chaque outil du serveur, et seulement ceux-là', () => {
    expect(Object.keys(OUTILS_EN_CLAIR)).toEqual(NOMS_OUTILS);
  });

  it('montre au navigateur comment s’y brancher', async () => {
    const r = await ouvrir(NAVIGATEUR);
    expect(r.status).toBe(200);
    expect(r.headers.vary).toContain('Accept');
    expect(r.text).toContain('<h1>Brancher un assistant sur le musée</h1>');
    expect(r.text).toContain('&quot;url&quot;: &quot;https://musee.test/mcp&quot;');
    expect(r.text).toContain('"method":"tools/list"'.replaceAll('"', '&quot;'));
    expect(r.text.match(/<li><code>/g)).toHaveLength(NOMS_OUTILS.length);
    expect(r.text).toContain('<meta property="og:url" content="https://musee.test/mcp">');
    expect(r.text).toContain('tabindex="0" role="region"');
  });

  it('dit la même chose au terminal, en 80 colonnes', async () => {
    const r = await ouvrir(CURL);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/plain');
    expect(r.text).toContain('BRANCHER UN ASSISTANT SUR LE MUSÉE');
    expect(r.text).toContain('curl -s https://musee.test/mcp \\');
    for (const nom of NOMS_OUTILS) expect(r.text).toContain(nom);
    for (const ligne of r.text.split('\n')) expect(displayWidth(ligne)).toBeLessThanOrEqual(80);
  });

  it('reste fermée à qui demande un flux ou ne se présente pas', async () => {
    for (const entetes of [{ ...NAVIGATEUR, Accept: 'text/event-stream' }, { ...CURL, Accept: 'application/json, text/event-stream' }, {}]) {
      const r = await ouvrir(entetes);
      expect(r.status, JSON.stringify(entetes)).toBe(405);
      expect(r.body.error.message).toContain('POST /mcp');
    }
  });
});
