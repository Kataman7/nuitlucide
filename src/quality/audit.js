// Contrôle de confiance d'un résultat affiché (défi « Data Detective », BGH).
// On ne se contente pas d'afficher un chiffre : on montre d'où il vient,
// quelles données sont douteuses (doublons, manquantes, incohérentes) et ce
// que vaudrait le résultat une fois ces anomalies corrigées.

/**
 * @param {object[]} records
 * @param {object} opts
 * @param {(r: object) => string} [opts.identity] clé qui définit un doublon
 * @param {string[]} [opts.required] champs obligatoires
 * @param {{ nom: string, test: (r: object) => boolean, message: string }[]} [opts.rules]
 */
export function audit(records, { identity = (r) => JSON.stringify(r), required = [], rules = [] } = {}) {
  const seen = new Map();
  const doublons = [];
  const manquants = [];
  const incoherents = [];
  const suspects = new Set();

  records.forEach((r, index) => {
    const key = identity(r);
    if (seen.has(key)) {
      doublons.push({ index, premier: seen.get(key), cle: key });
      suspects.add(index);
    } else seen.set(key, index);

    for (const f of required) {
      if (r[f] === undefined || r[f] === null || r[f] === '') {
        manquants.push({ index, champ: f });
        suspects.add(index);
      }
    }
    for (const rule of rules) {
      if (!rule.test(r)) {
        incoherents.push({ index, regle: rule.nom, message: rule.message });
        suspects.add(index);
      }
    }
  });

  const fiables = records.filter((_, i) => !suspects.has(i));
  const score = records.length ? Math.round((fiables.length / records.length) * 100) : 100;
  return {
    total: records.length,
    fiables: fiables.length,
    scoreConfiance: score,
    niveau: score >= 95 ? 'élevée' : score >= 80 ? 'moyenne' : 'faible',
    doublons,
    manquants,
    incoherents,
    sansDoublons: records.filter((_, i) => !doublons.some((d) => d.index === i)),
  };
}

/**
 * Explique un résultat calculé : valeur affichée vs valeur corrigée.
 * compute(records) => number
 */
export function explainResult(records, compute, opts) {
  const rapport = audit(records, opts);
  const affiche = compute(records);
  const corrige = compute(rapport.sansDoublons);
  const raisons = [];
  if (rapport.doublons.length) raisons.push(`${rapport.doublons.length} doublon(s) compté(s) en trop`);
  if (rapport.manquants.length) raisons.push(`${rapport.manquants.length} valeur(s) manquante(s)`);
  if (rapport.incoherents.length) raisons.push(`${rapport.incoherents.length} incohérence(s) détectée(s)`);
  return {
    affiche,
    corrige,
    ecart: corrige - affiche,
    confiance: rapport.niveau,
    scoreConfiance: rapport.scoreConfiance,
    explication: raisons.length ? raisons.join(', ') : 'aucune anomalie détectée',
    rapport,
  };
}
