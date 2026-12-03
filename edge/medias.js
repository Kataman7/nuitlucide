// Envoie les gros médias (lightmaps, textures KTX2, GLB, vidéos) sur R2, servis par
// https://medias.nuitlucide.fr avec un cache d'un an : chaque nom porte l'empreinte du
// contenu, donc un fichier modifié a une nouvelle adresse et rien n'est jamais périmé.
//
//   node edge/medias.js medias/3d/hall.glb medias/3d/lightmaps/ --prefixe 3d/ --manifeste www/musee/3d/medias.json
//   (--essai : affiche ce qui serait envoyé, sans rien envoyer)
// Il faut CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID dans l'environnement, ou NDI_EDGE_ENV
// qui désigne un fichier d'environnement (jamais versionné, jamais affiché).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BUCKET = 'nuitlucide-medias';
export const DOMAINE = 'https://medias.nuitlucide.fr';
export const CACHE_IMMUABLE = 'public, max-age=31536000, immutable';

const TYPES = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2',
  '.hdr': 'image/vnd.radiance',
  '.exr': 'image/x-exr',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
};

export const typeContenu = (nom) => TYPES[path.extname(nom).toLowerCase()] ?? 'application/octet-stream';

/** 3d/hall.glb + contenu → 3d/hall.<empreinte>.glb */
export function nomVersionne(relatif, contenu, prefixe = '') {
  const ext = path.posix.extname(relatif);
  const empreinte = createHash('sha256').update(contenu).digest('hex').slice(0, 10);
  return `${prefixe}${relatif.slice(0, relatif.length - ext.length)}.${empreinte}${ext}`;
}

/** Fichier d'environnement KEY=VALEUR → objet (commentaires et lignes vides ignorés). */
export function lireEnv(texte) {
  const env = {};
  for (const brute of texte.split('\n')) {
    const ligne = brute.trim().replace(/^export\s+/, '');
    const egal = ligne.indexOf('=');
    const cle = ligne.slice(0, Math.max(egal, 0)).trim();
    if (egal <= 0 || !/^[A-Z_][A-Z0-9_]*$/.test(cle)) continue;
    let valeur = ligne.slice(egal + 1).trim();
    if (valeur.length >= 2 && `'"`.includes(valeur[0]) && valeur.at(-1) === valeur[0]) valeur = valeur.slice(1, -1);
    env[cle] = valeur;
  }
  return env;
}

/** Fichiers et dossiers donnés → liste plate, chaque fichier avec son chemin relatif au dossier donné. */
export function listerFichiers(entrees) {
  const liste = [];
  const parcourir = (dossier, base) => {
    for (const nom of readdirSync(dossier).sort((a, b) => a.localeCompare(b))) {
      const chemin = path.join(dossier, nom);
      if (statSync(chemin).isDirectory()) parcourir(chemin, base);
      else if (!nom.startsWith('.')) liste.push({ chemin, relatif: path.relative(base, chemin).split(path.sep).join('/') });
    }
  };
  for (const entree of entrees) {
    if (statSync(entree).isDirectory()) parcourir(entree, entree);
    else liste.push({ chemin: entree, relatif: path.basename(entree) });
  }
  return liste;
}

/** Envoi d'un objet par l'API R2 de Cloudflare. */
export function televerseurR2({ compte, jeton, fetchImpl = fetch }) {
  return async (cle, contenu, type) => {
    const chemin = cle.split('/').map(encodeURIComponent).join('/');
    const r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${compte}/r2/buckets/${BUCKET}/objects/${chemin}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': type, 'Cache-Control': CACHE_IMMUABLE },
      body: contenu,
    });
    const corps = await r.json().catch(() => ({}));
    if (!r.ok || corps.success === false) throw new Error(`R2 a refusé ${cle} (${r.status}) : ${corps.errors?.[0]?.message ?? ''}`);
  };
}

/** Envoie chaque fichier sous son nom versionné et renvoie le manifeste { relatif: url }. */
export async function envoyer({ fichiers, prefixe = '', televerser, essai = false, deja = {} }) {
  const manifeste = {};
  const journal = [];
  for (const { chemin, relatif } of fichiers) {
    const contenu = readFileSync(chemin);
    const cle = nomVersionne(relatif, contenu, prefixe);
    const url = `${DOMAINE}/${cle}`;
    manifeste[relatif] = url;
    if (deja[relatif] === url) journal.push(`= ${relatif} (déjà en ligne)`);
    else if (essai) journal.push(`~ ${relatif} → ${url} (${contenu.length} octets, essai)`);
    else {
      await televerser(cle, contenu, typeContenu(relatif));
      journal.push(`+ ${relatif} → ${url} (${contenu.length} octets)`);
    }
  }
  return { manifeste, journal };
}

export function lireArguments(argv) {
  const options = { entrees: [], prefixe: '', manifeste: null, essai: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--prefixe') options.prefixe = argv[++i] ?? '';
    else if (argv[i] === '--manifeste') options.manifeste = argv[++i] ?? null;
    else if (argv[i] === '--essai') options.essai = true;
    else options.entrees.push(argv[i]);
  }
  if (options.prefixe && !options.prefixe.endsWith('/')) options.prefixe += '/';
  return options;
}

export async function principal(argv, { env = process.env, sortie = console, fetchImpl = fetch } = {}) {
  const options = lireArguments(argv);
  if (options.entrees.length === 0) {
    sortie.error('Usage : node edge/medias.js <fichiers ou dossiers> [--prefixe 3d/] [--manifeste fichier.json] [--essai]');
    return 2;
  }
  const secrets = { ...env, ...(env.NDI_EDGE_ENV ? lireEnv(readFileSync(env.NDI_EDGE_ENV, 'utf8')) : {}) };
  if (!options.essai && !(secrets.CLOUDFLARE_API_TOKEN && secrets.CLOUDFLARE_ACCOUNT_ID)) {
    sortie.error('CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID sont nécessaires (ou NDI_EDGE_ENV).');
    return 2;
  }
  const televerser = televerseurR2({ compte: secrets.CLOUDFLARE_ACCOUNT_ID, jeton: secrets.CLOUDFLARE_API_TOKEN, fetchImpl });
  const deja = options.manifeste && existsSync(options.manifeste) ? JSON.parse(readFileSync(options.manifeste, 'utf8')) : {};
  const { manifeste, journal } = await envoyer({ fichiers: listerFichiers(options.entrees), prefixe: options.prefixe, televerser, essai: options.essai, deja });
  sortie.log(journal.join('\n'));
  if (options.manifeste && !options.essai) {
    writeFileSync(options.manifeste, `${JSON.stringify({ ...deja, ...manifeste }, null, 2)}\n`);
    sortie.log(`Manifeste : ${options.manifeste}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await principal(process.argv.slice(2));
