// Lecture d'un fichier source pour la détection : on masque commentaires et
// chaînes (en gardant les sauts de ligne), puis on repère les blocs de code
// (boucles, fonctions, routes, boucle de rendu) pour connaître le contexte de
// chaque ligne. Pas d'analyseur syntaxique complet : une approximation sûre,
// que l'assistant confirme ensuite en lisant le code.

/** Langage d'après l'extension, ou null si le fichier n'est pas du code analysé. */
export function langageDe(chemin) {
  const ext = chemin.slice(chemin.lastIndexOf('.') + 1).toLowerCase();
  const table = {
    js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', vue: 'js', svelte: 'js',
    cs: 'cs', java: 'java', kt: 'java', py: 'py', html: 'html', htm: 'html',
  };
  return table[ext] ?? null;
}

const AVANT_REGEX = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);

/** Dernier caractère non blanc avant la position i, ou '' en début de texte. */
function precedent(texte, i) {
  let j = i - 1;
  while (j >= 0 && (texte[j] === ' ' || texte[j] === '\t' || texte[j] === '\n' || texte[j] === '\r')) j -= 1;
  return j >= 0 ? texte[j] : '';
}

/** Remplace un caractère par un blanc, sauf les sauts de ligne. */
const blanc = (c) => (c === '\n' ? '\n' : ' ');

/** Trouve la fin d'un littéral qui commence à i (guillemet ouvrant compris). */
function finLitteral(texte, i, fermant, multiligne) {
  let j = i + 1;
  while (j < texte.length) {
    const c = texte[j];
    if (c === '\\') j += 2;
    else if (c === fermant) return j;
    else if (c === '\n' && !multiligne) return j - 1;
    else j += 1;
  }
  return texte.length - 1;
}

/** Fin d'un commentaire qui commence à i, selon son type. */
function finCommentaire(texte, i, ligne) {
  if (ligne) {
    const fin = texte.indexOf('\n', i);
    return fin === -1 ? texte.length - 1 : fin - 1;
  }
  const fin = texte.indexOf('*/', i + 2);
  return fin === -1 ? texte.length - 1 : fin + 1;
}

/** Détecte le début d'un élément à masquer en position i. Retourne [fin, garderBornes] ou null. */
function elementMasque(texte, i, langage) {
  const c = texte[i];
  const suivant = texte[i + 1];
  if (langage === 'py') {
    if (c === '#') return [finCommentaire(texte, i, true), false];
    if ((c === '"' || c === "'") && texte.startsWith(c.repeat(3), i)) {
      const fin = texte.indexOf(c.repeat(3), i + 3);
      return [fin === -1 ? texte.length - 1 : fin + 2, true];
    }
  } else {
    if (c === '/' && suivant === '/') return [finCommentaire(texte, i, true), false];
    if (c === '/' && suivant === '*') return [finCommentaire(texte, i, false), false];
    if (langage === 'js' && c === '/' && AVANT_REGEX.has(precedent(texte, i) || '(')) return [finLitteral(texte, i, '/', false), true];
    if (langage === 'js' && c === '`') return [finLitteral(texte, i, '`', true), true];
  }
  if (c === '"' || c === "'") return [finLitteral(texte, i, c, false), true];
  return null;
}

/**
 * Masque commentaires, chaînes et expressions régulières : leur contenu devient
 * des blancs, les guillemets restent. Les numéros de ligne et les positions sont
 * conservés, ce qui permet de revenir au texte d'origine.
 */
export function masquer(texte, langage) {
  if (langage === 'html') return texte;
  const sortie = texte.split('');
  let i = 0;
  while (i < texte.length) {
    const trouve = elementMasque(texte, i, langage);
    if (!trouve) {
      i += 1;
      continue;
    }
    const [fin, garderBornes] = trouve;
    const debut = garderBornes ? i + 1 : i;
    const arret = garderBornes ? fin - 1 : fin;
    for (let k = debut; k <= arret; k += 1) sortie[k] = blanc(texte[k]);
    i = fin + 1;
  }
  return sortie.join('');
}

const MOTS_BOUCLE = /(?:\b(?:for|foreach|while)\s*\()|(?:\bdo\s*$)|(?:\.(?:forEach|map|flatMap|filter|reduce|some|every|find|findIndex)\s*\()/;
const MOTS_SEQUENTIELS = /(?:\b(?:for|foreach|while)\s*\()|(?:\bdo\s*$)/;
const MOTS_ROUTE =/\b(app|router|server|fastify)\.(get|post|put|patch|delete|all|use)\s*\(/;
const MOTS_RENDU = /\b(requestAnimationFrame|setAnimationLoop)\s*\(/;
const MOTS_INTERVALLE = /\bsetInterval\s*\(/;
const NOM_FONCTION = /\bfunction\s+([\w$]+)|\b(?:const|let|var)\s+([\w$]+)\s*=|^(?:async )?([\w$]+)\s*\([^()]*\)$/;

/** Nature d'un bloc d'après le texte qui précède son accolade ouvrante. */
export function natureBloc(entete) {
  const types = new Set();
  if (MOTS_BOUCLE.test(entete)) types.add('boucle');
  if (MOTS_SEQUENTIELS.test(entete)) types.add('boucle-sequentielle');
  if (MOTS_ROUTE.test(entete)) types.add('route');
  if (MOTS_RENDU.test(entete)) types.add('rendu');
  if (MOTS_INTERVALLE.test(entete)) types.add('intervalle');
  const nom = NOM_FONCTION.exec(entete.trim());
  return { types, nom: nom ? nom[1] ?? nom[2] ?? nom[3] : null };
}

/**
 * Début de l'en-tête d'un bloc : après le dernier ; { ou } qui précède
 * l'accolade, hors parenthèses (les ; d'un for (i = 0; i < n; i++) en font partie).
 */
function debutEntete(masque, accolade) {
  let profondeur = 0;
  for (let j = accolade - 1; j >= 0; j -= 1) {
    const c = masque[j];
    if (c === ')') profondeur += 1;
    else if (c === '(') profondeur -= 1;
    else if (profondeur <= 0 && (c === ';' || c === '{' || c === '}')) return j + 1;
  }
  return 0;
}

/** Repère les blocs entre accolades (langages à accolades). */
export function blocsAccolades(masque) {
  const pile = [];
  const blocs = [];
  for (let i = 0; i < masque.length; i += 1) {
    if (masque[i] === '{') {
      const entete = masque.slice(debutEntete(masque, i), i);
      pile.push({ debut: i, entete, ...natureBloc(entete) });
    } else if (masque[i] === '}' && pile.length) {
      const bloc = pile.pop();
      blocs.push({ ...bloc, fin: i });
    }
  }
  return blocs;
}

/** Repère les blocs par indentation (Python) : boucles, fonctions et leurs corps. */
export function blocsIndentation(masque) {
  const lignes = masque.split('\n');
  const decalages = [];
  let position = 0;
  for (const ligne of lignes) {
    decalages.push(position);
    position += ligne.length + 1;
  }
  const blocs = [];
  lignes.forEach((ligne, n) => {
    const entete = ligne.trim();
    const estBoucle = /^(for|while)\b.*:$/.test(entete);
    const fonction = /^(?:async\s+)?def\s+(\w+)/.exec(entete);
    if (!estBoucle && !fonction) return;
    const retrait = ligne.length - ligne.trimStart().length;
    let fin = n + 1;
    while (fin < lignes.length && (lignes[fin].trim() === '' || lignes[fin].length - lignes[fin].trimStart().length > retrait)) fin += 1;
    blocs.push({
      debut: decalages[n] + ligne.length,
      fin: decalages[fin - 1] + lignes[fin - 1].length,
      entete,
      types: new Set(estBoucle ? ['boucle'] : []),
      nom: fonction ? fonction[1] : null,
    });
  });
  return blocs;
}

/**
 * Fonctions appelées à chaque image : celles passées à requestAnimationFrame ou
 * setAnimationLoop, et celles qui se replanifient elles-mêmes.
 */
export function nomsRendu(masque) {
  const noms = new Set();
  const appel = /\b(?:requestAnimationFrame|setAnimationLoop)\s*\(\s*(?:this\.)?([\w$]+)\s*[),]/g;
  for (const m of masque.matchAll(appel)) noms.add(m[1]);
  return noms;
}

/** Analyse un fichier : texte masqué, blocs typés, et index des lignes. */
export function analyserSource(texte, langage) {
  const masque = masquer(texte, langage);
  const blocs = langage === 'py' ? blocsIndentation(masque) : langage === 'html' ? [] : blocsAccolades(masque);
  const rendu = nomsRendu(masque);
  for (const bloc of blocs) {
    if (bloc.nom && rendu.has(bloc.nom)) bloc.types.add('rendu');
  }
  const debutsLignes = [0];
  for (let i = 0; i < masque.length; i += 1) if (masque[i] === '\n') debutsLignes.push(i + 1);
  return { texte, masque, blocs, debutsLignes, lignes: texte.split('\n'), lignesMasquees: masque.split('\n') };
}

/**
 * Garde seulement le JavaScript écrit dans les balises <script> d'une page
 * (sans attribut src) ; tout le reste devient blanc, lignes conservées.
 */
export function extraireScripts(html) {
  const sortie = html.replace(/[^\n]/g, ' ').split('');
  const bas = html.toLowerCase();
  let i = bas.indexOf('<script');
  while (i !== -1) {
    const finBalise = bas.indexOf('>', i);
    if (finBalise === -1) break;
    const fermeture = bas.indexOf('</script', finBalise);
    const fin = fermeture === -1 ? html.length : fermeture;
    const balise = bas.slice(i, finBalise);
    if (!/\bsrc\s*=/.test(balise) && !/type\s*=\s*["']?(?:application\/json|importmap)/.test(balise)) {
      for (let k = finBalise + 1; k < fin; k += 1) sortie[k] = html[k];
    }
    i = bas.indexOf('<script', fin);
  }
  return sortie.join('');
}

// Noms trop courants pour suivre un appel : mots-clés et méthodes natives.
const NON_SUIVIS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof', 'super', 'require', 'import',
  'forEach', 'map', 'filter', 'reduce', 'some', 'every', 'find', 'push', 'pop', 'shift', 'splice', 'slice',
  'concat', 'join', 'set', 'get', 'add', 'has', 'delete', 'then', 'log', 'min', 'max', 'abs', 'floor',
  'ceil', 'round', 'sqrt', 'sin', 'cos', 'random', 'now', 'requestAnimationFrame', 'setAnimationLoop',
  'setTimeout', 'clearTimeout', 'Number', 'String', 'Boolean', 'parseInt', 'parseFloat', 'toFixed',
]);

/** Noms des fonctions et méthodes appelées dans un bloc. */
export function appelsDans(masque, bloc) {
  const noms = new Set();
  for (const m of masque.slice(bloc.debut, bloc.fin).matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (!NON_SUIVIS.has(m[1])) noms.add(m[1]);
  }
  return noms;
}

/**
 * Propage le contexte « à chaque image » : une fonction ou méthode appelée
 * depuis la boucle de rendu (update, tick…) s'exécute elle aussi à chaque
 * image. Suivi par nom, sur quelques niveaux. Une page HTML est autonome : ses
 * fonctions ne sont reliées qu'à ses propres appels, alors qu'une méthode
 * d'un module peut être appelée depuis n'importe quel fichier.
 */
export function propagerRendu(analyses, niveaux = 4) {
  const global = new Set();
  const locaux = new Map(analyses.map((a) => [a, new Set()]));
  const marquer = (analyse, bloc) => {
    bloc.types.add('rendu');
    for (const nom of appelsDans(analyse.masque, bloc)) {
      global.add(nom);
      locaux.get(analyse).add(nom);
    }
  };
  for (const a of analyses) for (const b of a.blocs) if (b.types.has('rendu')) marquer(a, b);
  for (let n = 0; n < niveaux; n += 1) {
    let change = false;
    for (const a of analyses) {
      const appeles = a.page ? locaux.get(a) : global;
      for (const b of a.blocs) {
        if (b.nom && !b.types.has('rendu') && appeles.has(b.nom)) {
          marquer(a, b);
          change = true;
        }
      }
    }
    if (!change) break;
  }
}

/** Contextes (boucle, rendu, route, intervalle) qui englobent la position donnée. */
export function contextes(analyse, position) {
  const ctx = new Set();
  for (const bloc of analyse.blocs) {
    if (bloc.debut < position && position < bloc.fin) for (const t of bloc.types) ctx.add(t);
  }
  if (ctx.has('rendu')) ctx.add('boucle');
  return ctx;
}
