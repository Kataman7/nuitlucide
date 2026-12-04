// Les autres visiteurs en 3D : trois InstancedMesh pour tous (silhouette de luciole, lampe tenue,
// faisceau), soit trois appels de dessin quel que soit le nombre de visiteurs.
import { HAUTEUR_LAMPE } from './calcul.js';

export const MAX_AUTRES = 11;
const CONE = (19 * Math.PI) / 180; // bord du cône de la lampe du moteur
const LONGUEUR_FAISCEAU = 4;
export const HAUTEUR_YEUX = 1.62; // y reçu = hauteur des yeux ; la silhouette part du sol

// Profil d'une luciole debout (rayon, hauteur en mètres), tourné autour de l'axe vertical :
// pieds, taille, épaules, cou, tête. Une seule géométrie, sans fichier à charger.
export const PROFIL = [
  [0, 0], [0.13, 0.02], [0.16, 0.25], [0.15, 0.6], [0.19, 0.95], [0.24, 1.22], [0.22, 1.33],
  [0.08, 1.4], [0.09, 1.43], [0.12, 1.5], [0.13, 1.57], [0.11, 1.65], [0.06, 1.7], [0, 1.72],
];

export function geometrieLuciole(THREE, segments = 18) {
  return new THREE.LatheGeometry(PROFIL.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

// Lueur en additif, selon l'angle de vue (Fresnel) :
//  - « bord » : le cœur reste sombre, les bords s'allument (la silhouette) ;
//  - « coeur » : le centre brille et s'efface vers les bords (le halo d'une lampe).
export function materiauLueur(THREE, couleur, force = 0.9, mode = 'bord') {
  return new THREE.ShaderMaterial({
    uniforms: { uCouleur: { value: new THREE.Color(couleur) }, uForce: { value: force }, uCoeur: { value: mode === 'coeur' ? 1 : 0 } },
    vertexShader: `
      varying vec3 vNormale;
      varying vec3 vVue;
      varying vec3 vEclat;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vEclat = instanceColor;
        #else
          vEclat = vec3(1.0);
        #endif
        vec4 position4 = vec4(position, 1.0);
        vec3 normale4 = normal;
        #ifdef USE_INSTANCING
          position4 = instanceMatrix * position4;
          normale4 = mat3(instanceMatrix) * normale4;
        #endif
        vec4 mv = modelViewMatrix * position4;
        vNormale = normalize(normalMatrix * normale4);
        vVue = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCouleur;
      uniform float uForce;
      uniform float uCoeur;
      varying vec3 vNormale;
      varying vec3 vVue;
      varying vec3 vEclat;
      void main() {
        float face = abs(dot(normalize(vNormale), normalize(vVue)));
        float bord = pow(1.0 - face, 2.4);
        float lueur = mix(0.06 + 0.94 * bord, pow(face, 3.0), uCoeur);
        gl_FragColor = vec4(uCouleur * lueur * uForce * vEclat, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// corps: false : seulement la lampe et son faisceau (le Veilleur de l'atelier fournit le corps)
export function creerSilhouettes(THREE, { max = MAX_AUTRES, luciole = 0xd3f06a, lampe = 0xffd49a, corps: avecCorps = true } = {}) {
  const additif = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const corps = avecCorps ? new THREE.InstancedMesh(geometrieLuciole(THREE), materiauLueur(THREE, luciole), max) : null;
  // intensité par visiteur (couleur d'instance) : posée dès le départ, le shader ne change plus ensuite
  const eclat = new THREE.Color(1, 1, 1);
  if (corps) for (let k = 0; k < max; k++) corps.setColorAt(k, eclat);
  // la lampe tenue : un halo doux, plus grand que l'ampoule, qu'on repère de loin dans le noir
  const lampes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 12, 10), materiauLueur(THREE, lampe, 1.4, 'coeur'), max);
  // cône ouvert, sommet à l'origine, ouverture vers -Z (l'avant d'une caméra three)
  const cone = new THREE.ConeGeometry(Math.tan(CONE) * LONGUEUR_FAISCEAU, LONGUEUR_FAISCEAU, 20, 1, true);
  cone.rotateX(Math.PI / 2);
  cone.translate(0, 0, -LONGUEUR_FAISCEAU / 2);
  const faisceaux = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color: lampe, opacity: 0.035, side: THREE.DoubleSide, ...additif }), max);
  const groupe = new THREE.Group();
  const maillages = corps ? [corps, lampes, faisceaux] : [lampes, faisceaux];
  for (const m of maillages) {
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
    // le Veilleur repose la lampe et le faisceau au foyer de sa lanterne, après maj
    lampes,
    faisceaux,
    /** autres : [{ v: [x, y, z, lacet, tangage, lampe] }] déjà lissés. */
    maj(autres, compte = autres.length) {
      const n = Math.min(compte, max);
      for (let k = 0; k < n; k++) {
        const v = autres[k].v;
        const x = v[0];
        const y = v[1];
        const z = v[2];
        const lacet = v[3];
        const tangage = v[4];
        const allumee = v[5];
        const e = autres[k].eclat ?? 1;
        lacetSeul.setFromAxisAngle(axeY, lacet);
        if (corps) {
          corps.setColorAt(k, eclat.setRGB(e, e, e));
          matrice.compose(p.set(x, y - HAUTEUR_YEUX, z), lacetSeul, un);
          corps.setMatrixAt(k, matrice);
        }
        // la lampe : main droite, un peu sous le regard
        p.set(0.18, HAUTEUR_LAMPE, -0.1).applyQuaternion(lacetSeul);
        p.x += x;
        p.y += y;
        p.z += z;
        euler.set(tangage, lacet, 0);
        rotation.setFromEuler(euler);
        matrice.compose(p, rotation, un);
        lampes.setMatrixAt(k, matrice);
        matrice.compose(p, rotation, allumee ? un : zero);
        faisceaux.setMatrixAt(k, matrice);
      }
      for (const m of maillages) {
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
      }
      if (corps) corps.instanceColor.needsUpdate = true;
      return n;
    },
    liberer() {
      for (const m of maillages) {
        m.geometry.dispose();
        m.material.dispose();
      }
      groupe.removeFromParent();
    },
  };
}
