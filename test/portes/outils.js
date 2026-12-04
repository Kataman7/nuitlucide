// Aides communes aux tests : un musée de fixtures, une application minimale et des appels JSON-RPC.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createLogger } from '../../src/logs/logger.js';
import { cartelDeSecours, creerExposition } from '../../src/mcp/exposition.js';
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
  // Jamais le vrai service pour les cartels : le conservateur de secours écrit à sa place.
  const exposition = options.exposition ?? creerExposition({ fichier: path.join(dossier, 'exposition.json'), logger, rediger: async (c) => ({ ...cartelDeSecours(c), par: 'secours' }) });
  const app = express();
  app.use(express.json());
  mountMcp(app, { logger, musee: musee(), souvenirs, visites, site: 'https://musee.test/', ...options, exposition });
  return { app, logger, souvenirs, exposition, dossier };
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
