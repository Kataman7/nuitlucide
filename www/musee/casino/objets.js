// Les objets de l'atelier 3D pour le casino (manifeste, clé « casino ») : croupier automate, machine à
// sous Art déco, tables de blackjack et de poker, tabouret. Tous partagent la même image d'atlas : le
// décor immobile (tables, tabourets, corps des machines, automates du poker) tient en un seul maillage.
// Tant qu'ils ne sont pas là (ou s'ils ne se chargent pas), la salle garde ses formes de repli.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MANIFESTE_OBJETS = 'https://medias.nuitlucide.fr/3d/manifeste.beff5cede3.json';
export const PIECES = ['croupier', 'machine', 'table_blackjack', 'table_poker', 'tabouret'];

// Une matière sans lumière, mais ombrée d'après la normale (dessus et face éclairés) : la même lumière
// cuite que les formes de repli, sans coûter une seule lampe à la scène.
export function materiauCuit(map, { cle = 'casino-cuit' } = {}) {
  const m = new THREE.MeshBasicMaterial({ map });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNormaleCuite;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vNormaleCuite = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      #else
        vNormaleCuite = normalize(mat3(modelMatrix) * normal);
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNormaleCuite;').replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec3 n = normalize(vNormaleCuite);
      diffuseColor.rgb *= 0.5 + 0.32 * max(n.y, 0.0) + 0.22 * max(dot(n, normalize(vec3(0.35, 0.45, 0.82))), 0.0) - 0.1 * max(-n.y, 0.0);`,
    );
  };
  m.customProgramCacheKey = () => cle;
  return m;
}

// La géométrie d'un nœud (et de ses enfants), dans le repère du nœud `repere` (la racine du GLB par défaut),
// sans les sous-arbres nommés dans `exclure` (le levier, qui bouge à part).
export function geometrieDe(scene, nom = null, repere = scene, exclure = []) {
  const noeud = nom ? scene.getObjectByName(nom) : scene;
  if (!noeud) return null;
  scene.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(repere.matrixWorld).invert();
  const morceaux = [];
  const exclu = (o) => {
    for (let x = o; x && x !== noeud.parent; x = x.parent) if (exclure.includes(x.name)) return true;
    return false;
  };
  noeud.traverse((o) => {
    if (!o.isMesh || o.material?.name === 'feutre' || o.material?.name === 'yeux' || exclu(o)) return;
    // en flottants d'abord : les GLB quantifiés ont des positions entières, qu'une matrice tronquerait
    const g = normaliser(o.geometry.index ? o.geometry.toNonIndexed() : o.geometry);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
    morceaux.push(g);
  });
  return morceaux.length ? mergeGeometries(morceaux, false) : null;
}

// Les GLB quantifiés ont des attributs entiers : on les remet en flottants (normales comprises) pour fusionner.
function normaliser(g) {
  const sortie = new THREE.BufferGeometry();
  for (const nom of ['position', 'normal', 'uv']) {
    const a = g.attributes[nom];
    if (!a) continue;
    const t = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i += 1) for (let k = 0; k < a.itemSize; k += 1) t[i * a.itemSize + k] = a.getComponent(i, k);
    sortie.setAttribute(nom, new THREE.BufferAttribute(t, a.itemSize));
  }
  if (!sortie.attributes.uv) sortie.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (sortie.attributes.normal) {
    // normales quantifiées : la normalisation est perdue par la copie, on la refait
    const n = sortie.attributes.normal;
    for (let i = 0; i < n.count; i += 1) {
      const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) || 1;
      n.setXYZ(i, n.getX(i) / l, n.getY(i) / l, n.getZ(i) / l);
    }
  } else sortie.computeVertexNormals();
  return sortie;
}

// Le feutre d'une table (sans UV dans le GLB) : UV recalculées d'après sa boîte, dans la moitié de l'atlas
// du tapis qui lui revient (blackjack en haut, poker en bas). La corde de la demi-lune est côté −z.
export function feutreDe(scene, table) {
  scene.updateMatrixWorld(true);
  const morceaux = [];
  scene.traverse((o) => {
    if (!o.isMesh || o.material?.name !== 'feutre') return;
    const g = normaliser(o.geometry.index ? o.geometry.toNonIndexed() : o.geometry);
    g.applyMatrix4(o.matrixWorld);
    morceaux.push(g);
  });
  if (!morceaux.length) return null;
  const g = morceaux.length > 1 ? mergeGeometries(morceaux, false) : morceaux[0];
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const u = (pos.getX(i) - min.x) / (max.x - min.x || 1);
    const t = (pos.getZ(i) - min.z) / (max.z - min.z || 1);
    uv.setXY(i, u, table === 'poker' ? 0.5 * (1 - t) : 0.5 + 0.5 * (1 - t));
  }
  return g;
}

// Boîte d'un feutre : sert à caler le GLB sur la disposition des cartes (corde du blackjack, centre du poker).
export function boiteFeutre(scene) {
  const b = new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (o.isMesh && o.material?.name === 'feutre') b.expandByObject(o);
  });
  return b.isEmpty() ? null : b;
}

// L'atlas commun à toutes les pièces.
export function atlasDe(scenes) {
  for (const s of scenes) {
    let map = null;
    s?.traverse((o) => {
      if (!map && o.isMesh && o.material?.map) map = o.material.map;
    });
    if (map) return map;
  }
  return null;
}

// Charge les pièces du manifeste (en parallèle) ; une pièce qui manque vaut null.
export async function chargerObjets(entrees, charger) {
  const scenes = await Promise.all(
    PIECES.map((p) =>
      entrees?.[p]?.glb
        ? Promise.resolve(charger(entrees[p].glb))
            .then((g) => g?.scene ?? g ?? null)
            .catch(() => null)
        : null,
    ),
  );
  return Object.fromEntries(PIECES.map((p, i) => [p, scenes[i]]));
}

// Lit la clé « casino » d'un manifeste (objet, promesse ou adresse).
export async function entreesCasino(source, recuperer = globalThis.fetch) {
  try {
    const m = typeof source === 'string' ? await (await recuperer(source)).json() : await source;
    return m?.casino ?? null;
  } catch {
    return null;
  }
}
