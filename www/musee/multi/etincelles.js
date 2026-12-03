// Gerbes d'étincelles : au-dessus d'une luciole qui fait « Bravo ! », et au-dessus d'une œuvre
// réveillée ensemble. Un seul objet Points pour toutes les gerbes ; chaque point garde son départ
// et sa vitesse, le shader calcule la montée et l'extinction : rien à faire à chaque image côté JS.
export const PAR_GERBE = 24;
export const GERBES_MAX = 4;
export const DUREE_GERBE = 1.6; // secondes
const ANGLE_OR = 2.399963229728653; // répartit les étincelles sans hasard

export function creerEtincelles(THREE, { couleur = 0xd3f06a, calme = false } = {}) {
  const n = PAR_GERBE * GERBES_MAX;
  const geometrie = new THREE.BufferGeometry();
  const depart = new Float32Array(n * 4).fill(-1e4); // x, y, z, instant de départ (s)
  const vitesse = new Float32Array(n * 3);
  geometrie.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geometrie.setAttribute('aDepart', new THREE.BufferAttribute(depart, 4));
  geometrie.setAttribute('aVitesse', new THREE.BufferAttribute(vitesse, 3));
  const materiau = new THREE.ShaderMaterial({
    uniforms: { uTemps: { value: 0 }, uCouleur: { value: new THREE.Color(couleur) }, uDuree: { value: DUREE_GERBE } },
    vertexShader: `
      attribute vec4 aDepart;
      attribute vec3 aVitesse;
      uniform float uTemps;
      uniform float uDuree;
      varying float vVie;
      void main() {
        float age = uTemps - aDepart.w;
        vVie = (age >= 0.0 && age < uDuree) ? 1.0 - age / uDuree : 0.0;
        vec3 p = aDepart.xyz + aVitesse * age + vec3(0.0, -0.35 * age * age, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = vVie > 0.0 ? 28.0 * vVie / max(1.0, -mv.z) : 0.0;
      }`,
    fragmentShader: `
      uniform vec3 uCouleur;
      varying float vVie;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5 || vVie <= 0.0) discard;
        gl_FragColor = vec4(uCouleur * (1.0 - d * 2.0) * vVie, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometrie, materiau);
  points.name = 'etincelles';
  points.frustumCulled = false;
  let suivante = 0;
  let derniere = -Infinity;

  return {
    objet: points,
    /** Lance une gerbe au point donné (t en secondes, même horloge que maj). */
    eclater(point, t) {
      const base = (suivante % GERBES_MAX) * PAR_GERBE;
      suivante += 1;
      for (let k = 0; k < PAR_GERBE; k++) {
        const a = k * ANGLE_OR;
        const r = calme ? 0 : 0.25 + (k % 4) * 0.08;
        depart.set([point.x, point.y, point.z, t], (base + k) * 4);
        vitesse.set([Math.cos(a) * r, calme ? 0.15 : 0.7 + (k % 5) * 0.12, Math.sin(a) * r], (base + k) * 3);
      }
      geometrie.attributes.aDepart.needsUpdate = true;
      geometrie.attributes.aVitesse.needsUpdate = true;
      derniere = t;
      points.visible = true;
    },
    /** À chaque image ; rend vrai tant qu'une gerbe brille. */
    maj(t) {
      materiau.uniforms.uTemps.value = t;
      points.visible = t - derniere < DUREE_GERBE;
      return points.visible;
    },
    liberer() {
      geometrie.dispose();
      materiau.dispose();
      points.removeFromParent();
    },
  };
}
