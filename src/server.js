import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { creerManette } from './manette/manette.js';
import { loadStore } from './data/store.js';
import { createLogger } from './logs/logger.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Démarre le serveur. Exporté pour être testé : SonarCloud compte ce fichier
 * dans la couverture, comme tout le code du dépôt.
 */
export function start({
  port = Number(process.env.PORT) || 3000,
  // En production, HOST=127.0.0.1 : seul le proxy HTTPS (Caddy) parle au serveur.
  host = process.env.HOST,
  logFile = process.env.LOG_FILE ?? null,
  handleProcessErrors = true,
  quitter = (code) => process.exit(code),
} = {}) {
  const logger = createLogger({ file: logFile });
  const store = loadStore(path.join(here, 'data', 'items.json'));
  const app = createApp({ store, logger });

  if (handleProcessErrors) {
    process.on('unhandledRejection', (r) => logger.error('process', String(r?.message ?? r), { stack: String(r?.stack ?? '') }));
    process.on('uncaughtException', (e) => {
      logger.error('process', e.message, { stack: String(e.stack ?? '') });
      // Après une exception non rattrapée, l'état du processus est incertain :
      // on s'arrête proprement et systemd relance (Restart=always).
      quitter(1);
    });
  }

  const server = app.listen(port, host, () => logger.info('serveur', `Écoute sur le port ${server.address().port}`));

  // Manette : seule demande de WebSocket acceptée. Toute autre est coupée net.
  const manette = creerManette();
  server.on('upgrade', (req, socket, tete) => {
    if (!manette.upgrade(req, socket, tete)) socket.destroy();
  });
  server.on('close', () => manette.fermer());
  return { server, logger, manette };
}

const lanceDirectement = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (lanceDirectement) start();
