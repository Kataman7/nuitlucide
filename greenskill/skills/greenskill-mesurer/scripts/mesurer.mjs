#!/usr/bin/env node
// Mesure d'une page dans un navigateur sans interface, par le protocole
// DevTools (aucune dépendance : Node 22 ou plus, pour WebSocket natif).
//
//   node mesurer.mjs <url> [--duree 10] [--dpr 1] [--largeur 1280] [--hauteur 720]
//                    [--cliquer "#entrer"] [--repetitions 3] [--json mesure.json]
//
// Ce qu'on mesure pendant la fenêtre d'observation :
//   - temps CPU de tous les processus du navigateur (rendu, GPU, réseau) : le
//     meilleur indicateur de l'énergie consommée sur la machine du visiteur ;
//   - images par seconde, temps d'image moyen, 95e centile, images > 50 ms ;
//   - au chargement : requêtes, octets transférés, nœuds DOM, tas JavaScript.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Emplacements usuels de Chrome, Chromium ou Edge. CHROME_PATH est prioritaire. */
export function trouverNavigateur(env = process.env, existe = existsSync) {
  const candidats = [
    env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const trouve = candidats.find((c) => existe(c));
  if (!trouve) throw new Error('Navigateur introuvable : définir CHROME_PATH.');
  return trouve;
}

/** Client minimal du protocole DevTools sur une WebSocket. */
export class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.prochainId = 1;
    this.attentes = new Map();
    this.ecouteurs = [];
    socket.addEventListener('message', (e) => this.recevoir(JSON.parse(e.data)));
  }

  recevoir(message) {
    const attente = this.attentes.get(message.id);
    if (attente) {
      this.attentes.delete(message.id);
      if (message.error) attente.rejeter(new Error(`${attente.methode} : ${message.error.message}`));
      else attente.resoudre(message.result ?? {});
      return;
    }
    for (const e of this.ecouteurs) if (e.methode === message.method) e.rappel(message.params ?? {}, message.sessionId);
  }

  envoyer(methode, params = {}, sessionId) {
    const id = this.prochainId;
    this.prochainId += 1;
    return new Promise((resoudre, rejeter) => {
      this.attentes.set(id, { resoudre, rejeter, methode });
      this.socket.send(JSON.stringify({ id, method: methode, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  sur(methode, rappel) {
    this.ecouteurs.push({ methode, rappel });
  }

  attendre(methode, delaiMs = 30000) {
    return new Promise((resoudre, rejeter) => {
      const minuterie = setTimeout(() => rejeter(new Error(`Délai dépassé en attendant ${methode}`)), delaiMs);
      this.sur(methode, (params) => {
        clearTimeout(minuterie);
        resoudre(params);
      });
    });
  }
}

/** Statistiques d'images à partir des horodatages successifs de requestAnimationFrame. */
export function resumerImages(horodatages, dureeS) {
  const ecarts = [];
  for (let i = 1; i < horodatages.length; i += 1) ecarts.push(horodatages[i] - horodatages[i - 1]);
  if (!ecarts.length) return { images: 0, parSeconde: 0, moyenneMs: null, p95Ms: null, maxMs: null, longues: 0 };
  const tries = [...ecarts].sort((a, b) => a - b);
  const somme = ecarts.reduce((a, b) => a + b, 0);
  const arrondi = (v) => Math.round(v * 10) / 10;
  return {
    images: ecarts.length,
    parSeconde: arrondi(ecarts.length / dureeS),
    moyenneMs: arrondi(somme / ecarts.length),
    p95Ms: arrondi(tries[Math.min(tries.length - 1, Math.floor(tries.length * 0.95))]),
    maxMs: arrondi(tries.at(-1)),
    longues: ecarts.filter((e) => e > 50).length,
  };
}

/** Temps CPU cumulé (en secondes) de tous les processus du navigateur. */
export function cpuTotal(infoProcessus) {
  return (infoProcessus.processInfo ?? []).reduce((total, p) => total + (p.cpuTime ?? 0), 0);
}

/** Métriques de Performance.getMetrics sous forme d'objet. */
export function metriques(reponse) {
  return Object.fromEntries((reponse.metrics ?? []).map((m) => [m.name, m.value]));
}

/** Médiane d'une liste de nombres (les valeurs nulles sont ignorées). */
export function mediane(valeurs) {
  const v = valeurs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (!v.length) return null;
  const milieu = Math.floor(v.length / 2);
  return v.length % 2 ? v[milieu] : (v[milieu - 1] + v[milieu]) / 2;
}

// Script injecté dans la page : enregistre l'horodatage de chaque image.
const COMPTEUR_IMAGES = (dureeMs) => `new Promise((fin) => {
  const t = [];
  const debut = performance.now();
  const pas = (h) => { t.push(h); if (h - debut < ${dureeMs}) requestAnimationFrame(pas); else fin(t); };
  requestAnimationFrame(pas);
})`;

/** Ouvre la page, suit le réseau, puis observe une fenêtre de `duree` secondes. */
export async function mesurerPage(cdp, url, options = {}) {
  const { duree = 10, dpr = 1, largeur = 1280, hauteur = 720, cliquer = null, script = null, attenteMs = 2000 } = options;
  const { targetId } = await cdp.envoyer('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.envoyer('Target.attachToTarget', { targetId, flatten: true });
  const s = (methode, params) => cdp.envoyer(methode, params, sessionId);
  const reseau = { requetes: 0, octets: 0 };
  cdp.sur('Network.requestWillBeSent', (_p, sid) => { if (sid === sessionId) reseau.requetes += 1; });
  cdp.sur('Network.loadingFinished', (p, sid) => { if (sid === sessionId) reseau.octets += p.encodedDataLength ?? 0; });
  await s('Network.enable');
  // Première visite : cache vidé avant chaque passage, mais actif pendant la page. Désactivé,
  // il ferait retélécharger un fichier cité deux fois (une image en <img> et en fond CSS).
  await s('Network.clearBrowserCache');
  // Un service worker resservirait les fichiers sans que leurs octets soient comptés ici : on le contourne.
  await s('Network.setBypassServiceWorker', { bypass: true });
  await s('Page.enable');
  await s('Performance.enable');
  await s('Emulation.setDeviceMetricsOverride', { width: largeur, height: hauteur, deviceScaleFactor: dpr, mobile: false });
  const charge = cdp.attendre('Page.loadEventFired');
  await s('Page.navigate', { url });
  await charge;
  await new Promise((r) => setTimeout(r, attenteMs));
  // Mise en situation avant d'observer : un clic (« Entrer »), ou une expression
  // JavaScript (par exemple une touche simulée qui lance une partie).
  const actions = [];
  if (cliquer) actions.push(`document.querySelector(${JSON.stringify(cliquer)})?.click()`);
  if (script) actions.push(script);
  for (const expression of actions) {
    await s('Runtime.evaluate', { expression });
    await new Promise((r) => setTimeout(r, attenteMs));
  }
  const chargement = { ...reseau };
  const mAvant = metriques(await s('Performance.getMetrics'));
  const cpuAvant = cpuTotal(await cdp.envoyer('SystemInfo.getProcessInfo'));
  const { result } = await s('Runtime.evaluate', { expression: COMPTEUR_IMAGES(duree * 1000), awaitPromise: true, returnByValue: true });
  const cpuApres = cpuTotal(await cdp.envoyer('SystemInfo.getProcessInfo'));
  const m = metriques(await s('Performance.getMetrics'));
  await cdp.envoyer('Target.closeTarget', { targetId });
  return {
    url,
    dpr,
    dureeS: duree,
    chargement: { requetes: chargement.requetes, ko: Math.round(chargement.octets / 1024) },
    images: resumerImages(result?.value ?? [], duree),
    cpu: { secondes: Math.round((cpuApres - cpuAvant) * 100) / 100, pourcentParSeconde: Math.round(((cpuApres - cpuAvant) / duree) * 1000) / 10 },
    page: { noeudsDom: m.Nodes ?? null, tasMo: m.JSHeapUsedSize ? Math.round(m.JSHeapUsedSize / 1e5) / 10 : null },
    filPrincipal: travailParSeconde(mAvant, m, duree),
  };
}

/**
 * Travail du fil principal pendant la fenêtre, en ms par seconde : mise en
 * page (Layout), recalcul des styles, script, et total des tâches. Ce sont des
 * cumuls (en secondes) que l'on soustrait.
 */
export function travailParSeconde(avant, apres, dureeS) {
  const ms = (nom) => (nom in apres && nom in avant ? Math.round(((apres[nom] - avant[nom]) * 1000 * 10) / dureeS) / 10 : null);
  return {
    miseEnPageMs: ms('LayoutDuration'),
    stylesMs: ms('RecalcStyleDuration'),
    scriptMs: ms('ScriptDuration'),
    tachesMs: ms('TaskDuration'),
    misesEnPage: 'LayoutCount' in apres && 'LayoutCount' in avant ? Math.round((apres.LayoutCount - avant.LayoutCount) / dureeS) : null,
  };
}

/** Synthèse de plusieurs passages : médianes des indicateurs principaux. */
export function synthese(passages) {
  const med = (f) => mediane(passages.map(f));
  return {
    url: passages[0]?.url,
    passages: passages.length,
    chargementKo: med((p) => p.chargement.ko),
    requetes: med((p) => p.chargement.requetes),
    imagesParSeconde: med((p) => p.images.parSeconde),
    tempsImageMoyenMs: med((p) => p.images.moyenneMs),
    tempsImageP95Ms: med((p) => p.images.p95Ms),
    imagesLongues: med((p) => p.images.longues),
    cpuPourcent: med((p) => p.cpu.pourcentParSeconde),
    tasMo: med((p) => p.page.tasMo),
    miseEnPageMsParSeconde: med((p) => p.filPrincipal?.miseEnPageMs),
    stylesMsParSeconde: med((p) => p.filPrincipal?.stylesMs),
    scriptMsParSeconde: med((p) => p.filPrincipal?.scriptMs),
    tachesMsParSeconde: med((p) => p.filPrincipal?.tachesMs),
    misesEnPageParSeconde: med((p) => p.filPrincipal?.misesEnPage),
    detail: passages,
  };
}

/**
 * Arguments du navigateur. Sans limite d'images (synchronisation verticale
 * coupée), une page dessine aussi vite qu'elle peut : son nombre d'images par
 * seconde mesure alors directement le coût d'une image, GPU compris.
 */
export function argumentsNavigateur(dossierProfil, sansLimite = false) {
  const base = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dossierProfil}`, '--no-first-run', '--no-default-browser-check', '--mute-audio'];
  const debride = sansLimite ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [];
  return [...base, ...debride, 'about:blank'];
}

/** Lance le navigateur sans interface et rend l'adresse de sa WebSocket DevTools. */
export function lancerNavigateur(executable, dossierProfil, sansLimite = false) {
  const processus = spawn(executable, argumentsNavigateur(dossierProfil, sansLimite));
  return new Promise((resoudre, rejeter) => {
    let journal = '';
    processus.stderr.on('data', (d) => {
      journal += d;
      const m = /DevTools listening on (ws:\S+)/.exec(journal);
      if (m) resoudre({ processus, adresse: m[1] });
    });
    processus.on('exit', (code) => rejeter(new Error(`Navigateur arrêté (code ${code})`)));
  });
}

/** Lit les arguments de la ligne de commande. */
export function lireArguments(argv) {
  const options = { url: null, duree: 10, dpr: 1, largeur: 1280, hauteur: 720, cliquer: null, script: null, attenteMs: 2000, repetitions: 3, json: null, sansLimite: false };
  const nombres = new Set(['duree', 'dpr', 'largeur', 'hauteur', 'attenteMs', 'repetitions']);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--sans-limite') options.sansLimite = true;
    else if (a.startsWith('--')) {
      const cle = a.slice(2);
      if (!(cle in options)) throw new Error(`Option inconnue : ${a}`);
      i += 1;
      options[cle] = nombres.has(cle) ? Number(argv[i]) : argv[i];
    } else options.url = a;
  }
  if (!options.url) throw new Error('Usage : node mesurer.mjs <url> [--duree 10] [--dpr 1] [--cliquer "#bouton"] [--script "expr"] [--attenteMs 2000] [--repetitions 3] [--json fichier]');
  return options;
}

/* v8 ignore start -- lancement réel du navigateur, couvert par l'usage et non par les tests unitaires */
export async function principal(argv) {
  const options = lireArguments(argv);
  const profil = mkdtempSync(path.join(tmpdir(), 'greenskill-mesure-'));
  const { processus, adresse } = await lancerNavigateur(trouverNavigateur(), profil, options.sansLimite);
  const socket = new WebSocket(adresse);
  await new Promise((r) => socket.addEventListener('open', r));
  const cdp = new Cdp(socket);
  try {
    const passages = [];
    for (let i = 0; i < options.repetitions; i += 1) passages.push(await mesurerPage(cdp, options.url, options));
    const resultat = synthese(passages);
    if (options.json) writeFileSync(options.json, `${JSON.stringify(resultat, null, 2)}\n`);
    const { detail, ...resume } = resultat;
    console.log(JSON.stringify(resume, null, 2));
  } finally {
    socket.close();
    const arrete = new Promise((r) => processus.once('exit', r));
    processus.kill();
    await arrete;
    try {
      rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      console.error(`Profil temporaire laissé en place : ${profil}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
/* v8 ignore stop */
