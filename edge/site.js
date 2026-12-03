// Le site servi depuis l'edge. Les fichiers statiques (www/ et /vendor/) partent du
// datacenter le plus proche ; le reste (API, MCP, rendu texte pour curl…) va au serveur
// d'origine. Si l'origine tombe, le musée reste jouable : seules les parties vivantes
// s'éteignent, et les dernières lectures publiques sont resservies depuis l'edge.
import { renderSVG } from 'uqr';
import {
  ENTETES_SECURITE,
  MESSAGE_PANNE,
  aiguiller,
  cachePour,
  candidats,
  COPIES_DURABLES,
  cleDurable,
  cleSecours,
  clientTerminal,
  dureeCacheEdge,
  gardableEnSecours,
  originEnPanne,
} from './aiguillage.js';
import { ENTETE_JETON, MESSAGE_ROBOTS, SANS_JETON_PAR_JOUR, gardee, jourDe, verifierJeton } from './garde.js';
import { codeValide, origineAcceptee, tirerCode } from './manette/protocole.js';

const MARQUE = 'X-Nuitlucide-Edge';
// Qui a servi, et quel commit de main est en ligne à l'edge (passé par edge/deployer.sh).
const marque = (env, qui) => ({ [MARQUE]: qui, 'X-Nuitlucide-Version': env.VERSION_SITE ?? 'locale' });
const ESSAIS_CODE = 5;

function avecEntetes(reponse, entetes) {
  const copie = new Response(reponse.body, reponse);
  for (const [nom, valeur] of Object.entries(entetes)) copie.headers.set(nom, valeur);
  return copie;
}

const pageHtml = (reponse) => (reponse.headers.get('content-type') ?? '').includes('text/html');

// Ajoute un fragment HTML à la fin de <body>, en flux (HTMLRewriter du runtime Workers).
const ajouterAuCorps = (reponse, fragment) =>
  new HTMLRewriter()
    .on('body', {
      element(corps) {
        corps.append(fragment, { html: true });
      },
    })
    .transform(reponse);

// Attend que le visiteur soit entré dans le musée, puis branche le client du musée partagé.
export const SCRIPT_ESSAI_MULTI = `<script type="module">
import * as THREE from 'three';
const { brancherMulti } = await import('/musee/multi/multi.js');
const jeu = await new Promise((ok) => { const t = setInterval(() => { if (window.__musee) { clearInterval(t); ok(window.__musee); } }, 300); });
window.__multi = brancherMulti({ THREE, scene: jeu.moteur.scene, camera: jeu.moteur.camera, etat: jeu.etat, torche: jeu.torche, oeuvres: jeu.monde.oeuvres, reveil: jeu.reveil, tactile: jeu.moteur.tactile });
</script>`;

/**
 * @param {object} deps
 * @param {(req: Request) => Promise<Response>} [deps.versOrigine] fetch vers le serveur d'origine
 * @param {() => Cache} [deps.cacheSecours] cache de l'edge (caches.default)
 */
export function creerSite({
  versOrigine = (r, init) => fetch(r, init),
  externe = (adresse, init) => fetch(adresse, init),
  cacheSecours = () => caches.default,
  qr = renderSVG,
  code = tirerCode,
  horloge = Date.now,
  reecrire = ajouterAuCorps,
} = {}) {
  // ---------- Origine ----------
  function requeteOrigine(requete, url, env) {
    const base = env.ORIGINE ? new URL(env.ORIGINE) : url;
    if (base.host === url.host) return requete;
    const relayee = new Request(new URL(url.pathname + url.search, base), requete);
    // En préproduction l'origine a un autre nom : la page vient bien du site, on le dit à l'origine.
    if (relayee.headers.get('origin') === url.origin) relayee.headers.set('origin', base.origin);
    return relayee;
  }

  function horsLigne(url, terminal) {
    if (url.pathname.startsWith('/api/')) {
      return Response.json({ erreur: MESSAGE_PANNE, horsLigne: true }, { status: 503, headers: { 'Retry-After': '30' } });
    }
    if (terminal) return new Response(`${MESSAGE_PANNE}\n`, { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' } });
    const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nuit Lucide</title><link rel="stylesheet" href="/styles.css"><main><h1>Un instant…</h1><p>${MESSAGE_PANNE}</p><p><a href="/musee/">Entrer dans le musée</a></p></main></html>`;
    return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '30' } });
  }

  // Copie du datacenter d'abord (la plus fraîche), sinon copie durable (KV, partout).
  async function copieDeSecours(env, url, terminal, cle) {
    const locale = await cacheSecours().match(cle).catch(() => undefined);
    if (locale) return locale;
    const durable = await env.SECOURS?.getWithMetadata(cleDurable(url, terminal), 'arrayBuffer').catch(() => null);
    if (!durable?.value) return undefined;
    return new Response(durable.value, { headers: { 'Content-Type': durable.metadata?.type ?? 'text/plain; charset=utf-8' } });
  }

  // Tâche planifiée : recopie les lectures publiques de l'origine dans KV.
  async function rafraichirSecours(env) {
    const base = new URL(env.ORIGINE);
    const bilan = [];
    for (const { chemin, terminal } of COPIES_DURABLES) {
      const url = new URL(chemin, base);
      // « bot » : l'audience du serveur ne compte pas ces lectures.
      const entetes = terminal
        ? { 'user-agent': 'curl/8 nuitlucide-secours-bot', accept: '*/*' }
        : { 'user-agent': 'Mozilla/5.0 (nuitlucide-secours-bot)', accept: 'text/html,application/json' };
      try {
        const r = await versOrigine(new Request(url, { headers: entetes }));
        if (!gardableEnSecours('GET', url, r)) throw new Error(`statut ${r.status}`);
        const type = r.headers.get('content-type') ?? 'application/octet-stream';
        await env.SECOURS.put(cleDurable(url, terminal), await r.arrayBuffer(), { metadata: { type, quand: new Date().toISOString() } });
        bilan.push(`${chemin} ok`);
      } catch (e) {
        bilan.push(`${chemin} ${e.message}`);
      }
    }
    return bilan;
  }

  async function origine(requete, url, env, ctx) {
    const terminal = clientTerminal(url, requete.headers);
    let reponse = null;
    // Jamais pour curl : le cache du datacenter ne distingue pas le rendu texte du rendu page.
    const duree = terminal ? 0 : dureeCacheEdge(requete.method, url);
    try {
      reponse = await versOrigine(requeteOrigine(requete, url, env), duree ? { cf: { cacheEverything: true, cacheTtl: duree } } : undefined);
    } catch {
      reponse = null;
    }
    const cle = cleSecours(url, terminal);
    if (originEnPanne(reponse)) {
      const copie = requete.method === 'GET' ? await copieDeSecours(env, url, terminal, cle) : undefined;
      if (copie) return avecEntetes(copie, { ...marque(env, 'secours'), 'Cache-Control': 'no-cache' });
      return avecEntetes(horsLigne(url, terminal), { ...ENTETES_SECURITE, ...marque(env, 'hors-ligne') });
    }
    if (gardableEnSecours(requete.method, url, reponse)) {
      const copie = new Response(reponse.clone().body, {
        status: 200,
        headers: { 'Content-Type': reponse.headers.get('content-type') ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=604800' },
      });
      ctx.waitUntil(cacheSecours().put(cle, copie).catch(() => undefined));
    }
    return reponse;
  }

  // ---------- Essai du musée partagé avant son intégration au moteur ----------
  // Seulement là où MULTI_ESSAI est posé (préproduction), sur /musee/?multi=… : le client est
  // branché sur le jeu déjà lancé (window.__musee), sans toucher aux fichiers du moteur.
  const essaiMulti = (env, url, fichier) => env.MULTI_ESSAI === '1' && fichier === '/musee/index.html' && url.searchParams.has('multi');
  function injecterMulti(reponse) {
    const sansCache = new Response(reponse.body, reponse);
    sansCache.headers.delete('etag');
    sansCache.headers.set('Cache-Control', 'no-store');
    return reecrire(sansCache, SCRIPT_ESSAI_MULTI);
  }

  // ---------- Fichiers statiques ----------
  // La liste écrite par edge/construire.js, lue une fois par instance ; sans elle, on essaie.
  let liste = null;
  function fichiersConnus(env, url) {
    liste ??= env.ASSETS.fetch(new Request(new URL('/_fichiers.json', url)))
      .then((r) => (r.ok ? r.json() : null))
      .then((l) => (Array.isArray(l) ? new Set(l) : null))
      .catch(() => null);
    return liste;
  }

  async function statique(requete, url, env, ctx) {
    // Un seul candidat (/, /musee/, fichier avec extension) : on le lit directement, sans
    // attendre la liste, ce qui épargne une lecture au premier passage d'un visiteur.
    const tous = candidats(url.pathname);
    const connus = tous.length > 1 ? await fichiersConnus(env, url) : null;
    const essais = tous.filter(({ fichier }) => !connus || connus.has(fichier));
    for (const { fichier, rediriger } of essais) {
      const reponse = await env.ASSETS.fetch(new Request(new URL(fichier, url), { method: requete.method, headers: requete.headers }));
      if (reponse.status === 404) continue;
      if (rediriger) return Response.redirect(new URL(rediriger + url.search, url).toString(), 301);
      const page = pageHtml(reponse);
      if (requete.method === 'GET' && reponse.status === 200 && page) compterVue(requete, url, env, ctx);
      // Une page a aussi une version texte pour curl, à la même adresse.
      const negociation = page ? { Vary: 'Accept, User-Agent' } : {};
      const servie = avecEntetes(reponse, { ...ENTETES_SECURITE, ...negociation, 'Cache-Control': cachePour(fichier), ...marque(env, 'statique') });
      return essaiMulti(env, url, fichier) ? injecterMulti(servie) : servie;
    }
    return origine(requete, url, env, ctx); // pas de fichier : peut-être une route du serveur
  }

  // L'audience sans cookie est comptée par le serveur : on lui signale la page vue,
  // en tâche de fond (un octet demandé), sans retarder le visiteur.
  function compterVue(requete, url, env, ctx) {
    const entetes = new Headers({ accept: 'text/html', range: 'bytes=0-0' });
    for (const nom of ['user-agent', 'dnt']) if (requete.headers.has(nom)) entetes.set(nom, requete.headers.get(nom));
    const signal = requeteOrigine(new Request(url, { headers: entetes }), url, env);
    ctx.waitUntil(
      Promise.resolve()
        .then(() => versOrigine(signal))
        .then((r) => r.body?.cancel())
        .catch(() => undefined),
    );
  }

  // ---------- Manette ----------
  // ---------- Musée partagé ----------
  // Remplit instance-1, puis instance-2… (409 = pleine). Au-delà, 503 : le visiteur reste en solo.
  // Compteur en direct : lucioles connectées au musée partagé, toutes instances confondues.
  // Gardé 15 s dans le cache du datacenter : au plus une tournée des instances par 15 s.
  async function lucioles(url, env, ctx) {
    const cle = `${url.origin}/__edge/lucioles`;
    const garde = await cacheSecours().match(cle).catch(() => undefined);
    if (garde) return avecEntetes(garde, { ...marque(env, 'lucioles') });
    const max = env.INSTANCES ? Number(env.MULTI_INSTANCES ?? 4) : 0;
    const comptes = await Promise.all(
      Array.from({ length: max }, (_, k) =>
        env.INSTANCES.get(env.INSTANCES.idFromName(`instance-${k + 1}`))
          .fetch(new Request('https://instance/compte'))
          .then((r) => r.json())
          .then((c) => c.n ?? 0)
          .catch(() => 0),
      ),
    );
    const corps = { lucioles: comptes.reduce((a, b) => a + b, 0), depuis: new Date(horloge()).toISOString() };
    const reponse = Response.json(corps, { headers: { 'Cache-Control': 'public, max-age=15' } });
    ctx.waitUntil(cacheSecours().put(cle, reponse.clone()).catch(() => undefined));
    return avecEntetes(reponse, { ...ENTETES_SECURITE, ...marque(env, 'lucioles') });
  }

  async function multiSocket(requete, url, env) {
    if (requete.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    if (!origineAcceptee(requete.headers.get('origin'), url.host)) return new Response('origine refusée', { status: 403 });
    const max = env.INSTANCES ? Number(env.MULTI_INSTANCES ?? 4) : 0;
    for (let k = 1; k <= max; k++) {
      const instance = env.INSTANCES.get(env.INSTANCES.idFromName(`instance-${k}`));
      const reponse = await instance.fetch(new Request('https://instance/', requete));
      if (reponse.status !== 409) return reponse;
    }
    return new Response('musée partagé complet', { status: 503 });
  }

  // ---------- Tables de blackjack ----------
  // ?table=k vise une table précise (celle devant laquelle on s'assoit en 3D) ; sinon le Worker
  // remplit table-1, table-2… Une table pleine répond 409 ; au-delà, 503.
  async function casinoSocket(requete, url, env) {
    if (requete.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    if (!origineAcceptee(requete.headers.get('origin'), url.host)) return new Response('origine refusée', { status: 403 });
    const max = env.TABLES ? Number(env.CASINO_TABLES ?? 8) : 0;
    const voulue = Number(url.searchParams.get('table'));
    const essais = Number.isInteger(voulue) && voulue >= 1 && voulue <= max ? [voulue] : Array.from({ length: max }, (_, k) => k + 1);
    for (const k of essais) {
      const table = env.TABLES.get(env.TABLES.idFromName(`table-${k}`));
      const reponse = await table.fetch(new Request('https://table/', requete));
      if (reponse.status !== 409) return reponse;
    }
    return new Response('tables complètes', { status: 503 });
  }

  async function manetteSocket(requete, url, env) {
    if (requete.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    if (!origineAcceptee(requete.headers.get('origin'), url.host)) return new Response('origine refusée', { status: 403 });
    const role = url.searchParams.get('role');
    const salon = (nom, params) => {
      const stub = env.SALONS.get(env.SALONS.idFromName(nom));
      return stub.fetch(new Request(`https://salon/?${new URLSearchParams(params)}`, requete));
    };
    if (role !== 'ecran') {
      const demande = String(url.searchParams.get('code') ?? '').toUpperCase();
      return salon(codeValide(demande) ? demande : '-', { role: role ?? '', code: demande });
    }
    for (let essai = 0; essai < ESSAIS_CODE; essai++) {
      const nouveau = code();
      const reponse = await salon(nouveau, { role: 'ecran', code: nouveau });
      if (reponse.status !== 409) return reponse;
    }
    return new Response('aucun salon libre', { status: 503 });
  }

  function manetteQr(url, env) {
    const demande = String(url.searchParams.get('code') ?? '').toUpperCase();
    if (!codeValide(demande)) return Response.json({ erreur: 'code invalide' }, { status: 400, headers: ENTETES_SECURITE });
    const svg = qr(`${url.origin}/m/${demande}`, { border: 2, pixelSize: 8, ecc: 'M' });
    return new Response(svg, { headers: { ...ENTETES_SECURITE, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store', ...marque(env, 'manette') } });
  }

  async function manettePage(requete, url, env) {
    const reponse = await env.ASSETS.fetch(new Request(new URL('/manette.html', url), { method: requete.method, headers: requete.headers }));
    return avecEntetes(reponse, { ...ENTETES_SECURITE, 'Cache-Control': 'no-cache', ...marque(env, 'manette') });
  }

  // ---------- Garde du guide (edge/garde.js) ----------
  async function garderGuide(requete, url, env, ctx) {
    // Sans secret ni compteur déployés, la garde est absente : tout passe, comme avant.
    if (!env.TURNSTILE_SECRET || !env.COMPTEUR) return origine(requete, url, env, ctx);
    const jeton = requete.headers.get(ENTETE_JETON);
    const humain = await verifierJeton({ jeton, secret: env.TURNSTILE_SECRET, ip: requete.headers.get('cf-connecting-ip'), appeler: externe });
    if (!humain) {
      const compteur = env.COMPTEUR.get(env.COMPTEUR.idFromName('guide'));
      const corps = JSON.stringify({ jour: jourDe(horloge()), max: SANS_JETON_PAR_JOUR });
      const { autorise } = await compteur
        .fetch(new Request('https://compteur/', { method: 'POST', body: corps }))
        .then((r) => r.json())
        .catch(() => ({ autorise: true })); // compteur indisponible : on laisse passer
      if (!autorise) return Response.json({ erreur: MESSAGE_ROBOTS }, { status: 429, headers: { ...ENTETES_SECURITE, ...marque(env, 'garde') } });
    }
    const relayee = new Request(requete);
    relayee.headers.delete(ENTETE_JETON);
    // Dit au navigateur (et au jury) si la question est passée avec un jeton vérifié.
    return avecEntetes(await origine(relayee, url, env, ctx), { 'X-Nuitlucide-Garde': humain ? 'jeton' : 'sans-jeton' });
  }

  // ---------- Point d'entrée ----------
  async function servir(requete, env, ctx) {
    const url = new URL(requete.url);
    const route = aiguiller({ methode: requete.method, url, entetes: requete.headers, manetteEdge: env.MANETTE !== 'origine' });
    switch (route.type) {
      case 'redirection':
        return Response.redirect(route.vers, 301);
      case 'statique':
        return statique(requete, url, env, ctx);
      case 'manette-socket':
        return manetteSocket(requete, url, env);
      case 'casino-socket':
        return casinoSocket(requete, url, env);
      case 'lucioles':
        return lucioles(url, env, ctx);
      case 'multi-socket':
        return multiSocket(requete, url, env);
      case 'manette-qr':
        return manetteQr(url, env);
      case 'manette-page':
        return manettePage(requete, url, env);
      default:
        return gardee(requete.method, url) ? garderGuide(requete, url, env, ctx) : origine(requete, url, env, ctx);
    }
  }
  servir.rafraichirSecours = rafraichirSecours;
  return servir;
}
