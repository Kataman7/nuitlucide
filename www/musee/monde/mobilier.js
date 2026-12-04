// Le mobilier de la baie et de la galerie : bancs de musée (un seul appel de dessin par zone),
// la borne « Ton souvenir du futur » (celle du moteur, même dessin que les autres) et le mur des cartels de la nuit.
// Matières du moteur : la lampe les révèle, le reste dort dans l'oubli bleuté.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { creerBorne } from '../moteur/bornes.js';
import { toile } from '../moteur/hall.js';
import { installerTorche } from '../moteur/torche.js';
import { capVers, repere } from './baie.js';
import { dessinerMur, TOILE_MUR } from './mur.js';
import { ELEVATION_TERRE, RAYON_TERRE } from './orbite.js';

// hauteur du Soleil (degrés) quand il passe le limbe : sa lumière est alors la plus orangée
const LEVER = ((ELEVATION_TERRE + RAYON_TERRE) * 180) / Math.PI;

// chêne sombre pour l'assise, laiton patiné pour le piètement (couleurs de sommet : une seule matière)
const CHENE = new THREE.Color(0x5a3c24);
const LAITON = new THREE.Color(0x8c7040);

const colorer = (g, couleur) => {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([couleur.r, couleur.g, couleur.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};

// un banc de musée sans dossier : 2 m de long, assise à 0,45 m, l'avant regarde +z, pivot au centre du dessous
export function geometrieBanc() {
  const assise = colorer(new THREE.BoxGeometry(2, 0.07, 0.5).translate(0, 0.415, 0), CHENE);
  const traverse = colorer(new THREE.BoxGeometry(1.7, 0.05, 0.05).translate(0, 0.18, 0), LAITON);
  const pieds = [-0.85, 0.85].map((x) => colorer(new THREE.BoxGeometry(0.06, 0.38, 0.42).translate(x, 0.19, 0), LAITON));
  return mergeGeometries([assise, traverse, ...pieds]);
}

// les bancs d'une zone : une instance par banc
export function creerBancs(bancs, torche, geometrie = geometrieBanc()) {
  const m = installerTorche(new THREE.MeshLambertMaterial({ vertexColors: true }), torche, { brillance: [22, 0.12] });
  const maillage = new THREE.InstancedMesh(geometrie, m, Math.max(1, bancs.length));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const axeY = new THREE.Vector3(0, 1, 0);
  const un = new THREE.Vector3(1, 1, 1);
  bancs.forEach((b, i) => {
    q.setFromAxisAngle(axeY, b.orientation);
    maillage.setMatrixAt(i, m4.compose(new THREE.Vector3(b.x, 0, b.z), q, un));
  });
  maillage.count = bancs.length;
  maillage.instanceMatrix.needsUpdate = true;
  maillage.computeBoundingSphere();
  maillage.name = 'monde:bancs';
  return maillage;
}

// la borne de l'exposition éphémère, posée et tournée
export function creerBorneSouvenir(place, torche, { doc = globalThis.document } = {}) {
  const borne = creerBorne({ titre: 'Ton souvenir du futur' }, torche, { doc });
  borne.groupe.position.set(place.x, 0, place.z);
  borne.groupe.rotation.y = place.orientation;
  borne.groupe.name = 'monde:borne';
  return borne;
}

// le mur des souvenirs de la nuit : une plaque, une toile redessinée à chaque nouveau souvenir
export function creerMurSouvenirs(place, torche, { doc = globalThis.document } = {}) {
  const [l, h] = TOILE_MUR;
  let souvenirs = [];
  let depots = null;
  const tex = toile(l, h, (c) => dessinerMur(c, l, h, souvenirs, depots), doc);
  const matiere = installerTorche(
    new THREE.MeshLambertMaterial(
      tex ? { color: 0xffffff, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.32 } : { color: 0x121826, emissive: 0xffd49a, emissiveIntensity: 0.04 },
    ),
    torche,
    { brillance: [30, 0.1] },
  );
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(place.largeur, place.largeur / (l / h)), matiere);
  plaque.position.set(place.x, place.y, place.z);
  plaque.rotation.y = place.orientation;
  plaque.name = 'monde:mur';
  return {
    objet: plaque,
    get souvenirs() {
      return souvenirs;
    },
    // redessine la toile (hors de la boucle de rendu : à l'arrivée de nouveaux souvenirs seulement)
    get depots() {
      return depots;
    },
    // liste des souvenirs, et le nombre de dépôts des visiteurs s'il est connu (sinon on garde le dernier)
    afficher(liste, { depots: n = depots } = {}) {
      souvenirs = Array.isArray(liste) ? liste : [];
      depots = n;
      if (!tex) return false;
      dessinerMur(tex.image.getContext('2d'), l, h, souvenirs, depots);
      tex.needsUpdate = true;
      return true;
    },
  };
}

// la flaque de soleil sur le sol de la baie : au lever, la lumière entre par la vitre, rasante et orangée,
// rayée par l'ombre des meneaux s'il y en a ; elle raccourcit à mesure que le Soleil monte (un appel, additif)
// cotes de la vitre lues sur la salle du moteur (allège, hauteur, piliers), sinon celles de plan.js
export function creerFlaqueDeSoleil(b, { allege = b.allege ?? 0.9, haut = b.hauteur ?? 8, pilier = b.pilier ?? 1.5, meneaux = 0 } = {}) {
  const R = repere(b);
  const m = new THREE.ShaderMaterial({
    uniforms: { uForce: { value: 0 }, uChaud: { value: 0 }, uMeneaux: { value: meneaux } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float uForce, uChaud, uMeneaux; varying vec2 vUv;
      void main() {
        float bords = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x) * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float f = fract(vUv.x * uMeneaux);
        float ombre = uMeneaux < 0.5 ? 1.0 : smoothstep(0.012, 0.03, min(f, 1.0 - f));
        vec3 c = mix(vec3(1.0, 0.5, 0.22), vec3(1.0, 0.84, 0.62), uChaud);
        gl_FragColor = vec4(c * uForce * bords * ombre * 0.12, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const objet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m);
  objet.name = 'monde:flaque-soleil';
  objet.rotation.y = capVers(R.avant[0], R.avant[1]);
  // visible à la création (son programme est compilé avec le reste), sous le sol jusqu'à la première maj
  objet.position.y = -1;
  const largeur = Math.max(1, R.largeur - 2 * pilier);
  return {
    objet,
    // orbite : etat de creerOrbite (Soleil dans le repère de la vitre)
    maj(orbite) {
      const e = Math.asin(Math.max(-1, Math.min(1, orbite.soleil[1])));
      const d0 = e > 0.02 ? allege / Math.tan(e) : Infinity;
      const d1 = e > 0.02 ? Math.min(haut / Math.tan(e), R.profondeur - 0.3) : 0;
      objet.visible = orbite.parLaBaie > 0.001 && d1 - d0 > 0.2;
      if (!objet.visible) return false;
      const d = (d0 + d1) / 2;
      objet.position.set(R.origine[0] - R.avant[0] * d, 0.012, R.origine[1] - R.avant[1] * d);
      objet.scale.set(largeur, 1, d1 - d0);
      const deg = (e * 180) / Math.PI;
      m.uniforms.uChaud.value = Math.min(1, Math.max(0, (deg - LEVER) / 15));
      m.uniforms.uForce.value = orbite.parLaBaie;
      return true;
    },
  };
}
