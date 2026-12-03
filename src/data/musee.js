// Les collections du musée : œuvres et salles. Seule source pour la 3D, la visite
// sans 3D, le terminal, le guide (MCP) et la machine à souvenirs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifierDisposition } from './disposition.js';

export const TYPES = ['reelle', 'futur'];
export const RARETES = ['commune', 'rare', 'légendaire'];
// « couloir » : un passage du musée en 3D (la grande galerie), sans œuvre, absent de la visite sans 3D.
export const TYPES_SALLE = ['accueil', 'theme', 'special', 'couloir'];
export const BORNES = { reelle: [2006, 2026], futur: [2026, 2046] };
export const MOTS = [60, 120];

const ICI = path.dirname(fileURLToPath(import.meta.url));
const lire = (nom) => JSON.parse(readFileSync(path.join(ICI, nom), 'utf8'));

// Les 20 éditions de la Nuit de l'Info (fichier du pôle portes), triées par année.
export const lireEditions = () => [...lire('editions.json')].sort((a, b) => a.annee - b.annee);

// L'éditeur, le contact et les hébergeurs du site : écrits une seule fois, ici.
export const lireSite = () => lire('site.json');

export const compterMots = (texte) => String(texte ?? '').split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;

const urlValide = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
const dateIso = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// Renvoie la liste des problèmes d'une œuvre (vide si elle est conforme).
export function verifierOeuvre(o, idsSalles) {
  const p = [];
  const ou = `œuvre « ${o?.id ?? '?'} »`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o?.id ?? '')) p.push(`${ou} : id invalide`);
  if (!o?.titre) p.push(`${ou} : titre manquant`);
  if (!TYPES.includes(o?.type)) p.push(`${ou} : type « ${o?.type} » inconnu`);
  if (!RARETES.includes(o?.rarete)) p.push(`${ou} : rareté « ${o?.rarete} » inconnue`);
  if (!idsSalles.includes(o?.salle)) p.push(`${ou} : salle « ${o?.salle} » inconnue`);
  const [min, max] = BORNES[o?.type] ?? [0, 0];
  if (!Number.isInteger(o?.annee) || o.annee < min || o.annee > max) p.push(`${ou} : année ${o?.annee} hors de ${min}-${max}`);
  if (!o?.resume || o.resume.length > 160) p.push(`${ou} : phrase de réveil absente ou trop longue`);
  const n = compterMots(o?.texte);
  if (n < MOTS[0] || n > MOTS[1]) p.push(`${ou} : cartel de ${n} mots (attendu ${MOTS[0]} à ${MOTS[1]})`);
  if (!o?.qui) p.push(`${ou} : « qui » manquant`);
  if (!/^NL-\d{4}-\d{3}$/.test(o?.inventaire ?? '') || !o.inventaire.startsWith(`NL-${o.annee}-`)) p.push(`${ou} : numéro d'inventaire invalide`);
  if (o?.type === 'reelle') {
    if (!urlValide(o.source)) p.push(`${ou} : source absente ou non https`);
    if (!o.sourceNom) p.push(`${ou} : nom de la source manquant`);
    if (!dateIso(o.sourceDate)) p.push(`${ou} : date de consultation de la source invalide`);
  }
  if (o?.visuel && (!o.credit || !o.alt)) p.push(`${ou} : visuel sans crédit ou sans texte alternatif`);
  // L'objet physique que l'atelier modélise pour le musée en 3D, décrit en une phrase.
  if (typeof o?.objet3d !== 'string' || o.objet3d.length < 30 || o.objet3d.length > 300) p.push(`${ou} : objet 3D non décrit`);
  return p;
}

export function verifierMusee({ oeuvres, salles }) {
  const p = [];
  const idsSalles = salles.map((s) => s.id);
  for (const s of salles) {
    if (!s.id || !s.nom || !s.description) p.push(`salle « ${s.id ?? '?'} » incomplète`);
    if (!TYPES_SALLE.includes(s.type)) p.push(`salle « ${s.id} » : type « ${s.type} » inconnu`);
  }
  if (new Set(idsSalles).size !== idsSalles.length) p.push('deux salles ont le même id');
  const ids = oeuvres.map((o) => o.id);
  if (new Set(ids).size !== ids.length) p.push('deux œuvres ont le même id');
  const inventaires = oeuvres.map((o) => o.inventaire);
  if (new Set(inventaires).size !== inventaires.length) p.push('deux œuvres ont le même numéro d’inventaire');
  for (const o of oeuvres) p.push(...verifierOeuvre(o, idsSalles));
  p.push(...verifierDisposition(salles, oeuvres));
  return p;
}

// Charge et vérifie les collections. Un fichier non conforme arrête le serveur au
// démarrage plutôt que d'exposer une œuvre sans source.
export function chargerMusee({ oeuvres = lire('oeuvres.json'), salles = lire('salles.json') } = {}) {
  const problemes = verifierMusee({ oeuvres, salles });
  if (problemes.length) throw new Error(`Données du musée non conformes :\n- ${problemes.join('\n- ')}`);
  const parId = new Map(oeuvres.map((o) => [o.id, o]));
  const salleDe = new Map(salles.map((s) => [s.id, s]));
  const triees = [...salles].sort((a, b) => a.ordre - b.ordre);
  return {
    oeuvres,
    salles: triees,
    oeuvre: (id) => parId.get(String(id)) ?? null,
    salle: (id) => salleDe.get(String(id)) ?? null,
    oeuvresDe: (idSalle) => oeuvres.filter((o) => o.salle === idSalle),
    sallesThematiques: () => triees.filter((s) => s.type === 'theme'),
  };
}
