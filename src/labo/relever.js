// Relève les sources des racines et date le résultat : node src/labo/relever.js
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chargerMusee } from '../mcp/musee.js';
import { relever } from './sources.js';

export const FICHIER_RELEVE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'releve-sources.json');
// Les relectures au navigateur vivent à part : un nouveau relevé ne les efface pas.
export const FICHIER_RELECTURES = path.join(path.dirname(FICHIER_RELEVE), 'relectures.json');

// Le dernier relevé, ou null s'il manque ou ne se lit pas : le labo dit alors « à relire ».
export function lireReleve(fichier = FICHIER_RELEVE, logger) {
  try {
    return JSON.parse(readFileSync(fichier, 'utf8'));
  } catch (e) {
    logger?.warn('labo', `Relevé des sources illisible : ${e.message}`);
    return null;
  }
}

export async function executer({ musee = chargerMusee(), chercher = fetch, fichier = FICHIER_RELEVE, maintenant = Date.now, dire = console.log } = {}) {
  const releve = await relever({ oeuvres: musee.oeuvres, chercher, maintenant });
  writeFileSync(fichier, `${JSON.stringify(releve, null, 1)}\n`);
  for (const r of releve.resultats) dire(`${r.verdict.padEnd(10)} ${r.statut} ${r.id}`);
  return releve;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await executer();
