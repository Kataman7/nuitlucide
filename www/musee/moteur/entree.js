// Entrée du musée : rien de lourd avant le clic. Le clic verrouille la souris (dans le geste même) puis charge la 3D.

// Verrou de la souris : un refus, immédiat ou différé, n'empêche jamais d'entrer ;
// un clic sur la scène le redemandera.
function demanderVerrou(canvas) {
  let demande;
  try {
    demande = canvas.requestPointerLock?.();
  } catch {
    return;
  }
  demande?.catch?.(() => {});
}

export function sansWebGL(doc = globalThis.document) {
  const c = doc.createElement('canvas');
  return !(c.getContext?.('webgl2'));
}

// panneau de la manette (QR et liaison), servi à la racine du site
export const URL_MANETTE = '/manette.js';

// modules du jeu, demandés tous en même temps au clic (sinon ils arrivent en cascade, import après import)
export const MODULES = [
  '/vendor/three/three.module.js',
  '/vendor/three/addons/controls/PointerLockControls.js',
  '/vendor/three/addons/utils/BufferGeometryUtils.js',
  ...['jeu', 'moteur', 'chargement', 'regulateur', 'controles', 'collisions', 'torche', 'reveil', 'cartel', 'hall', 'plan', 'salles3d', 'liens', 'bornes', 'editions3d', 'lucioles3d'].map(
    (m) => `/musee/moteur/${m}.js`,
  ),
];

export function precharger(doc = globalThis.document, modules = MODULES) {
  const tete = doc?.head;
  if (!tete) return 0;
  let n = 0;
  for (const href of modules) {
    if (tete.querySelector(`link[rel="modulepreload"][href="${href}"]`)) continue;
    const l = doc.createElement('link');
    l.rel = 'modulepreload';
    l.href = href;
    tete.append(l);
    n++;
  }
  return n;
}

export function monterEntree({
  doc = globalThis.document,
  fenetre = globalThis.window,
  charger = () => import('./jeu.js'),
  chargerManette = () => import(/* @vite-ignore */ URL_MANETTE),
} = {}) {
  const bouton = doc.querySelector('#entrer');
  const canvas = doc.querySelector('#scene');
  const message = doc.querySelector('#message');
  if (!bouton || !canvas) return null;
  const tactile = Boolean(fenetre.matchMedia?.('(pointer: coarse)').matches) && !fenetre.matchMedia?.('(pointer: fine)').matches;
  doc.body.classList.toggle('tactile', tactile);
  // sur ordinateur : le téléphone peut devenir la manette avant d'entrer (QR), le jeu écoute ses événements
  const panneau = doc.querySelector('#manette');
  if (panneau && !tactile) {
    void Promise.resolve()
      .then(chargerManette)
      .then((m) => m.monterPanneau(panneau))
      .catch(() => {
        panneau.hidden = true;
      });
  } else if (panneau) {
    panneau.hidden = true;
  }
  let lance = null;
  const entrer = () => {
    if (lance) return lance;
    if (sansWebGL(doc)) {
      if (message) message.textContent = 'Ton navigateur ne peut pas afficher la 3D. La visite sans 3D raconte les mêmes souvenirs.';
      return Promise.resolve(null);
    }
    doc.body.classList.add('en-visite');
    if (!tactile) {
      demanderVerrou(canvas);
    }
    precharger(doc);
    lance = charger()
      .then(({ lancerJeu }) => {
        fenetre.__musee = lancerJeu({ canvas, doc, fenetre });
        return fenetre.__musee;
      })
      .catch((e) => {
        doc.body.classList.remove('en-visite');
        if (message) message.textContent = 'Le musée n’a pas pu s’ouvrir. La visite sans 3D reste disponible.';
        lance = null;
        throw e;
      });
    return lance;
  };
  bouton.addEventListener('click', () => {
    entrer().catch(() => {});
  });
  return { entrer };
}

if (globalThis.document?.querySelector?.('#entrer') && !globalThis.__sansDemarrage) monterEntree();
