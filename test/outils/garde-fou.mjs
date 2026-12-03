#!/usr/bin/env node
// Garde-fou avant push : vérifie en local, en moins d'une minute, ce que le CI
// Toyota et SonarCloud vérifieront ensuite.
//   1. Tests verts et couverture ≥ 80 % (seuil « Sonar way » sur le nouveau code).
//   2. Aucune vulnérabilité haute ou critique dans les dépendances (Trivy compte 5 pts).
//   3. Workflow d'appel Toyota inchangé (le modifier = disqualification).
//   4. Aucun secret dans les fichiers du dépôt, .env bien ignoré.
//   5. Aucun fichier d'outillage local suivi par git, aucune trace d'outil dans les messages de commit.
//
// Usage :
//   node test/outils/garde-fou.mjs            vérification complète
//   node test/outils/garde-fou.mjs --rapide   sans l'audit réseau des dépendances
//   node test/outils/garde-fou.mjs --hook     pour un hook avant push (code 2 = push bloqué)
//   node test/outils/garde-fou.mjs --sceller .github/workflows/<appel-toyota>.yml
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const racine = process.env.RACINE_PROJET ?? process.cwd();
const args = process.argv.slice(2);
const modeHook = args.includes('--hook');
const rapide = args.includes('--rapide');
const SCEAU = path.join(racine, '.github', 'toyota-workflow.sha256');
const SEUIL = Number(process.env.NDI_SEUIL_COUVERTURE ?? 80);

const empreinte = (fichier) => createHash('sha256').update(readFileSync(fichier)).digest('hex');
const extrait = (texte, n = 25) => texte.trim().split('\n').slice(-n).join('\n');

if (args[0] === '--sceller') {
  const lignes = args.slice(1).map((rel) => `${empreinte(path.join(racine, rel))}  ${rel}`);
  writeFileSync(SCEAU, `${lignes.join('\n')}\n`);
  console.log(`Workflow scellé dans ${path.relative(racine, SCEAU)} :\n${lignes.join('\n')}`);
  process.exit(0);
}

const echecs = [];
const avertissements = [];
const lancer = (script, scriptArgs) =>
  spawnSync(process.execPath, [script, ...scriptArgs], { cwd: racine, encoding: 'utf8', maxBuffer: 50e6 });

// 1. Tests et couverture (même périmètre que SonarCloud : src/ et www/).
const vitest = path.join(racine, 'node_modules', 'vitest', 'vitest.mjs');
if (existsSync(vitest)) {
  const seuils = ['lines', 'statements', 'functions'].map((m) => `--coverage.thresholds.${m}=${SEUIL}`);
  const r = lancer(vitest, ['run', '--coverage', '--coverage.reporter=text-summary', ...seuils]);
  if (r.status !== 0) echecs.push(`Tests rouges ou couverture < ${SEUIL} % :\n${extrait(`${r.stdout}\n${r.stderr}`)}`);
} else {
  echecs.push('Vitest introuvable : lancer `npm install`.');
}

// 2. Dépendances : npm audit sur tout le lockfile, comme Trivy.
function npmCli() {
  const dossierNode = path.dirname(process.execPath);
  return [
    process.env.npm_execpath,
    path.join(dossierNode, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(dossierNode, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].find((c) => c?.endsWith('.js') && existsSync(c));
}
if (!rapide) {
  const cli = npmCli();
  if (cli) {
    const r = lancer(cli, ['audit', '--json']);
    try {
      const v = JSON.parse(r.stdout).metadata?.vulnerabilities ?? {};
      const graves = (v.high ?? 0) + (v.critical ?? 0);
      if (graves > 0) echecs.push(`${graves} vulnérabilité(s) haute(s) ou critique(s) : \`npm audit\` puis mise à jour.`);
    } catch {
      avertissements.push('npm audit indisponible (réseau ?) : dépendances non vérifiées.');
    }
  } else {
    avertissements.push('npm introuvable : dépendances non vérifiées.');
  }
}

// 3. Workflow d'appel Toyota : il doit rester identique à l'octet près.
if (existsSync(SCEAU)) {
  for (const ligne of readFileSync(SCEAU, 'utf8').split('\n').filter(Boolean)) {
    const [attendu, rel] = ligne.split(/\s+/);
    const fichier = path.join(racine, rel);
    if (!existsSync(fichier)) echecs.push(`Workflow Toyota supprimé : ${rel}`);
    else if (empreinte(fichier) !== attendu) echecs.push(`Workflow Toyota modifié : ${rel}. Le restaurer (git checkout), sinon disqualification.`);
  }
} else if (existsSync(path.join(racine, '.github', 'workflows'))) {
  avertissements.push('Workflow Toyota non scellé : lancer `node test/outils/garde-fou.mjs --sceller <fichier>`.');
}

// 4. Secrets : motifs de clés connues dans tous les fichiers texte du dépôt.
const MOTIFS = [
  ['clé Anthropic', /sk-ant-[\w-]{20,}/],
  ['clé OpenAI', /\bsk-(?:proj-)?[A-Za-z0-9]{32,}/],
  ['jeton GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/],
  ['clé AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['clé privée', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['jeton Slack', /\bxox[abprs]-[\w-]{10,}/],
];
const IGNORES = new Set(['node_modules', '.git', 'coverage', '.scannerwork', 'dist', 'logs', 'worktrees']);
const BINAIRES = /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|pdf|zip|gz|mp4|webm|mp3)$/i;

function* fichiers(dossier) {
  for (const nom of readdirSync(dossier)) {
    if (IGNORES.has(nom)) continue;
    const chemin = path.join(dossier, nom);
    const info = statSync(chemin);
    if (info.isDirectory()) yield* fichiers(chemin);
    else if (info.size < 1e6 && !BINAIRES.test(nom)) yield chemin;
  }
}
for (const fichier of fichiers(racine)) {
  const nom = path.basename(fichier);
  if (nom === '.env' || /^\.env\.(?!example$)/.test(nom)) continue; // vérifié via .gitignore ci-dessous
  const texte = readFileSync(fichier, 'utf8');
  for (const [type, motif] of MOTIFS) {
    if (motif.test(texte)) echecs.push(`Secret probable (${type}) dans ${path.relative(racine, fichier)}`);
  }
  // Math.random() crée un point chaud de sécurité Sonar (S2245) à faire relire : le Quality Gate Toyota
  // reste rouge tant qu'il n'est pas traité. Côté serveur : crypto.randomInt ; côté page : crypto.getRandomValues.
  const relatif = path.relative(racine, fichier).split(path.sep).join('/');
  if (/^(src|www)\/.*\.m?js$/.test(relatif) && /\bMath\.random\s*\(/.test(texte)) {
    echecs.push(`Math.random() dans ${relatif} : point chaud Sonar qui bloque le Quality Gate. Utiliser crypto.randomInt (serveur) ou crypto.getRandomValues (page).`);
  }
}
const gitignore = existsSync(path.join(racine, '.gitignore')) ? readFileSync(path.join(racine, '.gitignore'), 'utf8') : '';
if (existsSync(path.join(racine, '.env')) && !/^\.env\s*$/m.test(gitignore)) {
  echecs.push('Le fichier .env existe mais n’est pas dans .gitignore.');
}

// Dépôt public propre : l'outillage de travail reste sur le PC (voir .gitignore).
const LOCAL_SEULEMENT = /^(\.claude\/|CLAUDE(\.local)?\.md$|AGENTS\.md$|\.mcp\.json$|\.worktreeinclude$|docs\/|\.pole$)/;
// git par son chemin absolu, jamais résolu par la variable PATH.
const GIT = ['/usr/bin/git', '/usr/local/bin/git', 'C:\\Program Files\\Git\\cmd\\git.exe', '/mingw64/bin/git'].find((p) => existsSync(p)) ?? '/usr/bin/git';
const suivis = (spawnSync(GIT, ['ls-files'], { cwd: racine, encoding: 'utf8' }).stdout ?? '').split('\n').filter(Boolean);
const enTrop = suivis.filter((f) => LOCAL_SEULEMENT.test(f));
if (enTrop.length) echecs.push(`Fichiers de travail suivis par git (ils doivent rester sur le PC) : ${enTrop.slice(0, 5).join(', ')}${enTrop.length > 5 ? '…' : ''}. \`git rm -r --cached <chemin>\`.`);
// Messages de commit sans trace d'outil : co-auteur automatique, signature d'outil, emoji de robot.
export const TRACE_OUTIL = /co-authored-by|generated with|🤖|claude code|claude\.ai|noreply@anthropic|chatgpt|copilot|\bsous-agents?\b|\bagents? (ia|claude)\b/i;

// 5 et 6. Règles d'équipe, vérifiées sur les commits de la branche par rapport à origin/main.
const git = (...a) => {
  const r = spawnSync(GIT, a, { cwd: racine, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};
const base = git('merge-base', 'HEAD', 'origin/main');
if (base) {
  // 5. Propriété : un pôle ne modifie que sa zone (docs/proprietaires.json).
  const fichierPole = path.join(racine, '.pole');
  const branche = git('rev-parse', '--abbrev-ref', 'HEAD') ?? '';
  const pole = existsSync(fichierPole) ? readFileSync(fichierPole, 'utf8').trim() : branche.split('/')[0];
  const proprietaires = path.join(racine, 'docs', 'proprietaires.json');
  const modifies = (git('diff', '--name-only', base, 'HEAD') ?? '').split('\n').filter(Boolean);
  if (existsSync(proprietaires) && branche !== 'main') {
    const motifs = JSON.parse(readFileSync(proprietaires, 'utf8'))[pole];
    if (motifs) {
      const horsZone = modifies.filter((f) => !autorise(f, motifs, pole));
      if (horsZone.length > 0) echecs.push(`Le pôle « ${pole} » modifie des fichiers hors de sa zone : ${horsZone.join(', ')}. Demander au PC.`);
    } else {
      avertissements.push(`Pôle inconnu (« ${pole} ») : écrire le nom du pôle dans .pole ou nommer la branche <pôle>/<sujet>.`);
    }
  }
  // 6. Commits propres : format « type(portée): quoi », jamais vides, signés avec la signature du dépôt.
  //    La signature est réglée une fois dans la configuration locale du dépôt (ORGANISATION.md). Un commit
  //    fait avec la configuration globale d'un PC (autre nom, autre adresse) serait public pour toujours.
  const FORMAT = /^(feat|fix|test|docs|refactor|perf|style|chore|build)(\([^)]+\))?!?: \S/;
  const signature = git('config', '--local', 'user.email');
  if (!signature) echecs.push('Signature du dépôt non réglée : lancer les deux `git config user.…` de ORGANISATION.md dans ce dépôt.');
  const commits = (git('log', '--no-merges', '--format=%H %ae %s', `${base}..HEAD`) ?? '').split('\n').filter(Boolean);
  for (const ligne of commits) {
    const [sha, auteur, ...mots] = ligne.split(' ');
    const sujet = mots.join(' ');
    if (!FORMAT.test(sujet)) echecs.push(`Commit ${sha.slice(0, 7)} hors format « type(portée): quoi » : « ${sujet} »`);
    if (!git('diff-tree', '--no-commit-id', '--name-only', '-r', sha)) echecs.push(`Commit ${sha.slice(0, 7)} vide : interdit.`);
    const corps = git('log', '-1', '--format=%B', sha) ?? '';
    if (TRACE_OUTIL.test(corps)) echecs.push(`Commit ${sha.slice(0, 7)} : le message contient une trace d'outil (« ${corps.match(TRACE_OUTIL)[0]} ») : \`git commit --amend\` pour le réécrire.`);
    if (signature && auteur !== signature) echecs.push(`Commit ${sha.slice(0, 7)} signé « ${auteur} » au lieu de « ${signature} » : \`git commit --amend --reset-author --no-edit\`.`);
  }
}

function versRegex(motif) {
  const echappe = motif
    .replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`)
    .replaceAll(/\*\*\/?/g, '\u0000')
    .replaceAll('*', '[^/]*')
    .replaceAll('\u0000', '.*');
  return new RegExp(`^${echappe}$`);
}
function autorise(fichier, motifs, pole) {
  const dossierEquipe = /^docs\/equipe\/([^/]+)\//.exec(fichier);
  if (dossierEquipe && dossierEquipe[1] !== pole) return false;
  if (motifs.some((m) => m.startsWith('!') && versRegex(m.slice(1)).test(fichier))) return false;
  return motifs.some((m) => !m.startsWith('!') && versRegex(m).test(fichier));
}

// Gel de fin de nuit : seulement des correctifs (le dernier relevé ne doit pas régresser).
if (process.env.NDI_GEL && Date.now() > Date.parse(process.env.NDI_GEL)) {
  avertissements.push('Gel en cours : correctifs uniquement, aucune nouvelle fonction.');
}

for (const a of avertissements) console.log(`⚠️  ${a}`);
if (echecs.length === 0) {
  console.log(`✅ Garde-fou vert : tests, couverture ≥ ${SEUIL} %, ${rapide ? 'audit sauté' : 'dépendances'}, workflow, secrets.`);
  process.exit(0);
}
const message = `❌ Garde-fou rouge, push bloqué :\n- ${echecs.join('\n- ')}`;
if (modeHook) {
  console.error(message);
  process.exit(2);
}
console.log(message);
process.exit(1);
