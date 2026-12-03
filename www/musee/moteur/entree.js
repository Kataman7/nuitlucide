// Entrée du musée : rien de lourd avant le clic. Le clic verrouille la souris (dans le geste même) puis charge la 3D.

export function sansWebGL(doc = globalThis.document) {
  const c = doc.createElement('canvas');
  return !(c.getContext?.('webgl2'));
}

export function monterEntree({ doc = globalThis.document, fenetre = globalThis.window, charger = () => import('./jeu.js') } = {}) {
  const bouton = doc.querySelector('#entrer');
  const canvas = doc.querySelector('#scene');
  const message = doc.querySelector('#message');
  if (!bouton || !canvas) return null;
  const tactile = Boolean(fenetre.matchMedia?.('(pointer: coarse)').matches) && !fenetre.matchMedia?.('(pointer: fine)').matches;
  doc.body.classList.toggle('tactile', tactile);
  let lance = null;
  const entrer = () => {
    if (lance) return lance;
    if (sansWebGL(doc)) {
      if (message) message.textContent = 'Ton navigateur ne peut pas afficher la 3D. La visite sans 3D raconte les mêmes souvenirs.';
      return Promise.resolve(null);
    }
    doc.body.classList.add('en-visite');
    if (!tactile) {
      try {
        canvas.requestPointerLock?.()?.catch?.(() => {});
      } catch {
        /* verrou refusé : un clic sur la scène le redemandera */
      }
    }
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
