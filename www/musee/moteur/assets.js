// Les assets de l'atelier 3D, publiés sur medias.nuitlucide.fr avec un manifeste : salles cuites (GLB et deux
// lightmaps, « oubli » et « révélé »), œuvres en GLB, socle mouluré. Tout est facultatif : une salle ou une œuvre
// sans asset garde son rendu procédural, et ?assets=0 n'en charge aucun (comparaison).
import * as THREE from 'three';
import { HAUTEUR_SOCLE } from './hall.js';
import { installerTorche } from './torche.js';

export const MANIFESTE = 'https://medias.nuitlucide.fr/3d/manifeste.89bd11d858.json';
// reflet de la lampe selon la matière d'une salle cuite
const BRILLANCES = { sol: [70, 0.5], pierre: [16, 0.06], socle: [22, 0.12], bronze: [40, 0.6], mur: [8, 0.03], voute: [8, 0.02], ombre: [4, 0] };

export async function lireManifeste(url = MANIFESTE, envoyer = globalThis.fetch) {
  if (typeof envoyer !== 'function') return null;
  try {
    const r = await envoyer(url);
    if (!r?.ok) return null;
    const m = await r.json();
    return m && typeof m === 'object' && (m.salles || m.oeuvres) ? m : null;
  } catch {
    return null;
  }
}

// chargeurs three (GLTF compressé meshopt, textures KTX2), créés une fois, à la demande
export async function creerChargeurs(renderer, importer = (s) => import(/* @vite-ignore */ s)) {
  const [{ GLTFLoader }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
    importer('three/addons/loaders/GLTFLoader.js'),
    importer('three/addons/loaders/KTX2Loader.js'),
    importer('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const ktx2 = new KTX2Loader().setTranscoderPath('/vendor/three/addons/libs/basis/').setWorkerLimit(2).detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  return { gltf, ktx2 };
}

// matières d'une salle cuite → Lambert éclairé par la lampe, avec la lumière cuite mêlée par le cône
export function convertirSalle(scene, torche, lumiere) {
  const nouvelles = new Map();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const a = o.material;
    let m = nouvelles.get(a);
    if (!m) {
      const verre = a.name === 'verre';
      m = new THREE.MeshLambertMaterial({
        name: a.name,
        color: a.color ? a.color.clone() : new THREE.Color(0xffffff),
        map: a.map ?? null,
        transparent: verre,
        opacity: verre ? (a.opacity ?? 0.18) : 1,
        depthWrite: !verre,
      });
      installerTorche(m, torche, verre ? { brillance: [120, 1.2] } : { cuite: lumiere, brillance: BRILLANCES[a.name] });
      nouvelles.set(a, m);
      a.dispose?.();
    }
    o.material = m;
  });
  return scene;
}

// une salle cuite : GLB posé à l'origine, et ses deux lightmaps sur uv1
export async function chargerSalle(chargeurs, entree, torche) {
  const [g, oubli, revele] = await Promise.all([chargeurs.gltf.loadAsync(entree.glb), chargeurs.ktx2.loadAsync(entree.oubli), chargeurs.ktx2.loadAsync(entree.revele)]);
  for (const t of [oubli, revele]) {
    t.channel = 1;
    t.colorSpace = THREE.SRGBColorSpace;
  }
  const lumiere = { oubli, revele, echOubli: entree.echelle_oubli ?? 1, echRevele: entree.echelle_revele ?? 1 };
  const scene = convertirSalle(g.scene, torche, lumiere);
  scene.name = 'salle-cuite';
  return scene;
}

// le premier maillage d'un GLB d'objet (les œuvres et le socle n'en ont qu'un)
export async function chargerMaillage(chargeurs, url) {
  const g = await chargeurs.gltf.loadAsync(url);
  let maillage = null;
  g.scene.traverse((o) => {
    if (o.isMesh && !maillage) maillage = o;
  });
  return maillage;
}

// remplace la forme procédurale d'une œuvre par l'objet de l'atelier : même éveil, même lampe
export function poserObjet(oe, maillage, torche, entree) {
  const a = maillage.material;
  const m = installerTorche(new THREE.MeshLambertMaterial({ map: a?.map ?? null, color: 0xffffff, emissive: 0xffd49a, emissiveIntensity: 0 }), torche, {
    eveil: oe.uEveil,
    brillance: [30, 0.25],
  });
  a?.dispose?.();
  maillage.material = m;
  maillage.position.set(0, 0, 0);
  const auSol = entree.pose === 'sol';
  const hauteur = entree.dimensions_m?.[1] ?? 0.6;
  oe.remplacerForme(maillage, m, auSol ? 0 : HAUTEUR_SOCLE, hauteur);
  return oe;
}

// cache les pièces procédurales qu'une salle cuite remplace (murs, sols, socles…), sauf la salle cuite elle-même
export function masquerProcedural(groupe, { socles = false } = {}) {
  let n = 0;
  groupe.traverse((o) => {
    if (o.name === 'salle-cuite') return;
    if (o.userData.coque || (socles && o.userData.socle)) {
      o.visible = false;
      n++;
    }
  });
  return n;
}
