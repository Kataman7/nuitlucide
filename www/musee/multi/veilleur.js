// Les autres visiteurs en Veilleurs, le personnage de l'atelier, à la place des silhouettes de luciole.
// Un InstancedMesh par pièce du modèle (membre × matériau) : une dizaine d'appels de dessin quel que soit le
// nombre de visiteurs. Les membres pivotent à leur articulation selon la vitesse de chacun (attente, marche,
// course). Même interface que creerSilhouettes : { groupe, maj(autres, compte, maintenant), liberer() }.
import { HAUTEUR_YEUX, MAX_AUTRES, creerSilhouettes } from './silhouettes.js';

// les nœuds du GLB qui pivotent ; le reste suit le corps
export const MEMBRES = ['tete', 'bras-gauche', 'bras-droit', 'jambe-gauche', 'jambe-droite'];
// balancement : bras et jambes opposés ; le bras qui tient la lanterne bouge peu
export const BALANCEMENT = { 'bras-gauche': 1, 'bras-droit': -0.3, 'jambe-gauche': -1, 'jambe-droite': 1 };
// une couleur de manteau par visiteur (matériau « teinte » du modèle, blanc, multiplié par cette couleur)
export const PALETTE = [0xd3f06a, 0x7fd6ff, 0xffb36b, 0xe98bd8, 0x9df2c3, 0xf2e27f];
export const couleurVisiteur = (i) => PALETTE[((Math.trunc(i) % PALETTE.length) + PALETTE.length) % PALETTE.length];
export const TEINTE = 'teinte';
export const FLAMME = 'flamme'; // verre émissif de la lanterne : il brille seul, et s'éteint avec la lampe
const FOULEE = 1.4; // mètres pour un cycle complet de pas
const ANGLE_MAX = 0.85; // radians, en course
const MARCHE = 1.4; // m/s

// Les signes des visiteurs, mimés par le bras gauche (le droit tient la lanterne). Rotation X positive : le bras,
// qui pend vers le bas, monte vers l'avant. t en secondes.
const AGITE = 9; // rad/s
export function poseGeste(sortie, geste, t, tampon) {
  if (geste === 'salut') return sortie.makeRotationZ(-0.35 * Math.sin(t * AGITE)).multiply(tampon.makeRotationX(2.75)); // la main qui dit bonjour
  if (geste === 'regarde') return sortie.makeRotationX(1.5); // le bras tendu vers ce qu'il faut voir
  if (geste === 'bravo') return sortie.makeRotationX(2.95 + 0.15 * Math.sin(t * AGITE * 1.4)); // le poing levé
  if (geste === 'suivre') return sortie.makeRotationX(1.25 + 0.45 * Math.max(0, Math.sin(t * AGITE * 0.7))); // viens par ici
  return null;
}

/** L'adresse du GLB dans le manifeste de l'atelier, ou null tant qu'il n'y est pas. */
export const urlVeilleur = (manifeste) => manifeste?.personnages?.veilleur?.glb ?? null;

/** Ampleur du balancement (radians) pour une vitesse (m/s) : nulle à l'arrêt, plus grande en courant. */
export const ampleur = (vitesse) => (vitesse < 0.15 ? 0 : Math.min(ANGLE_MAX, (0.45 * vitesse) / MARCHE));

/** Le foyer de la lanterne (nœud « foyer ») : son membre, et sa position dans le repère de ce membre. */
export function foyerDuVeilleur(THREE, racine) {
  const foyer = racine.getObjectByName('foyer');
  if (!foyer) return null;
  racine.updateMatrixWorld(true);
  let noeud = foyer.parent;
  while (noeud && noeud !== racine && !MEMBRES.includes(noeud.name)) noeud = noeud.parent;
  const articulation = noeud && noeud !== racine ? noeud : racine;
  return {
    membre: articulation === racine ? 'corps' : articulation.name,
    position: new THREE.Vector3().setFromMatrixPosition(articulation.matrixWorld.clone().invert().multiply(foyer.matrixWorld)),
    pivot: racine.matrixWorld.clone().invert().multiply(articulation.matrixWorld),
  };
}

// Le GLB de l'atelier est quantifié (KHR_mesh_quantization) : positions en entiers, échelle portée par le nœud.
// On repasse position et normale en flottants avant d'y cuire la matrice, sinon les mètres retombent en entiers.
export function enFlottants(THREE, geometrie) {
  for (const nom of ['position', 'normal']) {
    const a = geometrie.getAttribute(nom);
    if (!a || a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * 3);
    for (let k = 0; k < a.count; k++) {
      f[k * 3] = a.getX(k);
      f[k * 3 + 1] = a.getY(k);
      f[k * 3 + 2] = a.getZ(k);
    }
    geometrie.setAttribute(nom, new THREE.BufferAttribute(f, 3));
  }
  return geometrie;
}

/**
 * Découpe la scène du GLB en pièces : { membre, geometrie (dans le repère de son articulation), materiau, pivot
 * (articulation dans le repère du personnage) }. Un maillage hors des MEMBRES appartient au corps.
 */
export function piecesDuVeilleur(THREE, racine) {
  racine.updateMatrixWorld(true);
  const versRacine = racine.matrixWorld.clone().invert();
  const pieces = [];
  racine.traverse((o) => {
    if (!o.isMesh) return;
    let noeud = o;
    while (noeud && noeud !== racine && !MEMBRES.includes(noeud.name)) noeud = noeud.parent;
    const articulation = noeud && noeud !== racine ? noeud : racine;
    const versArticulation = articulation.matrixWorld.clone().invert().multiply(o.matrixWorld);
    pieces.push({
      membre: articulation === racine ? 'corps' : articulation.name,
      geometrie: enFlottants(THREE, o.geometry.clone()).applyMatrix4(versArticulation),
      materiau: Array.isArray(o.material) ? o.material[0] : o.material,
      pivot: new THREE.Matrix4().multiplyMatrices(versRacine, articulation.matrixWorld),
    });
  });
  return pieces;
}

export function creerVeilleurs(THREE, pieces, { max = MAX_AUTRES, eclairer = () => {}, lampe = 0xffd49a, luciole = 0xd3f06a, foyer = null } = {}) {
  const groupe = new THREE.Group();
  groupe.name = 'visiteurs';
  // la lampe tenue et son faisceau restent ceux des silhouettes, sans leur corps
  const lampes = creerSilhouettes(THREE, { max, lampe, luciole, corps: false });
  groupe.add(lampes.groupe);
  const blanc = new THREE.Color(1, 1, 1);
  const parts = pieces.map((p) => {
    const materiau = p.materiau.clone();
    const flamme = p.materiau.name === FLAMME;
    if (!flamme) eclairer(materiau);
    // l'atlas en pixel art reste net de près
    for (const carte of [materiau.map, materiau.emissiveMap]) if (carte) carte.magFilter = THREE.NearestFilter;
    const mesh = new THREE.InstancedMesh(p.geometrie, materiau, max);
    const teinte = p.materiau.name === TEINTE;
    if (teinte) for (let k = 0; k < max; k++) mesh.setColorAt(k, blanc);
    mesh.count = 0;
    mesh.frustumCulled = false; // les instances sont dispersées dans tout le musée
    mesh.name = `veilleur-${p.membre}`;
    groupe.add(mesh);
    return { mesh, teinte, flamme, pivot: p.pivot, sens: BALANCEMENT[p.membre] ?? 0, tete: p.membre === 'tete', geste: p.membre === 'bras-gauche' };
  });
  const teintes = parts.some((q) => q.teinte);

  // l'allure de chaque visiteur, gardée d'une image à l'autre (un objet par visiteur, créé à son arrivée)
  const allures = new Map();
  let image = 0;
  let avant = null;
  const oublier = (a, i) => {
    if (a.vu !== image) allures.delete(i);
  };
  const base = new THREE.Matrix4();
  const membre = new THREE.Matrix4();
  const rotation = new THREE.Matrix4();
  const lacet = new THREE.Quaternion();
  const axeY = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const un = new THREE.Vector3(1, 1, 1);
  const couleur = new THREE.Color();
  const nulle = new THREE.Matrix4().makeScale(0, 0, 0);
  const tampon = new THREE.Matrix4();
  const sensFoyer = foyer ? (BALANCEMENT[foyer.membre] ?? 0) : 0;
  const regard = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const zero = new THREE.Vector3(0, 0, 0);

  function allure(i, x, z, dt) {
    let a = allures.get(i);
    if (!a) {
      a = { x, z, vitesse: 0, phase: 0, vu: image };
      allures.set(i, a);
    }
    const pas = Math.hypot(x - a.x, z - a.z);
    if (dt > 0) a.vitesse += (Math.min(pas / dt, 8) - a.vitesse) * (1 - Math.exp(-dt * 8));
    a.phase += (pas * 2 * Math.PI) / FOULEE;
    a.x = x;
    a.z = z;
    a.vu = image;
    return a;
  }

  return {
    groupe,
    /** autres : [{ i, v: [x, y, z, lacet, tangage, lampe], eclat }] déjà lissés ; maintenant en ms. */
    maj(autres, compte = autres.length, maintenant = 0) {
      image += 1;
      const dt = avant === null ? 0 : Math.max(0, (maintenant - avant) / 1000);
      avant = maintenant;
      const n = lampes.maj(autres, compte);
      for (let k = 0; k < n; k++) {
        const vue = autres[k];
        const v = vue.v;
        const a = allure(vue.i ?? k, v[0], v[2], dt);
        const angle = ampleur(a.vitesse);
        const s = Math.sin(a.phase);
        // à l'arrêt, une respiration ; en marche, le corps monte à chaque pas
        const rebond = angle > 0 ? Math.abs(s) * 0.04 * (angle / ANGLE_MAX) : Math.sin(maintenant / 700 + k) * 0.006;
        lacet.setFromAxisAngle(axeY, v[3]);
        base.compose(p.set(v[0], v[1] - HAUTEUR_YEUX + rebond, v[2]), lacet, un);
        if (teintes) couleur.setHex(couleurVisiteur(vue.i ?? k)).multiplyScalar(vue.eclat ?? 1);
        for (let j = 0; j < parts.length; j++) {
          const q = parts[j];
          // un signe en cours prend le bras gauche ; sinon la marche (et la tête suit le regard)
          const geste = q.geste ? poseGeste(rotation, vue.signe, maintenant / 1000, tampon) : null;
          if (!geste) rotation.makeRotationX(q.tete ? v[4] * 0.6 : q.sens * angle * s);
          membre.multiplyMatrices(base, q.pivot).multiply(rotation);
          q.mesh.setMatrixAt(k, q.flamme && !v[5] ? nulle : membre);
          if (q.teinte) q.mesh.setColorAt(k, couleur);
        }
        // la lampe et son faisceau partent du foyer de la lanterne, qui balance avec le bras
        if (foyer) {
          rotation.makeRotationX(sensFoyer * angle * s);
          membre.multiplyMatrices(base, foyer.pivot).multiply(rotation);
          p.copy(foyer.position).applyMatrix4(membre);
          regard.setFromEuler(euler.set(v[4], v[3], 0));
          membre.compose(p, regard, un);
          lampes.lampes.setMatrixAt(k, membre);
          membre.compose(p, regard, v[5] ? un : zero);
          lampes.faisceaux.setMatrixAt(k, membre);
        }
      }
      for (let j = 0; j < parts.length; j++) {
        const q = parts[j];
        q.mesh.count = n;
        q.mesh.instanceMatrix.needsUpdate = true;
        if (q.teinte) q.mesh.instanceColor.needsUpdate = true;
      }
      allures.forEach(oublier);
      return n;
    },
    liberer() {
      for (const q of parts) {
        q.mesh.geometry.dispose();
        q.mesh.material.dispose();
      }
      lampes.liberer();
      groupe.removeFromParent();
    },
  };
}
