// Petites mémoires du serveur (compteur des réveils, décisions du labo) : un fichier JSON chacune,
// hors du dépôt. Si l'écriture échoue, le site continue en mémoire et le signale (« persistant: false »).
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// DONNEES_DIR, sinon à côté du journal du serveur (dossier forcément inscriptible), sinon ./var.
export function dossierDonnees(env = process.env) {
  if (env.DONNEES_DIR) return env.DONNEES_DIR;
  if (env.LOG_FILE) return path.dirname(env.LOG_FILE);
  return path.join(RACINE, 'var');
}

export function creerStockage({ fichier = null, defaut, valide = () => true, logger } = {}) {
  let persistant = Boolean(fichier);

  function lire() {
    if (!fichier || !existsSync(fichier)) return defaut();
    try {
      const lu = JSON.parse(readFileSync(fichier, 'utf8'));
      if (valide(lu)) return lu;
      throw new Error('contenu inattendu');
    } catch (e) {
      // Un fichier abîmé est mis de côté, jamais écrasé en silence.
      logger?.error('stockage', `Lecture impossible : ${e.message}`, { fichier: path.basename(fichier) });
      try {
        copyFileSync(fichier, `${fichier}.abime`);
      } catch {
        persistant = false;
      }
      return defaut();
    }
  }

  let valeur = lire();

  return {
    lire: () => valeur,
    ecrire(nouvelle) {
      valeur = nouvelle;
      if (!fichier) return;
      try {
        mkdirSync(path.dirname(fichier), { recursive: true });
        writeFileSync(`${fichier}.tmp`, JSON.stringify(nouvelle));
        renameSync(`${fichier}.tmp`, fichier);
        persistant = true;
      } catch (e) {
        persistant = false;
        logger?.warn('stockage', `Écriture impossible : ${e.message}`, { fichier: path.basename(fichier) });
      }
    },
    persistant: () => persistant,
  };
}

// Limite glissante en mémoire : `max` passages par clé sur `fenetreMs`.
export function creerLimite({ max, fenetreMs, maintenant = Date.now, clesMax = 5000 }) {
  const passages = new Map();
  return (cle) => {
    const t = maintenant();
    if (passages.size >= clesMax) {
      for (const [k, v] of passages) if (t - v.at(-1) >= fenetreMs) passages.delete(k);
      if (passages.size >= clesMax) passages.clear();
    }
    const recents = (passages.get(cle) ?? []).filter((x) => t - x < fenetreMs);
    if (recents.length >= max) return false;
    recents.push(t);
    passages.set(cle, recents);
    return true;
  };
}

// La clé des limites : l'adresse transmise par le relais, sinon celle de la connexion.
export const visiteurDe = (req) => String(req.headers['cf-connecting-ip'] ?? req.ip ?? 'inconnu');
