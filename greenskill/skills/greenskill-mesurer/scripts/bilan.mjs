#!/usr/bin/env node
// Bilan d'une intervention GreenSkill : les tokens dépensés pour analyser et
// corriger, contre l'énergie économisée par le code corrigé, et le nombre
// d'exécutions (ou de visites) qu'il faut pour que l'économie rembourse le coût.
//
//   node bilan.mjs intervention.json
//
// Le fichier décrit le coût (tokens) et le gain mesuré par exécution :
// { "tokens": { "entree": 120000, "sortie": 8000, "cacheLecture": 400000 },
//   "gainParExecution": { "cpuSecondes": 0.8, "ko": 350, "requetes": 12 },
//   "executionsParJour": 200 }
//
// Les facteurs d'énergie sont des ordres de grandeur, modifiables dans
// "hypotheses" : ils servent à comparer, pas à certifier.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HYPOTHESES = {
  // Inférence d'un grand modèle de langage, en Wh pour 1 000 tokens.
  // Ordre de grandeur tiré des estimations publiques (Epoch AI, 2025 : environ
  // 0,3 Wh pour une réponse de 500 tokens, quelques Wh pour 10 000 tokens lus).
  whParMilleTokensSortie: 1,
  whParMilleTokensEntree: 0.25,
  whParMilleTokensCache: 0.025,
  // Appareil du visiteur : puissance d'un cœur de processeur occupé, en watts.
  wattsParCoeurActif: 4,
  // Réseau : énergie par mégaoctet transféré, en Wh (0,03 kWh par Go).
  whParMo: 0.03,
  // Serveur : énergie d'une requête HTTP simple, en Wh.
  whParRequete: 0.0001,
};

const arrondi = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/** Énergie (Wh) dépensée par les tokens de l'intervention. */
export function energieTokens(tokens = {}, h = HYPOTHESES) {
  const { entree = 0, sortie = 0, cacheLecture = 0 } = tokens;
  return (entree * h.whParMilleTokensEntree + sortie * h.whParMilleTokensSortie + cacheLecture * h.whParMilleTokensCache) / 1000;
}

/** Énergie (Wh) économisée à chaque exécution du code corrigé. */
export function energieGain(gain = {}, h = HYPOTHESES) {
  const { cpuSecondes = 0, ko = 0, requetes = 0 } = gain;
  return (cpuSecondes * h.wattsParCoeurActif) / 3600 + (ko / 1024) * h.whParMo + requetes * h.whParRequete;
}

/** Bilan complet : coût, gain, seuil de rentabilité en exécutions et en jours. */
export function bilan({ tokens, gainParExecution, executionsParJour = 0, hypotheses = {} }) {
  const h = { ...HYPOTHESES, ...hypotheses };
  const cout = energieTokens(tokens, h);
  const gain = energieGain(gainParExecution, h);
  const seuil = gain > 0 ? Math.ceil(cout / gain) : null;
  const totalTokens = Object.values(tokens ?? {}).reduce((a, b) => a + b, 0);
  return {
    tokens: totalTokens,
    coutWh: arrondi(cout),
    gainWhParExecution: arrondi(gain, 6),
    seuilExecutions: seuil,
    seuilJours: seuil !== null && executionsParJour > 0 ? arrondi(seuil / executionsParJour, 1) : null,
    gainWhParAn: executionsParJour > 0 ? arrondi(gain * executionsParJour * 365, 1) : null,
    hypotheses: h,
  };
}

/** Phrase de synthèse, pour le rapport. */
export function enPhrase(b) {
  if (b.seuilExecutions === null) return `${b.tokens} tokens (${b.coutWh} Wh) dépensés sans gain mesuré : intervention non rentable.`;
  const jours = b.seuilJours === null ? '' : `, soit ${b.seuilJours} jour(s) au volume actuel`;
  return `${b.tokens} tokens (${b.coutWh} Wh) amortis après ${b.seuilExecutions} exécution(s)${jours}.`;
}

/* v8 ignore start -- lecture du fichier passé en ligne de commande */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dossier = path.resolve(process.cwd());
  const fichier = path.resolve(dossier, String(process.argv[2] ?? ''));
  if (!fichier.startsWith(dossier + path.sep) || !fichier.endsWith('.json')) {
    console.error('Usage : node bilan.mjs <fichier.json du dossier courant>');
    process.exit(2);
  }
  const b = bilan(JSON.parse(readFileSync(fichier, 'utf8')));
  console.log(JSON.stringify(b, null, 2));
  console.log(enPhrase(b));
}
/* v8 ignore stop */
