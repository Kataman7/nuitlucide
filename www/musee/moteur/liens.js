// Ce qui relie la 3D au reste du musée : les fiches servies par /api/musee, les liens /musee/#oeuvre-<id>
// envoyés par la machine et le guide, et les jetons de la machine à souvenirs.

// champs d'une fiche repris par une œuvre exposée (la forme, la place et le visuel restent ceux de la 3D)
const CHAMPS = ['titre', 'annee', 'type', 'resume', 'qui', 'lieu', 'inventaire'];

export async function chargerFiches(envoyer = globalThis.fetch) {
  if (typeof envoyer !== 'function') return [];
  try {
    const r = await envoyer('/api/musee');
    if (!r?.ok) return [];
    const j = await r.json();
    return Array.isArray(j?.oeuvres) ? j.oeuvres : [];
  } catch {
    return [];
  }
}

// met à jour les œuvres exposées avec leurs fiches (même id) ; rend le nombre d'œuvres mises à jour
export function fusionnerFiches(oeuvres, fiches) {
  const parId = new Map(fiches.map((f) => [f.id, f]));
  let n = 0;
  for (const o of oeuvres) {
    const f = parId.get(o.id);
    if (!f) continue;
    for (const k of CHAMPS) if (f[k] !== undefined && f[k] !== null) o[k] = f[k];
    n++;
  }
  return n;
}

// « #oeuvre-trou-noir-2019 » → l'œuvre exposée, ou null si elle n'est pas dans la 3D
export function oeuvreDeAncre(ancre, oeuvres) {
  let texte = String(ancre ?? '');
  try {
    texte = decodeURIComponent(texte);
  } catch {
    /* ancre mal encodée : lue telle quelle */
  }
  const m = /^#oeuvre-(.+)$/.exec(texte);
  return m ? (oeuvres.find((o) => o.id === m[1]) ?? null) : null;
}

// le visiteur face à l'œuvre (les œuvres regardent vers +z), à bonne distance pour lire et éclairer
export function placeDevant(oeuvre, recul = 2.4) {
  return { x: oeuvre.x, z: oeuvre.z + recul, yaw: 0, pitch: -0.12 };
}

// module des jetons, servi à la racine du site (adresse en variable : chargée par le navigateur, pas par un outil de build)
export const URL_JETONS = '/jetons.js';

// chaque premier réveil rapporte un jeton pour la machine à souvenirs
export function brancherJetons(doc = globalThis.document, importer = () => import(/* @vite-ignore */ URL_JETONS)) {
  return Promise.resolve()
    .then(importer)
    .then((m) => m.ecouterReveils(doc))
    .catch(() => null);
}
