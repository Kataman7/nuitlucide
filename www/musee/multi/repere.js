// « Regarde ici » : un anneau lumineux à l'endroit que vise la lampe de celui qui fait le signe,
// pendant 3 s. Un seul objet, réutilisé ; le point visé est trouvé par un lancer de rayon,
// une fois par signe (jamais à chaque image).
export const DUREE_REPERE = 3000;
export const PORTEE_REPERE = 15;
const DISTANCE_PAR_DEFAUT = 6; // rien touché : l'anneau flotte à 6 m dans la direction visée

/** Point visé depuis origine dans la direction dir : premier objet touché, sinon à 6 m. */
export function pointVise(THREE, raycaster, origine, dir, cibles, portee = PORTEE_REPERE) {
  raycaster.set(origine, dir);
  raycaster.far = portee;
  const touche = raycaster.intersectObjects(cibles, true)[0];
  return touche ? touche.point.clone() : origine.clone().addScaledVector(dir, DISTANCE_PAR_DEFAUT);
}

export function creerRepere(THREE, { couleur = 0xd3f06a, calme = false } = {}) {
  const anneau = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.3, 32),
    new THREE.MeshBasicMaterial({ color: couleur, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  anneau.name = 'regarde-ici';
  anneau.visible = false;
  anneau.renderOrder = 10;
  let debut = -Infinity;
  return {
    objet: anneau,
    montrer(point, t) {
      anneau.position.copy(point);
      debut = t;
      anneau.visible = true;
    },
    /** À chaque image : face à la caméra, pulsation douce, puis disparition après 3 s. */
    maj(t, camera) {
      const age = t - debut;
      anneau.visible = age >= 0 && age < DUREE_REPERE;
      if (!anneau.visible) return false;
      anneau.quaternion.copy(camera.quaternion);
      const pulse = calme ? 1 : 1 + 0.25 * Math.sin((age / 1000) * Math.PI * 3);
      anneau.scale.setScalar(pulse * (1 + anneau.position.distanceTo(camera.position) * 0.08));
      anneau.material.opacity = 1 - age / DUREE_REPERE;
      return true;
    },
    liberer() {
      anneau.geometry.dispose();
      anneau.material.dispose();
      anneau.removeFromParent();
    },
  };
}
