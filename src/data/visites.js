// Les visites guidées : chaque parcours relie 6 à 8 étapes (une œuvre, ou une salle entière
// comme la baie), et le gardien dit une phrase de transition avant chacune. La visite sans 3D, le guide (MCP) et le musée en
// 3D lisent la même liste (src/data/visites.json).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ETAPES = [6, 8];
export const TRANSITION_MAX = 200;

const ICI = path.dirname(fileURLToPath(import.meta.url));
export const lireVisites = () => JSON.parse(readFileSync(path.join(ICI, 'visites.json'), 'utf8'));

// Renvoie la liste des problèmes (vide si les visites se tiennent).
export function verifierVisites(visites, oeuvres, salles = []) {
  const p = [];
  const ids = new Set(oeuvres.map((o) => o.id));
  const idsSalles = new Set(salles.map((s) => s.id));
  const vus = new Set();
  for (const v of visites ?? []) {
    const ou = `visite « ${v?.id ?? '?'} »`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v?.id ?? '')) p.push(`${ou} : id invalide`);
    if (vus.has(v?.id)) p.push(`${ou} : id en double`);
    vus.add(v?.id);
    if (!v?.titre || !v.chapeau) p.push(`${ou} : titre ou chapeau manquant`);
    const etapes = Array.isArray(v?.etapes) ? v.etapes : [];
    const [min, max] = ETAPES;
    if (etapes.length < min || etapes.length > max) p.push(`${ou} : ${etapes.length} étapes (attendu ${min} à ${max})`);
    const passees = new Set();
    for (const e of etapes) {
      // Une étape est une œuvre, ou une salle entière (la baie, la salle des 20 ans).
      const cible = e?.oeuvre ?? e?.salle;
      if (e?.salle !== undefined && e?.oeuvre !== undefined) p.push(`${ou} : une étape est une œuvre ou une salle, pas les deux`);
      else if (e?.salle !== undefined ? !idsSalles.has(e.salle) : !ids.has(e?.oeuvre)) p.push(`${ou} : étape « ${cible} » inconnue`);
      if (passees.has(cible)) p.push(`${ou} : « ${cible} » vue deux fois`);
      passees.add(cible);
      if (!e?.transition || e.transition.length > TRANSITION_MAX) p.push(`${ou} : transition absente ou trop longue avant « ${cible} »`);
    }
  }
  return p;
}
