// Les formes du casino en procédural : peu de triangles, couleurs par sommet avec une lumière
// cuite (le dessus et la face avant plus clairs), et tout le décor immobile fusionné en un seul
// maillage. Les objets de l'atelier 3D, quand ils arrivent, remplacent ces formes de repli.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FACES, PAS } from './rouleaux.js';

const couleur = new THREE.Color();

// Lumière cuite : chaque sommet prend la couleur de base, assombrie selon son orientation et sa hauteur.
export function ombrer(nx, ny, nz, y, hauteur = 2) {
  const s = 0.5 + 0.32 * Math.max(0, ny) + 0.16 * Math.max(0, nz) + 0.12 * Math.min(1, Math.max(0, y / hauteur)) - 0.12 * Math.max(0, -ny);
  return Math.min(1.1, Math.max(0.25, s));
}

export function teinter(geometrie, hex, eclat = 1) {
  const g = geometrie;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  couleur.set(hex);
  for (let i = 0; i < pos.count; i += 1) {
    const s = eclat * ombrer(nor.getX(i), nor.getY(i), nor.getZ(i), pos.getY(i));
    col[i * 3] = couleur.r * s;
    col[i * 3 + 1] = couleur.g * s;
    col[i * 3 + 2] = couleur.b * s;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Une boîte posée : (l, h, p) de taille, (x, y, z) de son centre.
export function boite(l, h, p, x, y, z, hex, eclat) {
  const g = new THREE.BoxGeometry(l, h, p);
  g.translate(x, y, z);
  return teinter(g, hex, eclat);
}

// Un cylindre vertical (axe y), ou couché selon `axe` ('x' ou 'z').
export function cylindre(r, h, x, y, z, hex, { segments = 12, axe = 'y', haut = r, eclat } = {}) {
  const g = new THREE.CylinderGeometry(haut, r, h, segments);
  if (axe === 'x') g.rotateZ(Math.PI / 2);
  if (axe === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return teinter(g, hex, eclat);
}

export function sphere(r, x, y, z, hex, { echelle = [1, 1, 1], segments = 10, eclat } = {}) {
  const g = new THREE.SphereGeometry(r, segments, Math.max(6, Math.round(segments * 0.7)));
  g.scale(...echelle);
  g.translate(x, y, z);
  return teinter(g, hex, eclat);
}

// Fusionne des formes (même jeu d'attributs : position, normal, uv, color).
export function fusionner(formes) {
  const g = mergeGeometries(formes.map((f) => (f.index ? f.toNonIndexed() : f)), false);
  for (const f of formes) f.dispose();
  return g;
}

// Place une forme dans un repère (rotation autour de y, puis translation).
export function poser(forme, x, z, angle = 0, y = 0) {
  forme.rotateY(angle);
  forme.translate(x, y, z);
  return forme;
}

// ---------- rouleau : un prisme de FACES faces, chaque face couvre sa case de l'atlas ----------
// Une face f est devant la fenêtre quand le rouleau a tourné de f × PAS autour de x (rotation.x).
export function rouleauGeometrie(rayon, largeur, colonne, colonnes = 3, sousFaces = 3) {
  const n = FACES * sousFaces;
  const positions = new Float32Array(n * 4 * 3);
  const normales = new Float32Array(n * 4 * 3);
  const uvs = new Float32Array(n * 4 * 2);
  const index = [];
  const u0 = colonne / colonnes;
  const u1 = (colonne + 1) / colonnes;
  let k = 0;
  for (let f = 0; f < FACES; f += 1) {
    for (let s = 0; s < sousFaces; s += 1) {
      // angles du bord haut puis du bord bas de la sous-face (θ croît vers le bas quand la face est devant)
      const a0 = -f * PAS - PAS / 2 + (s * PAS) / sousFaces;
      const a1 = a0 + PAS / sousFaces;
      // texture retournée : la ligne f de l'image va de v = 1 - f/F (haut) à 1 - (f+1)/F (bas)
      const v0 = 1 - (f + s / sousFaces) / FACES;
      const v1 = 1 - (f + (s + 1) / sousFaces) / FACES;
      const coins = [
        [-largeur / 2, a0, u0, v0],
        [largeur / 2, a0, u1, v0],
        [largeur / 2, a1, u1, v1],
        [-largeur / 2, a1, u0, v1],
      ];
      for (const [x, a, u, v] of coins) {
        const ny = -Math.sin(a);
        const nz = Math.cos(a);
        positions.set([x, rayon * ny, rayon * nz], k * 3);
        normales.set([0, ny, nz], k * 3);
        uvs.set([u, v], k * 2);
        k += 1;
      }
      const b = k - 4;
      index.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normales, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}

// ---------- cartes : un seul maillage instancié, chaque instance lit sa case de l'atlas ----------
export function carteGeometrie(largeur, hauteur, instances) {
  const g = new THREE.PlaneGeometry(largeur, hauteur);
  // à plat sur la table, le haut de la carte vers −z (vers le croupier)
  g.rotateX(-Math.PI / 2);
  g.setAttribute('aCase', new THREE.InstancedBufferAttribute(new Float32Array(instances * 4), 4));
  return g;
}

// Un matériau sans lumière dont l'UV est décalé par instance (attribut aCase : u, v, su, sv).
export function materiauAtlas(texture) {
  const m = new THREE.MeshBasicMaterial({ map: texture });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCase;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvMapUv = aCase.xy + uv * aCase.zw;');
  };
  m.customProgramCacheKey = () => 'casino-atlas';
  return m;
}
