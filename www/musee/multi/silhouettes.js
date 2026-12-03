// Les autres visiteurs en 3D : trois InstancedMesh pour tous (corps de luciole, lampe tenue,
// faisceau), soit trois appels de dessin quel que soit le nombre de visiteurs.
import { HAUTEUR_LAMPE } from './calcul.js';

export const MAX_AUTRES = 11;
const CONE = (19 * Math.PI) / 180; // bord du cône de la lampe du moteur
const LONGUEUR_FAISCEAU = 4;
const CENTRE_CORPS = 0.78; // sous les yeux (y reçu = hauteur des yeux)

export function creerSilhouettes(THREE, { max = MAX_AUTRES, luciole = 0xd3f06a, lampe = 0xffd49a } = {}) {
  const additif = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const corps = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.2, 0.95, 4, 10),
    new THREE.MeshBasicMaterial({ color: luciole, opacity: 0.5, ...additif }),
    max,
  );
  const lampes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: lampe }), max);
  // cône ouvert, sommet à l'origine, ouverture vers -Z (l'avant d'une caméra three)
  const cone = new THREE.ConeGeometry(Math.tan(CONE) * LONGUEUR_FAISCEAU, LONGUEUR_FAISCEAU, 20, 1, true);
  cone.rotateX(Math.PI / 2);
  cone.translate(0, 0, -LONGUEUR_FAISCEAU / 2);
  const faisceaux = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color: lampe, opacity: 0.035, side: THREE.DoubleSide, ...additif }), max);
  const groupe = new THREE.Group();
  for (const m of [corps, lampes, faisceaux]) {
    m.count = 0;
    m.frustumCulled = false; // les instances sont dispersées dans tout le musée
    groupe.add(m);
  }
  groupe.name = 'visiteurs';

  const matrice = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const p = new THREE.Vector3();
  const un = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Vector3(0, 0, 0);
  const lacetSeul = new THREE.Quaternion();
  const axeY = new THREE.Vector3(0, 1, 0);

  return {
    groupe,
    /** autres : [{ v: [x, y, z, lacet, tangage, lampe] }] déjà lissés. */
    maj(autres) {
      const n = Math.min(autres.length, max);
      for (let k = 0; k < n; k++) {
        const [x, y, z, lacet, tangage, allumee] = autres[k].v;
        lacetSeul.setFromAxisAngle(axeY, lacet);
        matrice.compose(p.set(x, y - CENTRE_CORPS, z), lacetSeul, un);
        corps.setMatrixAt(k, matrice);
        // la lampe : main droite, un peu sous le regard
        p.set(0.18, HAUTEUR_LAMPE, -0.1).applyQuaternion(lacetSeul).add({ x, y, z });
        euler.set(tangage, lacet, 0);
        rotation.setFromEuler(euler);
        matrice.compose(p, rotation, un);
        lampes.setMatrixAt(k, matrice);
        matrice.compose(p, rotation, allumee ? un : zero);
        faisceaux.setMatrixAt(k, matrice);
      }
      for (const m of [corps, lampes, faisceaux]) {
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
      }
      return n;
    },
    liberer() {
      for (const m of [corps, lampes, faisceaux]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      groupe.removeFromParent();
    },
  };
}
