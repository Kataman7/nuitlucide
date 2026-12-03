// Assemble edge/dist, le dossier envoyé à l'edge : le site (www/) et les bibliothèques
// du navigateur que le serveur sert depuis node_modules, aux mêmes adresses (src/app.js).
// Dossier ignoré par git, refait à chaque mise en ligne.
//   node edge/construire.js
import { cpSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const COPIES = [
  ['www', '.'],
  ['node_modules/three/build', 'vendor/three'],
  ['node_modules/three/examples/jsm', 'vendor/three/addons'],
  ['node_modules/@fontsource-variable', 'vendor/fontsource-variable'],
  ['node_modules/@fontsource', 'vendor/fontsource'],
];

// Plafond d'un fichier sur Workers Static Assets : 25 Mio. Au-delà, il va sur R2 (medias.nuitlucide.fr).
export const TAILLE_MAX = 25 * 1024 * 1024;

export const aGarder = (chemin) => {
  const nom = path.basename(chemin);
  if (nom === '.DS_Store' || nom === 'Thumbs.db') return false;
  const info = statSync(chemin);
  return info.isDirectory() || info.size <= TAILLE_MAX;
};

// Liste des fichiers servis par le Worker (hors /vendor/, servi sans lui) : il sait sans
// essayer si une adresse est un fichier ou une route du serveur.
export const LISTE = '_fichiers.json';

function lister(dossier, base = dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return lister(chemin, base);
    return [`/${path.relative(base, chemin).split(path.sep).join('/')}`];
  });
}

function compter(dossier) {
  let fichiers = 0;
  let octets = 0;
  for (const nom of readdirSync(dossier)) {
    const chemin = path.join(dossier, nom);
    const info = statSync(chemin);
    if (info.isDirectory()) {
      const sous = compter(chemin);
      fichiers += sous.fichiers;
      octets += sous.octets;
    } else {
      fichiers += 1;
      octets += info.size;
    }
  }
  return { fichiers, octets };
}

// En-têtes des fichiers servis sans le Worker (/vendor/, voir wrangler.jsonc).
export const ENTETES_DIRECTS = `/vendor/*
  Cache-Control: public, max-age=604800
  X-Content-Type-Options: nosniff
  Strict-Transport-Security: max-age=15552000
  X-Nuitlucide-Edge: statique-direct
`;

export function construire({ racine, sortie = path.join(racine, 'edge', 'dist') }) {
  rmSync(sortie, { recursive: true, force: true });
  const copies = [];
  for (const [source, destination] of COPIES) {
    const de = path.join(racine, source);
    if (!existsSync(de)) continue;
    cpSync(de, path.join(sortie, destination), { recursive: true, filter: aGarder });
    copies.push(destination);
  }
  writeFileSync(path.join(sortie, '_headers'), ENTETES_DIRECTS);
  const fichiers = lister(sortie).filter((f) => !f.startsWith('/vendor/') && f !== '/_headers').sort((a, b) => a.localeCompare(b));
  writeFileSync(path.join(sortie, LISTE), JSON.stringify(fichiers));
  return { sortie, copies, ...compter(sortie) };
}

const ici = path.dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = construire({ racine: path.join(ici, '..') });
  console.log(`edge/dist : ${r.fichiers} fichiers, ${(r.octets / 1e6).toFixed(1)} Mo (${r.copies.join(', ')})`);
}
