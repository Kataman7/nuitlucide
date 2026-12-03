// Le mobilier de la baie et de la galerie : bancs de musée (un seul appel de dessin par zone),
// la borne « Ton souvenir du futur » (celle du moteur, même dessin que les autres) et le mur des cartels de la nuit.
// Matières du moteur : la lampe les révèle, le reste dort dans l'oubli bleuté.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { creerBorne } from '../moteur/bornes.js';
import { toile } from '../moteur/hall.js';
import { installerTorche } from '../moteur/torche.js';
import { dessinerMur, TOILE_MUR } from './mur.js';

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
  const tex = toile(l, h, (c) => dessinerMur(c, l, h, souvenirs), doc);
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
    afficher(liste) {
      souvenirs = Array.isArray(liste) ? liste : [];
      if (!tex) return false;
      dessinerMur(tex.image.getContext('2d'), l, h, souvenirs);
      tex.needsUpdate = true;
      return true;
    },
  };
}
