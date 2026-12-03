// Journal d'erreurs exploitable par un admin (défi « Un café, deux sucres,
// trois erreurs dans les logs »). Chaque entrée dit QUAND, OÙ (composant,
// route), QUOI (message, pile), POUR QUI (requête) et donne un code court
// que l'utilisateur peut transmettre au support.
import { randomBytes } from 'node:crypto';
import { appendFile } from 'node:fs/promises';

const LEVELS = ['debug', 'info', 'warn', 'error'];

export const shortId = () => randomBytes(3).toString('hex').toUpperCase();

export function createLogger({ capacity = 1000, file = null, now = () => new Date() } = {}) {
  const entries = [];

  function write(level, component, message, context = {}) {
    if (!LEVELS.includes(level)) throw new RangeError(`niveau inconnu : ${level}`);
    const entry = {
      id: context.id ?? shortId(),
      ts: now().toISOString(),
      level,
      component,
      message: String(message),
      ...context,
    };
    entries.push(entry);
    if (entries.length > capacity) entries.shift();
    if (file) appendFile(file, JSON.stringify(entry) + '\n').catch(() => {});
    return entry;
  }

  function list({ level, component, q, since, limit = 200 } = {}) {
    const min = level ? LEVELS.indexOf(level) : 0;
    const needle = q ? String(q).toLowerCase() : null;
    return entries
      .filter((e) => LEVELS.indexOf(e.level) >= min)
      .filter((e) => !component || e.component === component)
      .filter((e) => !since || e.ts >= since)
      .filter((e) => !needle || JSON.stringify(e).toLowerCase().includes(needle))
      .slice(-limit)
      .reverse();
  }

  /** Vue « que s'est-il passé ? » : erreurs regroupées par cause probable. */
  function summary() {
    const groups = new Map();
    for (const e of entries) {
      if (e.level !== 'error' && e.level !== 'warn') continue;
      const key = `${e.component} | ${e.message}`;
      const g = groups.get(key) ?? {
        component: e.component,
        message: e.message,
        level: e.level,
        count: 0,
        first: e.ts,
        last: e.ts,
        lastId: e.id,
        route: e.route,
      };
      g.count += 1;
      g.last = e.ts;
      g.lastId = e.id;
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : -1));
  }

  return {
    debug: (c, m, x) => write('debug', c, m, x),
    info: (c, m, x) => write('info', c, m, x),
    warn: (c, m, x) => write('warn', c, m, x),
    error: (c, m, x) => write('error', c, m, x),
    list,
    summary,
    size: () => entries.length,
  };
}

/** Middleware : identifiant de requête + journal des requêtes lentes ou en échec. */
export function requestLogger(logger, { slowMs = 1000 } = {}) {
  return (req, res, next) => {
    req.id = req.headers['x-request-id'] || shortId();
    res.set('X-Request-Id', req.id);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const ctx = { requestId: req.id, route: `${req.method} ${req.originalUrl}`, status: res.statusCode, ms: Math.round(ms) };
      if (res.statusCode >= 500) logger.error('http', `HTTP ${res.statusCode}`, ctx);
      else if (res.statusCode >= 400 && res.statusCode !== 404) logger.warn('http', `HTTP ${res.statusCode}`, ctx);
      else if (ms > slowMs) logger.warn('http', 'Requête lente', ctx);
    });
    next();
  };
}

/** Gestionnaire d'erreurs Express : journalise et renvoie un code à transmettre. */
export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    const entry = logger.error(err.component ?? 'serveur', err.message, {
      requestId: req.id,
      route: `${req.method} ${req.originalUrl}`,
      stack: String(err.stack ?? '').split('\n').slice(0, 6).join('\n'),
    });
    res.status(err.status ?? 500).json({
      erreur: 'Une erreur est survenue.',
      code: entry.id,
      aide: `Communiquez le code ${entry.id} à l'équipe : il permet de retrouver l'incident.`,
    });
  };
}
