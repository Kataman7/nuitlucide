// Aides communes aux tests : un musée de fixtures, une application minimale et des appels JSON-RPC.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createLogger } from '../../src/logs/logger.js';
import { mountMcp } from '../../src/mcp/mcp.js';
import { chargerMusee } from '../../src/mcp/musee.js';
import { creerSouvenirs } from '../../src/mcp/souvenirs.js';
import { creerVisites } from '../../src/mcp/visites.js';
import { dossierTemporaire } from './dossier.js';

export { dossierTemporaire };
export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const musee = () => chargerMusee({ dossier: FIXTURES });

export function appMcp(options = {}) {
  const logger = createLogger();
  const dossier = dossierTemporaire();
  const souvenirs = options.souvenirs ?? creerSouvenirs({ fichier: path.join(dossier, 'souvenirs.json'), logger });
  const visites = options.visites ?? creerVisites({ fichier: path.join(dossier, 'visites.json'), logger });
  const app = express();
  app.use(express.json());
  mountMcp(app, { logger, musee: musee(), souvenirs, visites, site: 'https://musee.test/', ...options });
  return { app, logger, souvenirs, dossier };
}

export function rpc(app, method, params = {}) {
  return request(app)
    .post('/mcp')
    .set('Accept', 'application/json, text/event-stream')
    .set('Content-Type', 'application/json')
    .send({ jsonrpc: '2.0', id: 1, method, params });
}

export async function outil(app, name, args = {}) {
  const r = await rpc(app, 'tools/call', { name, arguments: args });
  const resultat = r.body.result;
  const [phrase, donnees] = resultat?.content ?? [];
  return { erreur: Boolean(resultat?.isError), phrase: phrase?.text, donnees: donnees ? JSON.parse(donnees.text) : undefined, brut: r.body };
}
