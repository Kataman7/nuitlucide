// Scène 3D en amélioration progressive.
// - Three.js est servi par /vendor/three/ depuis node_modules (voir src/app.js et
//   l'importmap de index.html) : rien de copié dans le dépôt, rien chargé chez un tiers.
// - Le conteneur garde son image de repli (<img class="repli">). Elle reste seule visible
//   sans JavaScript, sans WebGL, avec prefers-reduced-motion ou en mode économie de données.
// - Three.js n'est téléchargé que lorsque la scène approche de l'écran. L'animation
//   s'arrête dès qu'elle en sort : pas de calcul inutile (défi GreenSkill).
//
// Usage :
//   <div class="scene3d" id="scene"><img class="repli" src="/assets/scene.webp" alt="…"></div>
//   import { monterScene } from '/scene3d.js';
//   monterScene(document.querySelector('#scene'), ({ THREE, scene, camera }) => {
//     const objet = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xe8b04a }));
//     scene.add(objet, new THREE.HemisphereLight(0xffffff, 0x223355, 2));
//     camera.position.z = 3;
//     return (temps) => { objet.rotation.y = temps / 2000; }; // appelée à chaque image visible
//   });

export function raisonSansScene(fenetre = globalThis.window) {
  const media = (requete) => Boolean(fenetre.matchMedia?.(requete).matches);
  if (media('(prefers-reduced-motion: reduce)')) return 'mouvement-reduit';
  if (fenetre.navigator?.connection?.saveData) return 'economie-donnees';
  const toile = fenetre.document.createElement('canvas');
  const contexte = toile.getContext?.('webgl2') ?? toile.getContext?.('webgl');
  return contexte ? null : 'sans-webgl';
}

export function monterScene(conteneur, construire, { charger = () => import('three'), fenetre = globalThis.window } = {}) {
  const raison = raisonSansScene(fenetre);
  if (raison) {
    conteneur.dataset.scene3d = raison;
    return { arreter() {}, pret: () => Promise.resolve() };
  }

  const etat = { visible: false, arrete: false, rendu: null, boucle: null, demarrage: null, redimension: null };

  const observateur = new fenetre.IntersectionObserver((entrees) => {
    etat.visible = entrees.some((entree) => entree.isIntersecting);
    if (etat.visible && !etat.demarrage) etat.demarrage = demarrer();
    if (etat.rendu) etat.rendu.setAnimationLoop(etat.visible ? etat.boucle : null);
  }, { rootMargin: '200px' });
  observateur.observe(conteneur);

  async function demarrer() {
    conteneur.dataset.scene3d = 'chargement';
    try {
      const THREE = await charger();
      if (etat.arrete) return;
      const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      rendu.setPixelRatio(Math.min(fenetre.devicePixelRatio || 1, 2));
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
      const ajuster = () => {
        const largeur = conteneur.clientWidth || 1;
        const hauteur = conteneur.clientHeight || 1;
        rendu.setSize(largeur, hauteur, false);
        camera.aspect = largeur / hauteur;
        camera.updateProjectionMatrix();
      };
      const animer = construire({ THREE, scene, camera, rendu, conteneur }) ?? (() => {});
      rendu.domElement.setAttribute('aria-hidden', 'true');
      conteneur.append(rendu.domElement);
      ajuster();
      if (fenetre.ResizeObserver) {
        etat.redimension = new fenetre.ResizeObserver(ajuster);
        etat.redimension.observe(conteneur);
      } else {
        fenetre.addEventListener('resize', ajuster);
        etat.redimension = { disconnect: () => fenetre.removeEventListener('resize', ajuster) };
      }
      etat.boucle = (temps) => {
        animer(temps);
        rendu.render(scene, camera);
      };
      etat.rendu = rendu;
      rendu.setAnimationLoop(etat.visible ? etat.boucle : null);
      conteneur.dataset.scene3d = 'active';
    } catch (erreur) {
      conteneur.dataset.scene3d = 'erreur';
      console.warn('Scène 3D indisponible, image de repli conservée :', erreur);
    }
  }

  return {
    arreter() {
      etat.arrete = true;
      observateur.disconnect();
      etat.redimension?.disconnect();
      if (etat.rendu) {
        etat.rendu.setAnimationLoop(null);
        etat.rendu.dispose();
        etat.rendu.domElement.remove();
        etat.rendu = null;
      }
    },
    // Résolue quand la scène est montée (ou abandonnée) : utile aux tests et pour enchaîner.
    pret: () => etat.demarrage ?? Promise.resolve(),
  };
}
