// Assemble l'application. Chaque brique est indépendante : on peut en
// retirer une sans casser les autres. Règle d'or : les routes lisent la
// couche données (store) et choisissent le rendu (HTML, texte, JSON, MCP).
import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger, requestLogger, errorHandler } from './logs/logger.js';
import { createAudience, shareLinks } from './analytics/audience.js';
import { explainResult } from './quality/audit.js';
import { codeValide, qrSvg, qrTexte, urlTelephone } from './manette/manette.js';
import { creerAssistant, MODELE } from './mcp/assistant.js';
import { mountMcp } from './mcp/mcp.js';
import { routeurLabo } from './labo/routes.js';
import { isTerminalClient, sendText } from './render/negotiate.js';
import { renderPage } from './render/terminal.js';
import { securite } from './securite.js';
import { chargerMusee, lireEditions, lireSite } from './data/musee.js';
import { renderVisite } from './musee/visite.js';
import { renderCredits } from './musee/credits.js';
import { render404 } from './musee/erreur.js';
import { renderConfidentialite, renderMentions } from './musee/legal.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.join(here, '..', 'www');
const NODE_MODULES = path.join(here, '..', 'node_modules');

// Compare deux jetons en temps constant (empreintes de même longueur).
const empreinte = (s) => createHash('sha256').update(String(s)).digest();
export const jetonValide = (donne, attendu) => timingSafeEqual(empreinte(donne), empreinte(attendu));

export const A_REVALIDER = /\.(html|css|js|mjs|json|webmanifest)$/i;
export function entetesCache(res, chemin) {
  if (A_REVALIDER.test(chemin)) res.setHeader('Cache-Control', 'no-cache');
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createApp({ store, logger = createLogger(), audience = createAudience(), adminToken = process.env.ADMIN_TOKEN, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:3000', assistant, musee = chargerMusee(), editions = lireEditions() } = {}) {
  assistant ??= creerAssistant({ urlMcp: `${publicUrl.replace(/\/+$/, '')}/mcp`, logger });
  const app = express();
  app.disable('x-powered-by');
  app.use(securite());
  app.use(express.json({ limit: '100kb' }));
  app.use(requestLogger(logger));
  app.use(audience.middleware());

  // ---------- Accueil : même contenu pour le navigateur et pour curl ----------
  app.get('/', (req, res, next) => {
    if (!isTerminalClient(req)) return next(); // le navigateur reçoit www/index.html
    const items = store.all();
    sendText(
      res,
      renderPage({
        titre: 'Nuit de l’Info 2026 — notre application',
        sousTitre: 'Version terminal : même contenu, mêmes données que le site.',
        sections: [
          { titre: 'Éléments', tableau: { rows: items, columns: [{ key: 'id', label: '#' }, { key: 'titre', label: 'Titre' }, { key: 'categorie', label: 'Catégorie' }, { key: 'description', label: 'Description' }] } },
          { titre: 'Aller plus loin', liste: ['curl -s <site>/api/items?q=mot   → recherche (JSON)', 'curl -s <site>/elements/1         → fiche détaillée', 'curl -s <site>/stats              → audience sans traceur'] },
        ],
        liens: [{ label: 'Site', url: publicUrl }],
      }),
    );
  });

  app.get('/elements/:id', (req, res, next) => {
    const it = store.get(req.params.id);
    if (!it) return next();
    if (!isTerminalClient(req)) return res.redirect(`/#element-${it.id}`);
    sendText(res, renderPage({ titre: it.titre, sections: [{ cadre: { titre: `Élément #${it.id}`, lignes: Object.entries(it).map(([k, v]) => `${k} : ${v}`) } }] }));
  });

  // ---------- API JSON ----------
  app.get('/api/items', (req, res) => res.json(store.search(req.query.q ?? '', { limit: Number(req.query.limit) || 50 })));
  app.get('/api/items/:id', (req, res) => {
    const it = store.get(req.params.id);
    return it ? res.json(it) : res.status(404).json({ erreur: 'introuvable' });
  });
  app.post('/api/items', (req, res) => {
    try {
      res.status(201).json(store.add(req.body));
    } catch (e) {
      res.status(400).json({ erreur: e.message });
    }
  });

  // Data Detective : le chiffre affiché + d'où il vient + ce qui change si on corrige.
  app.get('/api/confiance', (_req, res) => {
    const items = store.all();
    res.json(
      explainResult(items, (rs) => rs.length, {
        identity: (r) => String(r.titre).toLowerCase().trim(),
        required: ['titre', 'categorie'],
        rules: [{ nom: 'valeur positive', test: (r) => r.valeur === undefined || r.valeur >= 0, message: 'valeur négative' }],
      }),
    );
  });

  app.get('/api/partage', (req, res) => res.json(shareLinks(req.query.url ?? publicUrl, req.query.texte ?? 'Découvrez notre projet Nuit de l’Info')));

  // ---------- Audience sans cookie ----------
  app.get('/api/stats', (_req, res) => res.json(audience.report()));
  app.get('/stats', (req, res, next) => {
    if (!isTerminalClient(req)) return next();
    const r = audience.report();
    sendText(res, renderPage({ titre: 'Audience (sans cookie, agrégée)', sections: [{ texte: `Pages vues : ${r.total}` }, { tableau: { rows: r.parPage, columns: [{ key: 'page', label: 'Page' }, { key: 'vues', label: 'Vues' }] } }] }));
  });

  // ---------- Journal d'erreurs ----------
  app.post('/api/logs/client', (req, res) => {
    const { message = 'erreur inconnue', source, ligne, page, pile } = req.body ?? {};
    const e = logger.error('client', String(message).slice(0, 500), { page, source, ligne, pile: String(pile ?? '').slice(0, 2000), requestId: req.id });
    res.status(201).json({ code: e.id });
  });

  // Fermé par défaut : sans ADMIN_TOKEN sur le serveur, l'admin n'existe pas.
  const requireAdmin = (req, res, next) => {
    if (!adminToken) return res.status(404).json({ erreur: 'introuvable' });
    const given = req.query.token ?? req.headers['x-admin-token'] ?? '';
    return jetonValide(given, adminToken) ? next() : res.status(401).json({ erreur: 'jeton admin requis (?token=…)' });
  };

  app.get('/admin/logs', requireAdmin, (req, res) => {
    const entries = logger.list({ level: req.query.niveau, component: req.query.composant, q: req.query.q });
    const groupes = logger.summary();
    if (req.query.format === 'json') return res.json({ groupes, entries });
    if (isTerminalClient(req)) {
      return sendText(res, renderPage({
        titre: 'Journal — que s’est-il passé ?',
        sections: [
          { titre: 'Incidents regroupés', tableau: { rows: groupes, columns: [{ key: 'count', label: 'Nb' }, { key: 'component', label: 'Composant' }, { key: 'message', label: 'Message' }, { key: 'last', label: 'Dernière fois' }, { key: 'lastId', label: 'Code' }] } },
          { titre: 'Dernières entrées', tableau: { rows: entries.slice(0, 30), columns: [{ key: 'ts', label: 'Heure' }, { key: 'level', label: 'Niveau' }, { key: 'component', label: 'Composant' }, { key: 'message', label: 'Message' }, { key: 'id', label: 'Code' }] } },
        ],
      }));
    }
    const rows = entries.map((e) => `<tr class="${esc(e.level)}"><td>${esc(e.ts)}</td><td>${esc(e.level)}</td><td>${esc(e.component)}</td><td>${esc(e.route ?? e.page ?? '')}</td><td>${esc(e.message)}</td><td><code>${esc(e.id)}</code></td></tr>`).join('');
    const grp = groupes.map((g) => `<li><strong>${g.count}×</strong> [${esc(g.component)}] ${esc(g.message)} — dernière fois ${esc(g.last)} (code <code>${esc(g.lastId)}</code>)</li>`).join('');
    res.type('html').send(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>Journal</title><link rel="stylesheet" href="/styles.css"><main class="admin"><h1>Que s’est-il passé ?</h1><form><input name="q" placeholder="Code, route, message…"><select name="niveau"><option value="">tous niveaux</option><option>warn</option><option>error</option></select>${adminToken ? `<input type="hidden" name="token" value="${esc(adminToken)}">` : ''}<button>Filtrer</button></form><h2>Incidents regroupés</h2><ul>${grp || '<li>Aucun incident 🎉</li>'}</ul><h2>Entrées</h2><table><thead><tr><th>Heure</th><th>Niveau</th><th>Composant</th><th>Route / page</th><th>Message</th><th>Code</th></tr></thead><tbody>${rows}</tbody></table></main></html>`);
  });

  app.get('/sante', (_req, res) => res.json({ ok: true, uptimeS: Math.round(process.uptime()), memoireMo: Math.round(process.memoryUsage().rss / 1e6), elements: store.count() }));

  // ---------- Manette : le téléphone du visiteur pilote l'écran (src/manette/manette.js) ----------
  // La liaison temps réel passe par /manette/ws (WebSocket, branché dans server.js).
  app.get('/manette/qr.svg', (req, res) => {
    const code = String(req.query.code ?? '').toUpperCase();
    if (!codeValide(code)) return res.status(400).json({ erreur: 'code invalide' });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(qrSvg(urlTelephone(publicUrl, code)));
  });
  app.get(['/m', '/m/:code'], (req, res) => {
    if (!isTerminalClient(req)) return res.set('Cache-Control', 'no-cache').sendFile('manette.html', { root: WWW });
    sendText(res, renderPage({
      titre: 'Manette',
      sections: [
        { texte: 'Cette page transforme un téléphone en manette. Ouvrez le site sur un ordinateur, puis scannez le QR qu’il affiche. Ou scannez celui-ci pour ouvrir le site sur votre téléphone :' },
        { brut: qrTexte(publicUrl).split('\n') },
      ],
      liens: [{ label: 'Site', url: publicUrl }],
    }));
  });

  // ---------- Assistant : Claude répond en appelant notre serveur MCP (src/mcp/assistant.js) ----------
  app.get('/api/assistant', (_req, res) => res.json({ actif: assistant.actif, modele: MODELE }));
  app.post('/api/assistant', async (req, res) => {
    if (!assistant.actif) return res.status(503).json({ erreur: 'Assistant indisponible.' });
    const visiteur = String(req.headers['cf-connecting-ip'] ?? req.ip ?? 'inconnu');
    const { statut, ...corps } = await assistant.repondre(req.body?.question, req.body?.historique, visiteur);
    return res.status(statut).json(corps);
  });

  mountMcp(app, { store, logger });
  app.use(routeurLabo({ logger, site: publicUrl }));

  // ---------- Le musée : visite sans 3D rendue côté serveur, données pour la 3D et la machine ----------
  const pageVisite = renderVisite(musee, editions);
  app.get('/visite', (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(pageVisite));
  const site = lireSite();
  const pageMentions = renderMentions(site);
  const pageConfidentialite = renderConfidentialite(site);
  app.get('/mentions-legales', (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(pageMentions));
  app.get('/confidentialite', (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(pageConfidentialite));
  const pageCredits = renderCredits(musee);
  const page404 = render404();
  app.get('/credits', (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(pageCredits));
  app.get('/api/musee',(_req, res) => res.set('Cache-Control', 'no-cache').json({ salles: musee.salles, oeuvres: musee.oeuvres }));

  // Bibliothèques du navigateur servies depuis node_modules : rien de copié dans le
  // dépôt (la couverture Sonar ne compte pas leur code), rien chargé chez un tiers (RGPD).
  // Three.js : <script type="importmap"> dans index.html. Polices : @import dans styles.css.
  const vendor = (...chemin) => express.static(path.join(NODE_MODULES, ...chemin), { maxAge: '7d', fallthrough: true });
  app.use('/vendor/three/addons', vendor('three', 'examples', 'jsm'));
  app.use('/vendor/three', vendor('three', 'build'));
  app.use('/vendor/fontsource-variable', vendor('@fontsource-variable'));
  app.use('/vendor/fontsource', vendor('@fontsource'));

  // Pages, styles et scripts : revalidés à chaque visite (ETag, réponse 304 si rien n'a
  // changé), pour que le jury voie toujours la dernière version, même derrière le CDN.
  // Images et sons : cache d'une semaine, leur nom change quand leur contenu change.
  app.use(express.static(WWW, { extensions: ['html'], maxAge: '7d', setHeaders: entetesCache }));

  app.use((req, res) => {
    if (isTerminalClient(req)) return sendText(res.status(404), renderPage({ titre: '404 — page introuvable', sections: [{ texte: `Rien à l’adresse ${req.path}. Essayez / ou /api/items.` }] }));
    // Un navigateur reçoit la page « Ce souvenir s'est effacé » ; une API, du JSON.
    if (!req.path.startsWith('/api/') && req.accepts(['json', 'html']) === 'html') return res.status(404).type('html').send(page404);
    res.status(404).json({ erreur: 'introuvable', chemin: req.path });
  });
  app.use(errorHandler(logger));
  return app;
}
