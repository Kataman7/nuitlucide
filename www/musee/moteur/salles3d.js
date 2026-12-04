// Les salles du musée autour du hall, construites depuis le plan (plan.js) : galerie, salles thématiques, salle des
// 20 ans. Chaque zone est un groupe : on ne dessine que la zone où l'on est et celles qu'on voit par une porte
// (portails), et une zone n'est construite qu'à l'approche, par la file de travaux.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boiteCentree, boiteDuMur } from './collisions.js';
import { dessinerEnseigne, OEUVRES, plafondPerce, poserOeuvre, toile, verreDeVerriere } from './hall.js';
import { AMBIANCES, BAIE, EPAISSEUR, GALERIE, HALL, HAUTEUR_PORTE, planMusee, zoneDe } from './plan.js';

// couleur des objets en volume (forme et couleur définies avec les œuvres du hall)
const COULEURS = new Map(OEUVRES.map((o) => [o.id, o.couleur]));
const PORTEE_VUE = 42;

// une image chargée hors de la boucle, puis envoyée au GPU par la file (au plus un envoi par image)
export function chargeurDiffere(renderer, file, { chargeur = new THREE.ImageLoader() } = {}) {
  return (url) => {
    const t = new THREE.Texture();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    chargeur.load(url, (img) => {
      void file.ajouter('texture', () => {
        t.image = img;
        t.needsUpdate = true;
        renderer.initTexture(t);
        return t;
      });
    });
    return t;
  };
}

// boîte d'une porte (portail) : l'ouverture, un peu épaissie
export function boitePorte(p) {
  const e = 0.35;
  const l = p.largeur / 2;
  return p.axe === 'z'
    ? new THREE.Box3(new THREE.Vector3(p.x - e, 0, p.z - l), new THREE.Vector3(p.x + e, HAUTEUR_PORTE, p.z + l))
    : new THREE.Box3(new THREE.Vector3(p.x - l, 0, p.z - e), new THREE.Vector3(p.x + l, HAUTEUR_PORTE, p.z + e));
}

// taille apparente d'une porte (radians, environ) vue depuis un point : une porte vue de biais ou de loin ne montre
// presque rien de la salle derrière elle
export function ouvertureApparente(boite, point) {
  const dx = boite.max.x - boite.min.x;
  const dz = boite.max.z - boite.min.z;
  const cx = (boite.min.x + boite.max.x) / 2;
  const cz = (boite.min.z + boite.max.z) / 2;
  const d = Math.max(0.5, Math.hypot(cx - point.x, cz - point.z));
  // porte dans un mur parallèle à z (dx fin) : on la voit d'autant mieux qu'on est loin de son plan en x
  const largeur = Math.max(dx, dz);
  const face = dx < dz ? Math.abs(cx - point.x) : Math.abs(cz - point.z);
  return (largeur * (face / d)) / d;
}

export const OUVERTURE_MIN = 0.045;

// zones visibles depuis la zone courante : celle-ci, puis de proche en proche par les portes vues (2 pas au plus)
export function zonesVisibles(zones, courante, voit, distance, portee = PORTEE_VUE, ouverture = () => 1) {
  const visibles = new Set(courante ? [courante] : []);
  let front = courante ? [courante] : [];
  for (let pas = 0; pas < 2 && front.length; pas++) {
    const suivant = [];
    for (const id of front) {
      for (const p of zones.get(id)?.portails ?? []) {
        if (visibles.has(p.vers) || distance(p.boite) > portee || ouverture(p.boite) < OUVERTURE_MIN || !voit(p.boite)) continue;
        visibles.add(p.vers);
        suivant.push(p.vers);
      }
    }
    front = suivant;
  }
  return visibles;
}

function fusion(geos) {
  return geos.length === 1 ? geos[0] : mergeGeometries(geos);
}

// sol, plafond, murs fusionnés d'une zone rectangulaire
function coque(kit, r, murs, amb, { etoiles = false, trous = null } = {}) {
  const g = new THREE.Group();
  const L = r.x1 - r.x0;
  const P = r.z1 - r.z0;
  const tSol = kit.texDalles?.clone();
  tSol?.repeat.set(L / 6, P / 6);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(L, P).rotateX(-Math.PI / 2), kit.tm({ color: amb.sol, map: tSol ?? null }, [70, 0.5]));
  sol.position.set(r.cx, 0, r.cz);
  let plafondMat = kit.tm({ color: 0x24252b });
  if (etoiles && kit.texEtoiles) {
    const t = kit.texEtoiles.clone();
    t.repeat.set(L / 9, P / 9);
    plafondMat = kit.tm({ color: 0x0b1024, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.85 });
  }
  // trous : verrières percées dans le plafond (coordonnées monde), ouvertes sur le ciel
  const geoPlafond = trous ? plafondPerce(L, P, trous.map((t) => ({ ...t, x: t.x - r.cx, z: t.z - r.cz }))) : new THREE.PlaneGeometry(L, P).rotateX(Math.PI / 2);
  const plafond = new THREE.Mesh(geoPlafond, plafondMat);
  plafond.position.set(r.cx, r.hauteur, r.cz);
  sol.userData.coque = true;
  plafond.userData.coque = true;
  g.add(sol, plafond);
  if (murs.length) {
    const geos = murs.map((m) => {
      const b = boiteDuMur(m, EPAISSEUR);
      return new THREE.BoxGeometry(b.maxX - b.minX, m.hauteur, b.maxZ - b.minZ).translate((b.minX + b.maxX) / 2, m.hauteur / 2, (b.minZ + b.maxZ) / 2);
    });
    g.add(Object.assign(new THREE.Mesh(fusion(geos), kit.tm({ color: amb.mur, map: kit.texMur })), { userData: { coque: true } }));
  }
  return g;
}

// linteau au-dessus d'une porte, encadrement de laiton et enseigne côté galerie
function porte(kit, s, hauteurMur, matMur) {
  const p = s.porte;
  const g = new THREE.Group();
  const h = hauteurMur - HAUTEUR_PORTE;
  const surZ = p.axe === 'z';
  const linteau = new THREE.BoxGeometry(surZ ? EPAISSEUR : p.largeur, h, surZ ? p.largeur : EPAISSEUR).translate(p.x, HAUTEUR_PORTE + h / 2, p.z);
  g.add(Object.assign(new THREE.Mesh(linteau, matMur), { userData: { coque: true } }));
  const cadre = [];
  for (const cote of [-1, 1]) {
    const m = new THREE.BoxGeometry(surZ ? 0.42 : 0.12, HAUTEUR_PORTE, surZ ? 0.12 : 0.42);
    cadre.push(surZ ? m.translate(p.x, HAUTEUR_PORTE / 2, p.z + (cote * p.largeur) / 2) : m.translate(p.x + (cote * p.largeur) / 2, HAUTEUR_PORTE / 2, p.z));
  }
  cadre.push(new THREE.BoxGeometry(surZ ? 0.42 : p.largeur + 0.12, 0.12, surZ ? p.largeur + 0.12 : 0.42).translate(p.x, HAUTEUR_PORTE, p.z));
  g.add(Object.assign(new THREE.Mesh(fusion(cadre), kit.laiton), { userData: { coque: true } }));
  // enseigne : le nom de la salle, lisible depuis la galerie
  const tex = toile(1024, 128, (c, l, hh) => dessinerEnseigne(c, l, hh, s.nom), kit.doc);
  const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.32), kit.tm({ color: 0xffffff, map: tex, emissive: 0xe8c77d, emissiveMap: tex, emissiveIntensity: 0.35 }));
  // l'enseigne regarde d'où l'on vient : la galerie, ou la salle hôte d'une aile
  const versGalerie = s.cote === 'ouest' || s.versHote === 'est' ? 1 : s.cote === 'est' || s.versHote === 'ouest' ? -1 : 1;
  if (surZ) {
    enseigne.position.set(p.x + versGalerie * (EPAISSEUR / 2 + 0.02), HAUTEUR_PORTE + 0.45, p.z);
    enseigne.rotation.y = (versGalerie * Math.PI) / 2;
  } else {
    enseigne.position.set(p.x, HAUTEUR_PORTE + 0.45, p.z + EPAISSEUR / 2 + 0.02);
  }
  g.add(enseigne);
  return g;
}

// la vitre de la baie : un verre additif entre les piliers, au-dessus de l'allège ; derrière, le ciel du module monde
export function vitre(kit, s) {
  const largeur = s.x1 - s.x0 - 2 * BAIE.pilier;
  const hauteur = s.hauteur - BAIE.allege;
  const geo = new THREE.PlaneGeometry(largeur, hauteur).translate((s.x0 + s.x1) / 2, BAIE.allege + hauteur / 2, s.z0 + EPAISSEUR / 2 + 0.01);
  const verre = new THREE.Mesh(geo, kit.verre);
  verre.name = 'vitre';
  verre.renderOrder = 6;
  verre.userData.coque = true;
  return verre;
}

// la galerie : sol, plafond à verrières, bancs, et ses murs percés des portes
// les verrières de la galerie : percées dans la voûte, au fond d'un puits, ouvertes sur le ciel de la station
export const VERRIERES_GALERIE = { largeur: 3.2, profondeur: 4, puits: 0.8, pas: 12 };

function galerie(kit, murs) {
  const r = { ...GALERIE, cx: (GALERIE.x0 + GALERIE.x1) / 2, cz: (GALERIE.z0 + GALERIE.z1) / 2 };
  const V = VERRIERES_GALERIE;
  const trous = [];
  const verrieres = [];
  const bancs = [];
  const boites = [];
  for (let z = GALERIE.z1 - 7; z > GALERIE.z0 + 4; z -= V.pas) {
    trous.push({ x: 0, z, largeur: V.largeur, profondeur: V.profondeur, puits: V.puits });
    verrieres.push(new THREE.PlaneGeometry(V.largeur, V.profondeur).rotateX(Math.PI / 2).translate(0, GALERIE.hauteur + V.puits - 0.02, z));
    bancs.push(new THREE.BoxGeometry(0.7, 0.45, 2.4).translate(0, 0.225, z - 6));
    boites.push(boiteCentree(0, z - 6, 0.7, 2.4));
  }
  const g = coque(kit, r, murs, AMBIANCES.defaut, { trous });
  const verre = Object.assign(new THREE.Mesh(fusion(verrieres), verreDeVerriere(kit.tm, kit.doc)), { name: 'verrieres-galerie', renderOrder: 7, userData: { coque: true } });
  g.add(verre, new THREE.Mesh(fusion(bancs), kit.tm({ color: 0x6e4a2c }, [22, 0.14])));
  return { groupe: g, boites };
}

// le musée autour du hall. fabriques (facultatives) : borne(def) → { groupe, centre } ; carte(edition) → Group
// boites et murs : tableaux où ajouter les collisions et les obstacles à la vue (ceux du hall, en général)
export function construireSalles({ salles, fiches, kit, hall = null, boites = [], murs = [], fabriques = {}, editions = () => [], objets = new Set() }) {
  const plan = planMusee(salles, fiches, { objets });
  const parId = new Map(fiches.map((f) => [f.id, f]));
  const mursGalerie = plan.murs.filter((m) => m.salle === 'galerie');
  for (const m of plan.murs) {
    const b = boiteDuMur(m, EPAISSEUR);
    boites.push(b);
    murs.push(b);
  }
  const oeuvres = [];
  const bornes = [];
  const zones = new Map();

  const portailHall = { x: 0, z: HALL.z0, axe: 'x', largeur: 3.2 };
  if (hall) zones.set('hall', { id: 'hall', rect: HALL, groupe: hall, portails: [{ vers: 'galerie', boite: boitePorte(portailHall) }], construite: true, construire: () => {} });
  const zoneGalerie = { id: 'galerie', nom: GALERIE.nom, rect: GALERIE, groupe: new THREE.Group(), portails: [{ vers: 'hall', boite: boitePorte(portailHall) }], construite: false };
  zoneGalerie.construire = () => {
    const { groupe, boites: bancs } = galerie(kit, mursGalerie);
    zoneGalerie.groupe.add(groupe);
    boites.push(...bancs);
  };
  zones.set('galerie', zoneGalerie);

  for (const { salle: s, oeuvres: places } of plan.exposition) {
    const amb = AMBIANCES[s.id] ?? AMBIANCES.defaut;
    // une salle s'ouvre sur la galerie, ou sur la salle qu'elle prolonge (la baie, au-delà des 20 ans)
    const via = zones.get(s.via) ?? zoneGalerie;
    const z = { id: s.id, nom: s.nom, rect: s, groupe: new THREE.Group(), portails: [{ vers: via.id, boite: boitePorte(s.porte) }], construite: false };
    via.portails.push({ vers: s.id, boite: boitePorte(s.porte) });
    z.construire = () => {
      const matMur = kit.tm({ color: amb.mur, map: kit.texMur });
      z.groupe.add(coque(kit, s, plan.murs.filter((m) => m.salle === s.id), amb, { etoiles: amb.etoiles }));
      z.groupe.add(porte(kit, s, s.cote === 'ouest' || s.cote === 'est' ? GALERIE.hauteur : s.hauteur, matMur));
      if (s.vitre === 'nord') z.groupe.add(vitre(kit, s));
      for (const place of places) {
        const fiche = parId.get(place.id) ?? { id: place.id };
        const o = { ...fiche, ...place, couleur: COULEURS.get(place.id) ?? 0xd9d2c3 };
        const p = poserOeuvre(kit, o);
        z.groupe.add(...p.objets);
        boites.push(...p.boites);
        oeuvres.push(p.oeuvre);
      }
      for (const b of plan.bornes.filter((x) => x.salle === s.id)) {
        if (!fabriques.borne) continue;
        const borne = fabriques.borne(b);
        borne.groupe.position.set(b.position[0], 0, b.position[1]);
        borne.groupe.rotation.y = b.orientation;
        z.groupe.add(borne.groupe);
        boites.push(boiteCentree(b.position[0], b.position[1], 0.9, 0.9));
        bornes.push(borne);
      }
      if (s.id === 'nuit-info' && fabriques.carte) z.groupe.add(cartesDesEditions(s, editions(), fabriques.carte));
    };
    zones.set(s.id, z);
  }
  const construire = (z) => {
    if (z.construite) return;
    z.construite = true;
    z.construire();
    // textures dessinées de la salle (enseignes, cartes, écrans) : envoyées au GPU par la file, pas au premier rendu
    if (kit.envoyer) for (const t of texturesDessinees(z.groupe)) kit.envoyer(t);
  };
  return {
    plan,
    zones,
    boites,
    murs,
    oeuvres,
    bornes,
    construire,
    zoneDe: (x, zz) => zoneDe(x, zz, plan.places),
  };
}

// textures d'un groupe qui ont déjà leur image (canvas, image chargée), une seule fois chacune
export function texturesDessinees(groupe) {
  const vues = new Set();
  groupe.traverse((o) => {
    const mats = o.material ? [].concat(o.material) : [];
    for (const m of mats) for (const cle of ['map', 'emissiveMap']) if (m[cle]?.image) vues.add(m[cle]);
  });
  return [...vues];
}

// les 20 cartes des éditions sur les murs de la salle des 20 ans : 8 au fond, 6 sur chaque côté
// abscisses de n plaques le long du mur du fond : régulières, ou de part et d'autre de la porte qui y est percée (la baie)
export function abscissesDuFond(s, n) {
  const reparti = (a, b, k) => (k === 1 ? [(a + b) / 2] : Array.from({ length: k }, (_, i) => a + (i * (b - a)) / (k - 1)));
  const porte = s.portesFond?.[0];
  if (!porte) return reparti(s.x0 + 1.4, s.x1 - 1.4, n);
  const gauche = Math.ceil(n / 2);
  return [...reparti(s.x0 + 1.2, porte.x - porte.largeur / 2 - 0.75, gauche), ...reparti(porte.x + porte.largeur / 2 + 0.75, s.x1 - 1.2, n - gauche)];
}

export function cartesDesEditions(s, editions, carte) {
  const g = new THREE.Group();
  const parAnnee = new Map(editions.map((e) => [e.annee, e]));
  const places = [];
  for (const x of abscissesDuFond(s, 8)) places.push({ x, z: s.z0 + EPAISSEUR / 2 + 0.03, ry: 0 });
  for (let i = 0; i < 6; i++) places.push({ x: s.x0 + EPAISSEUR / 2 + 0.03, z: s.z0 + 2 + i * ((s.z1 - s.z0 - 4.5) / 5), ry: Math.PI / 2 });
  for (let i = 0; i < 6; i++) places.push({ x: s.x1 - EPAISSEUR / 2 - 0.03, z: s.z0 + 2 + i * ((s.z1 - s.z0 - 4.5) / 5), ry: -Math.PI / 2 });
  places.forEach((p, i) => {
    const annee = 2007 + i;
    const c = carte(parAnnee.get(annee) ?? { annee });
    c.position.set(p.x, 1.9, p.z);
    c.rotation.y = p.ry;
    g.add(c);
  });
  return g;
}
