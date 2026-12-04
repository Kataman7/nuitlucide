// Les assets de l'atelier 3D, publiés sur medias.nuitlucide.fr avec un manifeste : salles cuites (GLB et deux
// lightmaps, « oubli » et « révélé »), œuvres en GLB, socle mouluré. Tout est facultatif : une salle ou une œuvre
// sans asset garde son rendu procédural, et ?assets=0 n'en charge aucun (comparaison).
import * as THREE from 'three';
import { HAUTEUR_SOCLE, HAUTEUR_SUSPENDU } from './hall.js';
import { installerTorche } from './torche.js';

export const MANIFESTE = 'https://medias.nuitlucide.fr/3d/manifeste.abe98df1e8.json';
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

// la réponse d'une promesse, ou null passé un délai : un manifeste lent ne retarde jamais la construction des salles
export function auPlusTard(promesse, ms, minuterie = globalThis.setTimeout) {
  return Promise.race([promesse, new Promise((ok) => minuterie(() => ok(null), ms))]);
}

// l'entrée d'une œuvre dans le manifeste : par son id, ou par la table de la bascule (`bascule.remplace`, ancien → nouvel id)
export function entreeOeuvre(manifeste, id) {
  const oeuvres = manifeste?.oeuvres ?? {};
  if (oeuvres[id]) return oeuvres[id];
  const remplace = manifeste?.bascule?.remplace ?? {};
  if (oeuvres[remplace[id]]) return oeuvres[remplace[id]];
  const ancien = Object.keys(remplace).find((a) => remplace[a] === id);
  return (ancien && oeuvres[ancien]) || null;
}

// les id d'œuvres qui ont un objet en volume, sous leurs deux noms quand la bascule les renomme
export function idsAvecObjet(manifeste) {
  const ids = new Set(Object.keys(manifeste?.oeuvres ?? {}));
  for (const [ancien, nouveau] of Object.entries(manifeste?.bascule?.remplace ?? {})) {
    if (ids.has(ancien)) ids.add(nouveau);
    else if (ids.has(nouveau)) ids.add(ancien);
  }
  return ids;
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
      // la lightmap « oubli » n'est pas une texture de la matière pour three : on la garde pour l'envoyer au GPU
      if (!verre) m.userData.oubli = lumiere.oubli;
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

// la matière de la lampe pour un objet de l'atelier (même éveil que l'œuvre), une seule fois : c'est elle qu'on compile
export function habillerObjet(oe, maillage, torche) {
  const a = maillage.material;
  if (a?.userData?.lampe) return a;
  const m = installerTorche(new THREE.MeshLambertMaterial({ map: a?.map ?? null, color: 0xffffff, emissive: 0xffd49a, emissiveIntensity: 0 }), torche, {
    eveil: oe.uEveil,
    brillance: [30, 0.25],
  });
  m.userData.lampe = true;
  a?.dispose?.();
  maillage.material = m;
  return m;
}

// remplace la forme procédurale d'une œuvre par l'objet de l'atelier : même éveil, même lampe
export function poserObjet(oe, maillage, torche, entree) {
  const m = habillerObjet(oe, maillage, torche);
  maillage.position.set(0, 0, 0);
  // la place donnée par le musée l'emporte : une œuvre suspendue reste sous le plafond, même modelée pour un socle
  const suspendue = oe.oeuvre.support === 'suspendu';
  const auSol = !suspendue && entree.pose === 'sol';
  const hauteur = entree.dimensions_m?.[1] ?? 0.6;
  oe.remplacerForme(maillage, m, suspendue ? HAUTEUR_SUSPENDU : auSol ? 0 : HAUTEUR_SOCLE, hauteur);
  return oe;
}

// Branche les assets : le hall cuit et ses œuvres d'abord, puis chaque salle et ses œuvres la première fois qu'on
// la voit (approcher). Une salle cuite n'entre en scène qu'une fois ses programmes compilés : jamais de trou.
// Rend { approcher(zone), etat } ou null sans manifeste (déjà lu, ou lu ici).
export async function brancherAssets({ moteur, torche, monde, salles = () => null, url = MANIFESTE, envoyer, importer, manifeste: donne = null } = {}) {
  const manifeste = donne ?? (await lireManifeste(url, envoyer));
  if (!manifeste) return null;
  const chargeurs = await creerChargeurs(moteur.renderer, importer);
  const etat = { salles: [], oeuvres: [], echecs: 0, version: manifeste.version ?? null, mesures: [], ajournees: [], socles: 0 };
  const demandees = new Set();
  const poserSalle = async (id, groupe, options) => {
    const entree = manifeste.salles?.[id];
    if (!entree) return false;
    // une salle percée d'une porte ajoutée au plan après la cuisson (vers la baie…) garde son rendu procédural,
    // tant que l'atelier ne l'a pas recuite avec cette porte (entrée `portes` du manifeste)
    const cuites = entree.portes ?? [];
    if ((options.portes ?? []).some((v) => !cuites.includes(v))) {
      etat.ajournees.push(id);
      return false;
    }
    try {
      const t0 = performance.now();
      const scene = await chargerSalle(chargeurs, entree, torche);
      const t1 = performance.now();
      // textures envoyées une par image, programmes compilés hors rendu : l'échange ne fait aucune image lente
      const oubli = [];
      scene.traverse((o) => {
        const u = o.material?.userData?.oubli;
        if (u) oubli.push(u);
      });
      await envoyerTextures(moteur, texturesDe(scene), [...new Set(oubli)]);
      const t2 = performance.now();
      await moteur.garde.compiler(scene).catch(() => {});
      groupe.add(scene);
      masquerProcedural(groupe, options);
      etat.salles.push(id);
      etat.mesures.push({ salle: id, charge: Math.round(t1 - t0), envoi: Math.round(t2 - t1), compile: Math.round(performance.now() - t2) });
      return true;
    } catch {
      etat.echecs++;
      return false;
    }
  };
  const poserOeuvre = async (oe) => {
    const entree = entreeOeuvre(manifeste, oe.oeuvre.id);
    if (!entree || oe.oeuvre.forme === 'tableau' || oe.objetAtelier) return false;
    oe.objetAtelier = true;
    try {
      const m = await chargerMaillage(chargeurs, entree.glb);
      if (!m) return false;
      // la matière finale est envoyée et compilée avant l'échange (pas celle du GLB, remplacée ensuite)
      habillerObjet(oe, m, torche);
      if (m.material.map) await envoyerTextures(moteur, [m.material.map]);
      await moteur.garde.compiler(m).catch(() => {});
      poserObjet(oe, m, torche, entree);
      etat.oeuvres.push(oe.oeuvre.id);
      return true;
    } catch {
      etat.echecs++;
      return false;
    }
  };
  // le socle mouluré de l'atelier, chargé une fois (géométrie, matière de la lampe, texture envoyée)
  let socle = null;
  const chargerSocle = () => {
    socle ??= chargerMaillage(chargeurs, manifeste.socle.glb)
      .then(async (m) => {
        if (!m) return null;
        const materiau = installerTorche(new THREE.MeshLambertMaterial({ map: m.material?.map ?? null, color: 0xffffff }), torche, { brillance: BRILLANCES.socle });
        m.material?.dispose?.();
        if (materiau.map) await envoyerTextures(moteur, [materiau.map]);
        // la transformation du nœud (échelle de la quantification meshopt) suit chaque instance
        m.updateWorldMatrix(true, false);
        return { geometrie: m.geometry, materiau, base: m.matrixWorld.clone() };
      })
      .catch(() => null);
    return socle;
  };
  const poserSocles = async (zone) => {
    const s = await chargerSocle();
    const r = s && instancierSocles(zone.groupe, s.geometrie, s.materiau, s.base);
    if (!r) return;
    await moteur.garde.compiler(r.inst).catch(() => {});
    zone.groupe.add(r.inst);
    for (const o of r.socles) o.visible = false;
    etat.socles += r.socles.length;
  };
  const approcher = async (zone) => {
    // une salle pas encore construite sera revue à l'image suivante
    if (!zone || demandees.has(zone.id) || zone.construite === false) return;
    demandees.add(zone.id);
    if (zone.id !== 'hall') await poserSalle(zone.id, zone.groupe, { socles: false, portes: (zone.rect?.portesFond ?? []).map((p) => p.vers) });
    for (const oe of salles()?.oeuvres ?? []) if (zone.groupe.getObjectById(oe.groupe.id)) await poserOeuvre(oe);
    if (zone.id !== 'hall' && manifeste.socle?.glb) await poserSocles(zone);
  };
  // le hall, ses socles cuits et ses œuvres
  demandees.add('hall');
  await poserSalle('hall', monde.racine, { socles: true });
  for (const oe of monde.oeuvres) await poserOeuvre(oe);
  return { approcher, etat, manifeste };
}

// les socles d'une salle en un seul appel de dessin : le socle mouluré de l'atelier, posé là où sont les boîtes
// procédurales (même pied : centre du dessous) ; rend { inst, socles } ou null s'il n'y en a pas
export function instancierSocles(groupe, geometrie, materiau, base = new THREE.Matrix4()) {
  const socles = [];
  groupe.traverse((o) => {
    if (o.isMesh && o.userData.socle && o.visible) socles.push(o);
  });
  if (!socles.length) return null;
  groupe.updateMatrixWorld(true);
  const inverse = groupe.matrixWorld.clone().invert();
  const inst = new THREE.InstancedMesh(geometrie, materiau, socles.length);
  inst.name = 'socles-atelier';
  const m = new THREE.Matrix4();
  socles.forEach((s, i) => inst.setMatrixAt(i, m.multiplyMatrices(inverse, s.matrixWorld).multiply(base)));
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return { inst, socles };
}

// textures d'un objet (albedo, lightmaps, oubli), chacune une fois
export function texturesDe(objet) {
  const vues = new Set();
  objet.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isSprite) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const t of [m.map, m.lightMap, m.emissiveMap]) if (t) vues.add(t);
      // les matières de shader (ciel du module monde) portent leurs textures dans leurs uniformes
      for (const u of Object.values(m.uniforms ?? {})) if (u?.value?.isTexture) vues.add(u.value);
    }
  });
  return [...vues];
}

// envoie les textures au GPU par la file (une par image) : la salle n'entre en scène qu'une fois tout envoyé
export function envoyerTextures(moteur, textures, extra = []) {
  return Promise.all(
    [...textures, ...extra].map(
      (t) =>
        new Promise((ok) => {
          void moteur.file.ajouter('texture', () => {
            moteur.renderer.initTexture(t);
            ok(t);
          });
        }),
    ),
  );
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
