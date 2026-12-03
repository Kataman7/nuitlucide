// L'exposition éphémère « Ton souvenir du futur » : le visiteur compose un souvenir en
// quatre choix fermés (domaine, porteurs, réussite, année), sans texte libre. Ce module lit
// les listes (src/data/souvenir-futur.json) et vérifie qu'elles tiennent sur un bouton.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compterMots } from './musee.js';

export const ETAPES = ['domaine', 'porteurs', 'reussite', 'annee'];
export const CHOIX = [5, 8];
export const LIBELLE_MAX = 40;
export const MOTS_AMORCE = [40, 70];
export const PERIODE = [2027, 2046];

const ICI = path.dirname(fileURLToPath(import.meta.url));
export const lireSouvenirFutur = () => JSON.parse(readFileSync(path.join(ICI, 'souvenir-futur.json'), 'utf8'));

function verifierChoix(choix, ou, p) {
  const [min, max] = CHOIX;
  if (!Array.isArray(choix) || choix.length < min || choix.length > max) {
    p.push(`${ou} : ${choix?.length ?? 0} choix (attendu ${min} à ${max})`);
    return [];
  }
  for (const c of choix) {
    if (!/^[a-z0-9-]+$/.test(c?.id ?? '')) p.push(`${ou} : id « ${c?.id} » invalide`);
    if (!c?.libelle || c.libelle.length > LIBELLE_MAX) p.push(`${ou} : libellé « ${c?.libelle} » absent ou trop long`);
  }
  const ids = choix.map((c) => c?.id);
  if (new Set(ids).size !== ids.length) p.push(`${ou} : deux choix ont le même id`);
  return ids;
}

// Renvoie la liste des problèmes (vide si l'exposition se tient).
export function verifierSouvenirFutur(s) {
  const p = [];
  if (!s?.titre || !s.intro) p.push('titre ou introduction manquant');
  const etapes = new Map((s?.etapes ?? []).map((e) => [e.id, e]));
  if ([...etapes.keys()].join() !== ETAPES.join()) p.push(`étapes attendues : ${ETAPES.join(', ')}`);
  for (const e of etapes.values()) if (!e.question) p.push(`étape « ${e.id} » sans question`);
  const domaines = verifierChoix(etapes.get('domaine')?.choix, 'domaine', p);
  const porteurs = verifierChoix(etapes.get('porteurs')?.choix, 'porteurs', p);
  // Chaque domaine a ses propres réussites, toutes au même nombre de choix.
  const parDomaine = etapes.get('reussite')?.parDomaine ?? {};
  for (const d of domaines) verifierChoix(parDomaine[d], `réussites « ${d} »`, p);
  const annees = verifierChoix(etapes.get('annee')?.choix, 'année', p);
  for (const a of annees) if (!(Number(a) >= PERIODE[0] && Number(a) <= PERIODE[1])) p.push(`année ${a} hors de ${PERIODE.join('-')}`);

  for (const a of s?.amorces ?? []) {
    const ou = `amorce « ${a.id} »`;
    if (!a.titre || !a.qui) p.push(`${ou} : titre ou « qui » manquant`);
    if (!domaines.includes(a.domaine)) p.push(`${ou} : domaine « ${a.domaine} » inconnu`);
    if (!porteurs.includes(a.porteurs)) p.push(`${ou} : porteurs « ${a.porteurs} » inconnus`);
    if (!(a.annee >= PERIODE[0] && a.annee <= PERIODE[1])) p.push(`${ou} : année ${a.annee} hors de ${PERIODE.join('-')}`);
    const n = compterMots(a.texte);
    if (n < MOTS_AMORCE[0] || n > MOTS_AMORCE[1]) p.push(`${ou} : ${n} mots (attendu ${MOTS_AMORCE.join(' à ')})`);
  }
  return p;
}
