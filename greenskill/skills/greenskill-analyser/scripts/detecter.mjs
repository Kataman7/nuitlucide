#!/usr/bin/env node
// Détecteur GreenSkill : parcourt un dossier, repère les motifs de code
// gourmand (règles de regles.mjs) et écrit un rapport JSON et Markdown.
// Aucune dépendance : Node 18 ou plus récent suffit.
//
//   node detecter.mjs <dossier ou fichier>... [--json rapport.json] [--md rapport.md]
//                     [--min-gravite haute|moyenne|basse] [--strict] [--seulement <chemin>]
//
// --seulement : analyser tout le dossier (pour savoir qui appelle quoi à chaque
// image), mais ne rapporter que les problèmes de la portion demandée.
//
// Une ligne marquée « greenskill-ignore » (sur la ligne ou celle du dessus) est
// ignorée : c'est ainsi qu'on consigne un faux positif confirmé.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyserSource, contextes, extraireScripts, langageDe, propagerRendu } from './source.mjs';
import { REGLE_MEDIA, REGLES_FICHIER, REGLES_HTML, REGLES_LIGNE, SEUILS_MEDIAS } from './regles.mjs';

export const GRAVITES = ['haute', 'moyenne', 'basse'];
const DOSSIERS_IGNORES = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'vendor', '.next', '.nuxt', 'out', '__pycache__', '.venv', 'bin', 'obj', 'target']);
const MEDIAS = { png: 'image', jpg: 'image', jpeg: 'image', bmp: 'image', tif: 'image', tiff: 'image', webp: 'image', avif: 'image', gif: 'gif', mp4: 'video', webm: 'video', mov: 'video' };
const TAILLE_MAX_SOURCE = 512 * 1024;
const IGNORE = 'greenskill-ignore';

/** Un problème trouvé, au format du rapport. */
function probleme(regle, fichier, ligne, extrait) {
  return {
    regle: regle.id,
    titre: regle.titre,
    ressource: regle.ressource,
    gravite: regle.gravite,
    fichier,
    ligne,
    extrait: extrait.trim().slice(0, 160),
    correctif: regle.correctif,
  };
}

/** Vrai si le contexte de la ligne rend la règle applicable. */
export function contexteValide(attendu, ctx) {
  if (!attendu) return true;
  if (attendu === 'route-ou-boucle') return ctx.has('route') || ctx.has('boucle');
  return ctx.has(attendu);
}

/** Vrai si la ligne (ou celle du dessus) porte le marqueur d'exception. */
function ignoree(lignes, n) {
  return lignes[n]?.includes(IGNORE) || (n > 0 && lignes[n - 1]?.includes(IGNORE));
}

/** Applique les règles ligne par ligne à un fichier de code déjà analysé. */
function reglesLigne(analyse, langage, fichier) {
  const trouves = [];
  for (const regle of REGLES_LIGNE) {
    if (!regle.langages.includes(langage)) continue;
    const source = regle.brut ? analyse.lignes : analyse.lignesMasquees;
    source.forEach((ligne, n) => {
      const m = regle.motif.exec(ligne);
      if (!m || regle.sauf?.test(ligne) || ignoree(analyse.lignes, n)) return;
      const ctx = contextes(analyse, analyse.debutsLignes[n] + m.index);
      if (contexteValide(regle.contexte, ctx)) trouves.push(probleme(regle, fichier, n + 1, analyse.lignes[n]));
    });
  }
  return trouves;
}

/** Applique les règles portant sur le fichier entier. */
function reglesFichier(analyse, langage, fichier) {
  const trouves = [];
  for (const regle of REGLES_FICHIER) {
    if (!regle.langages.includes(langage)) continue;
    for (const ligne of regle.verifier(analyse)) {
      if (!ignoree(analyse.lignes, ligne - 1)) trouves.push(probleme(regle, fichier, ligne, analyse.lignes[ligne - 1] ?? ''));
    }
  }
  return trouves;
}

/** Applique les règles HTML (balises img, script, video, link). */
export function analyserHtml(texte, fichier) {
  const trouves = [];
  const lignes = texte.split('\n');
  for (const regle of REGLES_HTML) {
    for (const m of texte.matchAll(regle.motif)) {
      if (!regle.defaut(m[0])) continue;
      const n = texte.slice(0, m.index).split('\n').length - 1;
      if (!ignoree(lignes, n)) trouves.push(probleme(regle, fichier, n + 1, m[0]));
    }
  }
  return trouves;
}

/**
 * Prépare un fichier : son analyse de code (pour une page HTML, celle de ses
 * scripts intégrés) et son texte brut. null si le fichier n'est pas du code.
 */
export function preparer(texte, fichier) {
  const langage = langageDe(fichier);
  if (!langage) return null;
  if (langage === 'html') {
    const analyse = analyserSource(extraireScripts(texte), 'js');
    analyse.page = true;
    return { fichier, texte, html: true, langage: 'js', analyse };
  }
  return { fichier, texte, html: false, langage, analyse: analyserSource(texte, langage) };
}

/** Applique toutes les règles à un fichier préparé. */
export function appliquerRegles(prep) {
  const { analyse, langage, fichier } = prep;
  const html = prep.html ? analyserHtml(prep.texte, fichier) : [];
  return [...html, ...reglesLigne(analyse, langage, fichier), ...reglesFichier(analyse, langage, fichier)];
}

/** Analyse le texte d'un fichier isolé selon son langage. */
export function analyserTexte(texte, fichier) {
  const prep = preparer(texte, fichier);
  if (!prep) return [];
  propagerRendu([prep.analyse]);
  return appliquerRegles(prep);
}

/** Contrôle le poids d'un fichier média. */
export function analyserMedia(fichier, taille) {
  const type = MEDIAS[fichier.slice(fichier.lastIndexOf('.') + 1).toLowerCase()];
  if (!type || taille <= SEUILS_MEDIAS[type]) return null;
  const ko = Math.round(taille / 1024);
  return { ...probleme(REGLE_MEDIA, fichier, 0, `${ko} Ko (seuil ${Math.round(SEUILS_MEDIAS[type] / 1024)} Ko)`), octets: taille };
}

/** Un fichier minifié se reconnaît à ses lignes très longues : on ne l'analyse pas. */
export function estMinifie(texte) {
  const lignes = texte.split('\n');
  return texte.length > 2000 && texte.length / lignes.length > 300;
}

/** Liste récursivement les fichiers à examiner. */
export function parcourir(chemin) {
  const info = statSync(chemin);
  if (info.isFile()) return [chemin];
  const fichiers = [];
  for (const entree of readdirSync(chemin, { withFileTypes: true })) {
    if (entree.isDirectory() && DOSSIERS_IGNORES.has(entree.name)) continue;
    const complet = path.join(chemin, entree.name);
    if (entree.isDirectory()) fichiers.push(...parcourir(complet));
    else if (entree.isFile()) fichiers.push(complet);
  }
  return fichiers;
}

/** Examine un fichier sur disque : problème de média, ou fichier de code préparé. */
function examiner(complet, relatif) {
  const taille = statSync(complet).size;
  const media = analyserMedia(relatif, taille);
  if (media) return { media };
  if (!langageDe(complet) || taille > TAILLE_MAX_SOURCE) return {};
  const texte = readFileSync(complet, 'utf8');
  return estMinifie(texte) ? {} : { prep: preparer(texte, relatif) };
}

/** Compte les problèmes par clé. */
function compter(problemes, cle) {
  const total = {};
  for (const p of problemes) total[p[cle]] = (total[p[cle]] ?? 0) + 1;
  return total;
}

/** Analyse un ou plusieurs chemins et rend le rapport complet. */
export function detecter(chemins, { minGravite = 'basse', base = process.cwd(), seulement = [] } = {}) {
  const rang = GRAVITES.indexOf(minGravite);
  const preps = [];
  const trouves = [];
  for (const chemin of chemins) {
    for (const complet of parcourir(chemin)) {
      const { media, prep } = examiner(complet, path.relative(base, complet).split(path.sep).join('/'));
      if (media) trouves.push(media);
      if (prep) preps.push(prep);
    }
  }
  // Le contexte « à chaque image » se propage d'un fichier à l'autre avant d'appliquer les règles.
  propagerRendu(preps.map((p) => p.analyse));
  for (const prep of preps) trouves.push(...appliquerRegles(prep));
  const analyses = preps.length;
  const dansPortee = (f) => !seulement.length || seulement.some((s) => f === s || f.startsWith(s.endsWith('/') ? s : `${s}/`));
  const problemes = trouves.filter((p) => GRAVITES.indexOf(p.gravite) <= rang && dansPortee(p.fichier));
  problemes.sort((a, b) => GRAVITES.indexOf(a.gravite) - GRAVITES.indexOf(b.gravite) || a.fichier.localeCompare(b.fichier) || a.ligne - b.ligne);
  return {
    outil: 'greenskill-analyser',
    date: new Date().toISOString(),
    fichiersAnalyses: analyses,
    total: problemes.length,
    parGravite: compter(problemes, 'gravite'),
    parRessource: compter(problemes, 'ressource'),
    parRegle: compter(problemes, 'regle'),
    problemes,
  };
}

/** Rapport lisible : un tableau par gravité, avec le correctif proposé. */
export function enMarkdown(rapport) {
  const lignes = [
    '# Rapport GreenSkill',
    '',
    `${rapport.fichiersAnalyses} fichiers analysés, ${rapport.total} problème(s) : ${GRAVITES.map((g) => `${rapport.parGravite[g] ?? 0} ${g}`).join(', ')}.`,
    '',
  ];
  for (const gravite of GRAVITES) {
    const liste = rapport.problemes.filter((p) => p.gravite === gravite);
    if (!liste.length) continue;
    lignes.push(`## Gravité ${gravite}`, '', '| Fichier | Ligne | Règle | Ressource | Extrait |', '|---|---|---|---|---|');
    for (const p of liste) lignes.push(`| ${p.fichier} | ${p.ligne} | ${p.regle} | ${p.ressource} | \`${p.extrait.replaceAll('|', '\\|').replaceAll('`', "'")}\` |`);
    lignes.push('');
  }
  const regles = [...new Map(rapport.problemes.map((p) => [p.regle, p])).values()];
  if (regles.length) {
    lignes.push('## Correctifs types', '');
    for (const p of regles) lignes.push(`- **${p.regle}** (${p.titre}) : ${p.correctif}`);
    lignes.push('');
  }
  return lignes.join('\n');
}

/** Chemin relatif au format du rapport : barres obliques, sans « ./ » en tête. */
export const normaliser = (chemin) => String(chemin).replaceAll('\\', '/').replace(/^\.\//, '');

/** Lit les arguments de la ligne de commande. */
export function lireArguments(argv) {
  const options = { chemins: [], json: null, md: null, minGravite: 'basse', strict: false, seulement: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') options.json = argv[(i += 1)];
    else if (a === '--md') options.md = argv[(i += 1)];
    else if (a === '--min-gravite') options.minGravite = argv[(i += 1)];
    else if (a === '--strict') options.strict = true;
    else if (a === '--seulement') options.seulement.push(normaliser(argv[(i += 1)]));
    else options.chemins.push(a);
  }
  if (!GRAVITES.includes(options.minGravite)) throw new Error(`Gravité inconnue : ${options.minGravite} (haute, moyenne ou basse)`);
  if (!options.chemins.length) options.chemins.push('.');
  return options;
}

/** Point d'entrée : rend le code de sortie (1 en mode strict si un problème grave reste). */
export function principal(argv, ecrire = (t) => process.stdout.write(t)) {
  const options = lireArguments(argv);
  const rapport = detecter(options.chemins, { minGravite: options.minGravite, seulement: options.seulement });
  const markdown = enMarkdown(rapport);
  if (options.json) writeFileSync(options.json, `${JSON.stringify(rapport, null, 2)}\n`);
  if (options.md) writeFileSync(options.md, `${markdown}\n`);
  ecrire(options.json || options.md ? `${markdown.split('\n')[2]}\n` : `${markdown}\n`);
  return options.strict && (rapport.parGravite.haute ?? 0) > 0 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = principal(process.argv.slice(2));
}
