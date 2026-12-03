// Labo de vérification (défi Data Detective) : un résultat affiché par le musée, sa règle, ses
// sources, et les incohérences qu'on rejoue sur les chiffres relevés dans les archives officielles.
// Tout est recalculé depuis src/data/editions.json : rien n'est écrit en dur.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EDITIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'editions.json');

export function lireEditions(fichier = EDITIONS, logger) {
  try {
    const lu = JSON.parse(readFileSync(fichier, 'utf8'));
    return (Array.isArray(lu) ? lu : []).filter((e) => Number.isInteger(e?.annee)).sort((a, b) => a.annee - b.annee);
  } catch (e) {
    logger?.warn('labo', `Éditions illisibles : ${e.code ?? e.message}`);
    return [];
  }
}

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const fr = (n) => (Number.isFinite(n) ? nombre.format(n) : 'inconnu');
export const facteur = (x) => `×${x.toFixed(1).replace('.', ',')}`;
const positif = (n) => Number.isInteger(n) && n > 0;
const closes = (editions) => editions.filter((e) => e.close && positif(e.participants));

// Multiplication entre la première et la dernière ligne d'un jeu de données trié par année.
export function multiplication(lignes) {
  const depart = lignes[0];
  const arrivee = lignes.at(-1);
  const valeur = arrivee.participants / depart.participants;
  return {
    valeur: Math.round(valeur * 10) / 10,
    texte: facteur(valeur),
    calcul: `${fr(arrivee.participants)} participants (${arrivee.annee}) ÷ ${fr(depart.participants)} (${depart.annee})`,
    depart: { annee: depart.annee, participants: depart.participants },
    arrivee: { annee: arrivee.annee, participants: arrivee.participants },
  };
}

export function moyenne(lignes) {
  const total = lignes.reduce((s, l) => s + l.participants, 0);
  return { valeur: Math.round(total / lignes.length), texte: fr(Math.round(total / lignes.length)), calcul: `${fr(total)} participants ÷ ${lignes.length} éditions` };
}

export const REGLE =
  'Participants de la dernière édition close ÷ participants de la première (2007), arrondi à une décimale. Une édition en cours ne compte pas.';

export function resultat(editions) {
  const base = closes(editions);
  if (base.length < 2) return null;
  const m = multiplication(base);
  return {
    phrase: `La Nuit de l’Info a été multipliée par ${m.texte.slice(1)} en participants depuis ${m.depart.annee}.`,
    regle: REGLE,
    multiplication: m,
    moyenne: moyenne(base),
    sources: [base[0], base.at(-1)].map((e) => ({ annee: e.annee, url: e.source })),
  };
}

const mesure = (libelle, avant, apres, calculAvant, calculApres) => ({ libelle, avant, apres, ...(calculAvant ? { calculAvant, calculApres } : {}) });
const mesureMultiplication = (avant, apres) => {
  const a = multiplication(avant);
  const b = multiplication(apres);
  return mesure(`Multiplication des participants depuis ${a.depart.annee}`, a.texte, b.texte, a.calcul, b.calcul);
};
const mesureMoyenne = (avant, apres) => {
  const a = moyenne(avant);
  const b = moyenne(apres);
  return mesure('Participants par édition, en moyenne', a.texte, b.texte, a.calcul, b.calcul);
};
const remplacer = (lignes, annee, participants) => lignes.map((l) => (l.annee === annee ? { ...l, participants } : l));
const heure = (iso) => /T(\d\d):(\d\d)/.exec(String(iso))?.slice(1).join(' h ') ?? 'pendant la Nuit';

// Contexte sourcé d'une édition atypique.
const CONTEXTES = {
  2020: 'La page de l’édition cite un défi « Calendrier de l’Avent des Confinés » : la Nuit s’est tenue en pleine crise sanitaire.',
};

// Une édition comptée avant d'être finie : le chiffre provisoire passe pour définitif.
function casEnCours(editions, base) {
  return editions
    .filter((e) => !e.close && positif(e.releveEnCours?.participants))
    .map((e) => {
      const brut = [...base, { annee: e.annee, participants: e.releveEnCours.participants }];
      return {
        id: `en-cours-${e.annee}`,
        annee: e.annee,
        nature: 'Donnée incomplète',
        titre: `L’édition ${e.annee} comptée avant la fin`,
        constat: `La page des statistiques affiche déjà ${e.annee} : ${fr(e.releveEnCours.participants)} participants relevés à ${heure(e.releveEnCours.quand)}, pendant la Nuit. Ce chiffre est provisoire, et un calcul naïf le prend pour la dernière valeur.`,
        correction: 'Ne comparer que des éditions closes.',
        conseil: { choix: 'accepter', raison: 'Un chiffre provisoire ne se compare pas à une édition terminée.' },
        mesures: [mesureMultiplication(brut, base), mesureMoyenne(brut, base)],
        sources: [e.source],
      };
    });
}

// Une année qui s'effondre de plus de moitié : vraie valeur, mais édition à part.
function casChute(base) {
  return base.flatMap((e, i) => {
    const avant = base[i - 1];
    if (!avant || e.participants >= avant.participants / 2) return [];
    const sans = base.filter((x) => x.annee !== e.annee);
    const baisse = Math.round((1 - e.participants / avant.participants) * 100);
    return [
      {
        id: `chute-${e.annee}`,
        annee: e.annee,
        nature: 'Valeur à part',
        titre: `${e.annee}, l’édition à part`,
        constat: `${fr(e.participants)} participants contre ${fr(avant.participants)} un an plus tôt, soit ${baisse} % de moins.${CONTEXTES[e.annee] ? ` ${CONTEXTES[e.annee]}` : ''}`,
        correction: `Écarter ${e.annee} de la moyenne. La multiplication depuis ${base[0].annee}, elle, ne dépend pas de cette année.`,
        conseil: { choix: 'verifier', raison: 'Le chiffre est vrai : l’écarter change ce que raconte la moyenne.' },
        mesures: [mesureMoyenne(base, sans), mesureMultiplication(base, sans)],
        sources: [avant.source, e.source],
      },
    ];
  });
}

// Le tableau par hub d'une page ne retombe pas sur le total annoncé (plus de 1 % d'écart).
function casDetail(base) {
  return base
    .filter((e) => positif(e.detailSites?.participants) && Math.abs(e.detailSites.participants - e.participants) > e.participants / 100)
    .map((e) => {
      const d = e.detailSites;
      const ecart = d.participants - e.participants;
      const corrige = remplacer(base, e.annee, d.participants);
      return {
        id: `detail-${e.annee}`,
        annee: e.annee,
        nature: 'Données incohérentes',
        titre: `${e.annee} : le détail ne retombe pas sur le total`,
        constat: `La page annonce ${fr(e.participants)} participants et ${fr(e.equipes)} équipes. Son tableau par hub (${d.sites} lignes) additionne ${fr(d.participants)} participants et ${fr(d.equipes)} équipes : ${fr(Math.abs(ecart))} de ${ecart > 0 ? 'plus' : 'moins'}.`,
        correction: 'Remplacer le total annoncé par la somme du détail.',
        conseil: { choix: 'verifier', raison: 'La page ne permet pas de savoir lequel des deux chiffres est juste.' },
        mesures: [
          mesure(`Participants en ${e.annee}`, fr(e.participants), fr(d.participants)),
          mesureMoyenne(base, corrige),
          mesureMultiplication(base, corrige),
        ],
        sources: [e.statistiques ?? e.source],
      };
    });
}

// Une case vide dans le résumé d'une page, que son propre tableau par hub permet de remplir.
function casManque(base) {
  return base
    .filter((e) => e.sites == null && positif(e.detailSites?.sites))
    .map((e) => {
      const connus = base.reduce((s, x) => s + (x.sites ?? 0), 0);
      const renseignees = base.filter((x) => x.sites != null).length;
      return {
        id: `manque-${e.annee}`,
        annee: e.annee,
        nature: 'Donnée manquante',
        titre: `${e.annee} : le nombre de sites manque`,
        constat: `Le résumé de ${e.annee} donne ${fr(e.participants)} participants et ${fr(e.equipes)} équipes, mais ni les sites ni les défis. Son tableau par hub compte ${e.detailSites.sites} lignes, dont la somme retombe sur ${fr(e.detailSites.participants)} participants.`,
        correction: 'Reprendre le nombre de sites dans le tableau par hub de la même page.',
        conseil: { choix: 'accepter', raison: 'La somme du tableau retombe exactement sur le total annoncé.' },
        mesures: [
          mesure(`Sites en ${e.annee}`, 'inconnu', fr(e.detailSites.sites)),
          mesure('Sites cumulés depuis 2007', `${fr(connus)} sur ${renseignees} éditions`, `${fr(connus + e.detailSites.sites)} sur ${renseignees + 1} éditions`),
          mesureMultiplication(base, base),
        ],
        sources: [e.source, e.statistiques ?? e.source],
      };
    });
}

export function cas(editions) {
  const base = closes(editions);
  if (base.length < 2) return [];
  return [...casEnCours(editions, base), ...casChute(base), ...casDetail(base), ...casManque(base)];
}

// Le tableau des données, avec ce que le contrôle signale sur chaque ligne.
export function controles(editions) {
  const signales = new Map(cas(editions).map((c) => [c.annee, c.id]));
  return editions.map((e) => {
    const notes = [];
    if (!e.close) notes.push('édition en cours');
    for (const [champ, nom] of [['participants', 'participants'], ['equipes', 'équipes'], ['sites', 'sites'], ['defis', 'défis']]) {
      if (e.close && e[champ] == null) notes.push(`${nom} non renseignés`);
    }
    const d = e.detailSites;
    if (d && e.close) {
      if (d.participants !== e.participants) notes.push(`détail : ${fr(d.participants)} participants`);
      if (d.equipes !== e.equipes) notes.push(`détail : ${fr(d.equipes)} équipes`);
    }
    return {
      annee: e.annee,
      participants: e.close ? e.participants : (e.releveEnCours?.participants ?? null),
      equipes: e.close ? e.equipes : (e.releveEnCours?.equipes ?? null),
      sites: e.close ? e.sites : (e.releveEnCours?.sites ?? null),
      defis: e.close ? e.defis : (e.releveEnCours?.defis ?? null),
      close: Boolean(e.close),
      source: e.source,
      cas: signales.get(e.annee) ?? null,
      notes,
    };
  });
}
