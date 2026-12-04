// Ce qui relie la 3D au reste du musée : les fiches servies par /api/musee, les liens /musee/#oeuvre-<id>
// envoyés par la machine et le guide, et les jetons de la machine à souvenirs.

// champs d'une fiche repris par une œuvre exposée (la forme, la place et le visuel restent ceux de la 3D)
const CHAMPS = ['titre', 'annee', 'type', 'resume', 'qui', 'lieu', 'inventaire'];

// le musée servi par /api/musee : { salles, oeuvres, editions, visites } (listes vides si le serveur ne répond pas)
export async function chargerMusee(envoyer = globalThis.fetch) {
  const vide = { salles: [], oeuvres: [], editions: [], visites: [] };
  if (typeof envoyer !== 'function') return vide;
  try {
    const r = await envoyer('/api/musee');
    if (!r?.ok) return vide;
    const j = await r.json();
    const liste = (x) => (Array.isArray(x) ? x : []);
    return { salles: liste(j?.salles), oeuvres: liste(j?.oeuvres), editions: liste(j?.editions), visites: liste(j?.visites) };
  } catch {
    return vide;
  }
}

export async function chargerFiches(envoyer = globalThis.fetch) {
  return (await chargerMusee(envoyer)).oeuvres;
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

// les places du hall prennent les phares des fiches, dans l'ordre (bascule des id) : une place qui change d'œuvre
// oublie l'ancienne fiche avant de recevoir la nouvelle ; rend le nombre de places changées
export function attribuerPhares(oeuvres, phares) {
  let n = 0;
  oeuvres.forEach((o, i) => {
    const id = phares[i];
    if (!id || id === o.id) return;
    for (const k of CHAMPS) delete o[k];
    o.id = id;
    n++;
  });
  return n;
}

// « #oeuvre-film-trou-noir-2036 » → l'œuvre exposée, ou null si elle n'est pas dans la 3D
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

// module du guide (assistant du site), servi à la racine
export const URL_ASSISTANT = '/assistant.js';

// ouvre le guide-conservateur dans une boîte de dialogue ; l'assistant n'est monté qu'une fois
export async function ouvrirGuide(dialogue, importer = () => import(/* @vite-ignore */ URL_ASSISTANT)) {
  if (!dialogue) return false;
  const place = dialogue.querySelector('[data-guide]');
  if (place && !place.dataset.monte) {
    try {
      const m = await importer();
      m.monterAssistant(place);
      place.dataset.monte = '1';
    } catch {
      place.textContent = 'Le guide se repose. Reviens dans un instant.';
    }
  }
  if (typeof dialogue.showModal === 'function' && !dialogue.open) dialogue.showModal();
  return true;
}

// action d'une borne : un lien du site, ou le guide
export function agirBorne(borne, { fenetre = globalThis.window, doc = globalThis.document, importer } = {}) {
  const a = borne?.action;
  if (!a) return false;
  doc.exitPointerLock?.();
  if (a.type === 'lien') {
    fenetre.location.assign(a.href);
    return true;
  }
  if (a.type === 'guide') {
    void ouvrirGuide(doc.querySelector('#guide-dialogue'), importer);
    return true;
  }
  return false;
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
