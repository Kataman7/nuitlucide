// Le musée vu par le guide : œuvres et salles lues dans src/data/ (la même source que la visite).
// Lecture tolérante : un fichier absent ou une fiche incomplète n'arrête jamais le serveur.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DONNEES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const ANNEE_DU_SUJET = 2026;
const RARETES = ['commune', 'rare', 'légendaire'];
const MOTS_VIDES = new Set(
  'a au aux avec ce ces dans de des du elle en et il la le les leur ma mes moi mon ou par pas pour qu que qui quoi sa se ses son sur ta te tes toi ton tu un une vos votre je me nous vous est sont montre montrez parle parlez oeuvre oeuvres musee salle visite theme'.split(' '),
);

export const normaliser = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const mots = (s) => normaliser(s).split(' ').filter((m) => m.length > 1 && !MOTS_VIDES.has(m));
// « vaccins » doit trouver « vaccin » : on compare sans le pluriel.
const sansPluriel = (m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m);
const contient = (texte, mot) => {
  const r = sansPluriel(mot);
  return texte.split(' ').some((t) => (r.length > 3 ? t.startsWith(r) : t === r || t === mot));
};

const chaine = (v) => (Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v ?? '')).trim();
const adresse = (v) => (/^https?:\/\//.test(chaine(v)) ? chaine(v) : null);
const nombre = (v) => (Number.isFinite(Number(v)) && chaine(v) ? Number(v) : null);

// La racine d'un souvenir : la réussite bien réelle dont il est né, datée et sourcée.
function versRacine(r) {
  const titre = chaine(r?.titre);
  if (!titre) return null;
  return {
    titre,
    annee: nombre(r.annee),
    resume: chaine(r.resume),
    texte: chaine(r.texte),
    qui: chaine(r.qui),
    date: chaine(r.date) || null,
    lieu: chaine(r.lieu) || null,
    source: adresse(r.source),
    sourceNom: chaine(r.sourceNom) || null,
    sourceDate: chaine(r.sourceDate) || null,
    visuel: chaine(r.visuel) || null,
    credit: chaine(r.credit) || null,
    creditUrl: adresse(r.creditUrl),
    alt: chaine(r.alt) || null,
  };
}

function versOeuvre(o) {
  const id = chaine(o?.id);
  const titre = chaine(o?.titre);
  if (!id || !titre) return null;
  const annee = nombre(o.annee);
  const racine = versRacine(o.racine);
  const type = o.type === 'futur' || o.type === 'reelle' ? o.type : racine || annee > ANNEE_DU_SUJET ? 'futur' : 'reelle';
  const rarete = RARETES.find((r) => normaliser(r) === normaliser(o.rarete)) ?? 'commune';
  return {
    id,
    titre,
    annee,
    salle: chaine(o.salle),
    type,
    racine,
    resume: chaine(o.resume),
    texte: chaine(o.texte),
    qui: chaine(o.qui),
    source: adresse(o.source),
    sourceNom: chaine(o.sourceNom) || null,
    inventaire: chaine(o.inventaire) || null,
    lieu: chaine(o.lieu) || null,
    sourceDate: chaine(o.sourceDate) || null,
    visuel: chaine(o.visuel) || null,
    credit: chaine(o.credit) || null,
    rarete,
  };
}

function versSalle(s) {
  const id = chaine(s?.id ?? s?.slug);
  if (!id) return null;
  return { id, nom: chaine(s.nom ?? s.titre) || id, description: chaine(s.description ?? s.resume ?? s.texte) };
}

// Cherche une fiche par identifiant, puis par nom exact, puis par nom partiel s'il n'y en a qu'une.
function retrouver(liste, ref, nom) {
  const brut = chaine(ref);
  const n = normaliser(brut);
  if (!n) return null;
  const exacte = liste.find((x) => x.id === brut) ?? liste.find((x) => normaliser(x.id) === n || normaliser(x[nom]) === n);
  if (exacte) return exacte;
  const proches = n.length >= 3 ? liste.filter((x) => normaliser(x[nom]).includes(n)) : [];
  return proches.length === 1 ? proches[0] : null;
}

const parAnnee = (a, b) => (a.annee ?? 0) - (b.annee ?? 0) || a.titre.localeCompare(b.titre, 'fr');
const parRarete = (a, b) => RARETES.indexOf(b.rarete) - RARETES.indexOf(a.rarete) || parAnnee(a, b);

export function creerMusee({ oeuvres = [], salles = [] } = {}) {
  const fiches = oeuvres.map(versOeuvre).filter(Boolean);
  const pieces = salles.map(versSalle).filter(Boolean);
  // Une salle citée par une œuvre mais absente de salles.json reste visitable.
  for (const o of fiches) {
    if (o.salle && !pieces.some((s) => s.id === o.salle)) pieces.push({ id: o.salle, nom: o.salle, description: '' });
  }
  const nomSalle = (id) => pieces.find((s) => s.id === id)?.nom ?? id;
  const trouverSalle = (ref) => {
    const directe = retrouver(pieces, ref, 'nom');
    if (directe) return directe;
    const voulus = mots(ref);
    const proches = voulus.length ? pieces.filter((s) => voulus.every((m) => contient(normaliser(`${s.id} ${s.nom}`), m))) : [];
    return proches.length === 1 ? proches[0] : null;
  };
  // On cherche aussi dans la racine : « vaccin » mène au souvenir né des vaccins.
  const deRacine = (r) => (r ? `${r.titre} ${r.resume} ${r.texte} ${r.qui} ${r.annee ?? ''}` : '');
  const foin = (o) => normaliser(`${o.titre} ${o.resume} ${o.texte} ${o.qui} ${nomSalle(o.salle)} ${o.annee ?? ''} ${deRacine(o.racine)}`);

  // Score d'une œuvre pour des mots cherchés : un mot dans le titre pèse plus lourd.
  function classer(liste, voulus) {
    if (!voulus.length) return [...liste].sort(parAnnee).map((o) => ({ o, trouves: 0 }));
    return liste
      .map((o) => {
        const titre = normaliser(`${o.titre} ${o.racine?.titre ?? ''}`);
        const tout = foin(o);
        const trouves = voulus.filter((m) => contient(tout, m));
        return { o, trouves: trouves.length, score: trouves.length * 10 + trouves.filter((m) => contient(titre, m)).length };
      })
      .filter((x) => x.trouves > 0)
      .sort((a, b) => b.score - a.score || parAnnee(a.o, b.o));
  }

  return {
    oeuvres: fiches,
    salles: pieces,
    nomSalle,
    oeuvre: (ref) => retrouver(fiches, ref, 'titre'),
    salle: trouverSalle,
    dansSalle: (id) => fiches.filter((o) => o.salle === id).sort(parAnnee),

    chercher({ texte, salle, depuis, jusqua, avecSource, limite = 8 } = {}) {
      let liste = fiches;
      if (salle) {
        const s = trouverSalle(salle);
        if (!s) return { total: 0, resultats: [], salleInconnue: true };
        liste = liste.filter((o) => o.salle === s.id);
      }
      if (depuis) liste = liste.filter((o) => o.annee !== null && o.annee >= depuis);
      if (jusqua) liste = liste.filter((o) => o.annee !== null && o.annee <= jusqua);
      if (avecSource) liste = liste.filter((o) => (o.racine ?? o).source);
      const voulus = mots(texte);
      const classes = classer(liste, voulus);
      // D'abord les œuvres qui contiennent tous les mots ; sinon celles qui en contiennent un.
      const complets = classes.filter((x) => x.trouves === voulus.length);
      const retenus = (complets.length ? complets : classes).map((x) => x.o);
      return { total: retenus.length, resultats: retenus.slice(0, limite) };
    },

    // Parcours sur un thème : une salle, sinon des mots-clés, sinon les pièces les plus rares.
    visite(theme, etapes = 4) {
      const s = trouverSalle(theme);
      let candidates = s ? fiches.filter((o) => o.salle === s.id) : classer(fiches, mots(theme)).map((x) => x.o);
      const horsTheme = candidates.length === 0;
      if (horsTheme) candidates = [...fiches].sort(parRarete);
      else if (s) candidates = [...candidates].sort(parRarete);
      const reelles = candidates.filter((o) => o.type === 'reelle');
      const futurs = candidates.filter((o) => o.type === 'futur');
      // Un tiers du chemin se passe dans le futur, quand le thème en a.
      const partFutur = Math.min(futurs.length, Math.max(Math.floor(etapes / 3), etapes - reelles.length));
      const choisies = [...reelles.slice(0, etapes - partFutur), ...futurs.slice(0, partFutur)].sort(parAnnee);
      return { salle: s, horsTheme, oeuvres: choisies };
    },
  };
}

function lireListe(fichier, cle, logger) {
  try {
    const lu = JSON.parse(readFileSync(fichier, 'utf8'));
    const liste = Array.isArray(lu) ? lu : lu?.[cle];
    return Array.isArray(liste) ? liste : [];
  } catch (e) {
    logger?.warn('musee', `${path.basename(fichier)} illisible : ${e.code ?? e.message}`);
    return [];
  }
}

export function chargerMusee({ dossier = DONNEES, logger } = {}) {
  return creerMusee({
    oeuvres: lireListe(path.join(dossier, 'oeuvres.json'), 'oeuvres', logger),
    salles: lireListe(path.join(dossier, 'salles.json'), 'salles', logger),
  });
}
