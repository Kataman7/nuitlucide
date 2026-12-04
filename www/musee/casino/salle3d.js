// La salle de jeu en 3D : machines à sous, table de blackjack, tabourets, cartes et jetons.
// Budget : tout le décor immobile en un maillage, puis un maillage instancié par pièce mobile
// (rouleaux, leviers, lumières, cartes, jetons) : 9 appels de dessin, quelques milliers de
// triangles. Aucune allocation par image : les matrices et couleurs réutilisent les mêmes objets.
import * as THREE from 'three';
import { ATLAS_CARTES, ATLAS_ROULEAUX, ATLAS_TAPIS, canvasPeint, CASE_CARTE, peindreCartes, peindreRouleaux, peindreTapis, peindreTapisPoker, texteAjuste, TEINTES, uvCarte } from './atlas.js';
import { ANGLES_PLACES, assiseMachine, croupierTable, HAUTEUR_TABLE, placesPoker, placesTable, POKER, ROULEAUX, TABLE } from './disposition.js';
import { formesBuste } from './croupier3d.js';
import { atlasDe, boiteFeutre, feutreDe, geometrieDe, materiauCuit } from './objets.js';
import { boite, carteGeometrie, cylindre, fusionner, materiauAtlas, poser, rouleauGeometrie, sphere, teinter } from './fabrique.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CARTES_MAX = 44;
export const JETONS_MAX = 64;
// Les cartes et jetons sont partagés entre les tables : chacune a sa tranche des instances.
export const TRANCHES = { blackjack: { cartes: [0, 30], jetons: [0, 32] }, poker: { cartes: [30, CARTES_MAX], jetons: [32, JETONS_MAX] } };
export const TAILLE_CARTE = { l: 0.09, h: 0.126 };
// Couleurs des jetons par valeur (1, 5, 10) : ivoire, rouge, laiton.
export const COULEURS_JETONS = ['#efe6d2', '#a3243b', '#c9a45c'];
// La plaque de la salle, peinte dans la place libre de l'atlas des cartes.
export const PLAQUE = { x: 160, y: 4 * CASE_CARTE.h + 8, l: 1860, h: CASE_CARTE.h - 16, texte: 'SALLE DE JEU DES SOUVENIRS · MODÈLE 2046' };
export const PLAQUE_MACHINE = { x: 0, y: 5 * CASE_CARTE.h + 6, l: 720, h: 132, texte: 'MODÈLE 2046' };
// Les ampoules du fronton : AMPOULES petites sphères sur l'arc, avec le bandeau, un seul maillage instancié.
export const AMPOULES = 9;

const BOIS = '#3a2418';
const BORDEAUX = '#5a1f2a';
const LAITON = '#c9a45c';
const SOMBRE = '#0d0a0c';

// Une machine à sous de repli, face avant vers +z, pied en y = 0 (fenêtre des rouleaux ouverte).
export function formesMachine() {
  const R = ROULEAUX;
  const bas = R.y - 0.08;
  const haut = R.y + 0.08;
  return [
    boite(0.8, 0.78, 0.6, 0, 0.39, 0, BORDEAUX),
    boite(0.8, bas - 0.78, 0.45, 0, (bas + 0.78) / 2, -0.075, BORDEAUX),
    boite(0.8, 1.66 - haut, 0.45, 0, (haut + 1.66) / 2, -0.075, BORDEAUX),
    boite(0.09, haut - bas, 0.45, -0.355, R.y, -0.075, BORDEAUX),
    boite(0.09, haut - bas, 0.45, 0.355, R.y, -0.075, BORDEAUX),
    // fond sombre derrière les rouleaux, et les cloisons entre eux
    boite(0.62, 0.2, 0.02, 0, R.y, -0.12, SOMBRE),
    boite(0.02, haut - bas, 0.3, -0.1, R.y, -0.02, SOMBRE),
    boite(0.02, haut - bas, 0.3, 0.1, R.y, -0.02, SOMBRE),
    // cadre de laiton de la fenêtre
    boite(0.68, 0.025, 0.03, 0, haut + 0.012, 0.16, LAITON, 1.1),
    boite(0.68, 0.025, 0.03, 0, bas - 0.012, 0.16, LAITON, 1.1),
    // fronton arrondi, tablette et bouton
    fronton(),
    boite(0.84, 0.04, 0.47, 0, 1.66, -0.075, LAITON, 1.1),
    boite(0.84, 0.04, 0.62, 0, 0.78, 0, LAITON),
    boite(0.8, 0.05, 0.25, 0, 0.8, 0.27, LAITON),
    cylindre(0.035, 0.03, 0.22, 0.84, 0.3, '#c0392b', { segments: 10 }),
  ];
}

// Le fronton : un demi-cylindre de laiton couché sur la machine.
function fronton() {
  const g = new THREE.CylinderGeometry(0.4, 0.4, 0.45, 18, 1, false, -Math.PI / 2, Math.PI);
  // l'axe passe de y à z, la moitié gardée regarde vers le haut
  g.rotateX(-Math.PI / 2);
  g.translate(0, 1.66, -0.075);
  return teinter(g, BORDEAUX, 0.9);
}

// Le bandeau sous le fronton et les ampoules sur son arc (repère de la machine).
export function formesLumieres() {
  const formes = [boite(0.62, 0.05, 0.02, 0, 1.5, 0.16, '#ffffff')];
  for (let k = 0; k < AMPOULES; k += 1) {
    const a = (Math.PI * (k + 0.5)) / AMPOULES;
    formes.push(sphere(0.022, -Math.cos(a) * 0.37, 1.66 + Math.sin(a) * 0.37, 0.16, '#ffffff', { segments: 8 }));
  }
  return formes;
}

// Le levier : tige et pommeau, pivot à l'origine (sa base), il s'abaisse autour de x.
export function formesLevier() {
  return [cylindre(0.018, 0.4, 0, 0.2, 0, LAITON, { segments: 8 }), sphere(0.05, 0, 0.42, 0, '#c0392b', { segments: 10 })];
}
export const PIVOT_LEVIER = { x: 0.44, y: 1.0, z: 0 };

export function formesTabouret() {
  return [cylindre(0.2, 0.08, 0, 0.72, 0, BORDEAUX, { segments: 14 }), cylindre(0.03, 0.68, 0, 0.34, 0, LAITON, { segments: 6 }), cylindre(0.22, 0.03, 0, 0.015, 0, LAITON, { segments: 14 })];
}

// La table demi-lune : pied, ceinture de bois et rail rembourré (le feutre est un maillage à part).
export function formesTable() {
  const r = TABLE.rayon;
  // demi-cylindre tourné vers les joueurs (+z) ; ouvert, c'est un rail qui laisse voir le feutre
  const demi = (rayon, h, y, hex, ouvert = false) => {
    const g = new THREE.CylinderGeometry(rayon, rayon, h, 24, 1, ouvert, -Math.PI / 2, Math.PI);
    g.translate(0, y, TABLE.centreZ);
    return teinter(g, hex);
  };
  return [
    demi(r + 0.08, 0.1, HAUTEUR_TABLE - 0.06, BOIS),
    demi(r + 0.12, 0.05, HAUTEUR_TABLE + 0.015, '#2a1a12', true),
    boite(2 * r + 0.16, 0.1, 0.12, 0, HAUTEUR_TABLE - 0.06, TABLE.centreZ - 0.02, BOIS),
    cylindre(0.08, HAUTEUR_TABLE - 0.1, 0, (HAUTEUR_TABLE - 0.1) / 2, TABLE.centreZ + 0.4, SOMBRE, { segments: 8 }),
    cylindre(0.4, 0.04, 0, 0.02, TABLE.centreZ + 0.4, SOMBRE, { segments: 16 }),
  ];
}

// Le feutre : demi-disque à plat, l'arc vers les joueurs (+z), UV calées sur la peinture du tapis.
export function feutreGeometrie() {
  const r = TABLE.rayon;
  const g = new THREE.CircleGeometry(r, 32, Math.PI, Math.PI);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, (pos.getX(i) / r + 1) / 2, 0.5 + 0.5 * (1 - pos.getZ(i) / r));
  }
  g.translate(0, HAUTEUR_TABLE + 0.001, TABLE.centreZ);
  return g;
}

// La lampe suspendue au-dessus d'une table de jeu : fil, abat-jour vert bordé de laiton, ampoule qui luit.
export const HAUTEUR_LAMPE = 2.35;
export function formesLampe(hauteurPlafond = 6) {
  const fil = hauteurPlafond - HAUTEUR_LAMPE - 0.2;
  return [
    cylindre(0.008, fil, 0, HAUTEUR_LAMPE + 0.2 + fil / 2, 0, SOMBRE, { segments: 5 }),
    cylindre(0.42, 0.2, 0, HAUTEUR_LAMPE + 0.1, 0, '#1e4a35', { haut: 0.12, segments: 20 }),
    cylindre(0.43, 0.025, 0, HAUTEUR_LAMPE + 0.005, 0, LAITON, { segments: 20, eclat: 1.1 }),
    sphere(0.07, 0, HAUTEUR_LAMPE + 0.02, 0, '#fff1dc', { segments: 10, eclat: 1.8 }),
  ];
}
// Le sabot du croupier : la boîte d'où sortent les cartes, bordeaux à coin de laiton.
export function formesSabot() {
  return [boite(0.16, 0.09, 0.2, 0, HAUTEUR_TABLE + 0.045, 0, BORDEAUX), boite(0.17, 0.02, 0.05, 0, HAUTEUR_TABLE + 0.08, 0.085, LAITON, 1.1)];
}

// La table de poker ovale : ceinture de bois, pied ; le feutre (ovale) a ses UV dans le bas du tapis.
export function formesTablePoker() {
  const ovale = (k, h, y, hex, ouvert = false) => {
    const g = new THREE.CylinderGeometry(1, 1, h, 32, 1, ouvert);
    g.scale(POKER.a + k, 1, POKER.b + k);
    g.translate(0, y, 0);
    return teinter(g, hex);
  };
  return [ovale(0.1, 0.1, HAUTEUR_TABLE - 0.06, BOIS), ovale(0.14, 0.05, HAUTEUR_TABLE + 0.012, '#2a1a12', true), cylindre(0.1, HAUTEUR_TABLE - 0.1, 0, (HAUTEUR_TABLE - 0.1) / 2, 0, SOMBRE, { segments: 8 }), cylindre(0.45, 0.04, 0, 0.02, 0, SOMBRE, { segments: 16 })];
}
export function feutrePokerGeometrie() {
  const g = new THREE.CircleGeometry(1, 40);
  g.rotateX(-Math.PI / 2);
  g.scale(POKER.a, 1, POKER.b);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) uv.setXY(i, (pos.getX(i) / POKER.a + 1) / 2, 0.25 * (1 - pos.getZ(i) / POKER.b));
  g.translate(0, HAUTEUR_TABLE + 0.001, 0);
  return g;
}
// Les trois automates joueurs : chapeau et ruban de chacun.
export const TENUES_AUTOMATES = [{ chapeau: '#7a1f2b', ruban: '#c9a45c' }, { chapeau: '#c9a45c', ruban: '#1b1a24' }, { chapeau: '#1f3d5a', ruban: '#ece3d3' }];

// Crée le canvas du navigateur (ou celui fourni par les tests).
const canvasDoc = (doc) => (l, h) => Object.assign(doc.createElement('canvas'), { width: l, height: h });

// Les trois toiles peintes du casino. Chacune prend quelques millisecondes : le module les peint une
// par tâche (entre deux images) avant de construire la salle.
export const toileRouleaux = (creerCanvas, bandes, salles) => canvasPeint(creerCanvas, ATLAS_ROULEAUX, (g) => peindreRouleaux(g, bandes, salles));
export const toileTapis = (creerCanvas) =>
  canvasPeint(creerCanvas, ATLAS_TAPIS, (g) => {
    peindreTapis(g, ANGLES_PLACES);
    peindreTapisPoker(g);
  });
export const toileCartes = (creerCanvas) =>
  canvasPeint(creerCanvas, ATLAS_CARTES, (g) => {
    peindreCartes(g);
    g.fillStyle = TEINTES.bordeaux;
    g.fillRect(PLAQUE.x, PLAQUE.y, PLAQUE.l, PLAQUE.h);
    g.fillStyle = TEINTES.lampe;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    texteAjuste(g, PLAQUE.texte, PLAQUE.x + PLAQUE.l / 2, PLAQUE.y + PLAQUE.h / 2, PLAQUE.l - 60, 96, 760);
    g.fillStyle = TEINTES.laiton;
    g.fillRect(PLAQUE_MACHINE.x, PLAQUE_MACHINE.y, PLAQUE_MACHINE.l, PLAQUE_MACHINE.h);
    g.fillStyle = TEINTES.encre;
    texteAjuste(g, PLAQUE_MACHINE.texte, PLAQUE_MACHINE.x + PLAQUE_MACHINE.l / 2, PLAQUE_MACHINE.y + PLAQUE_MACHINE.h / 2, PLAQUE_MACHINE.l - 40, 96, 760);
  });

export function creerSalle({ disposition, salles = [], bandes, doc = globalThis.document, creerCanvas = canvasDoc(doc), toiles = {}, avecDecor = true } = {}) {
  const racine = new THREE.Group();
  racine.name = 'casino';
  const { machines, tables } = disposition;

  // ---- décor immobile, fusionné : les formes de repli. Quand les objets de l'atelier sont attendus, il n'est
  // construit qu'en cas d'échec (construireDecor) : 50 ms de calcul en moins au montage.
  const decor = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  decor.name = 'casino-decor';
  decor.matrixAutoUpdate = false;
  racine.add(decor);
  function construireDecor() {
    if (decor.geometry.attributes.position) return false;
  const formes = [];
  for (const m of machines) {
    for (const f of formesMachine()) formes.push(poser(f, m.x, m.z));
    const a = assiseMachine(m);
    for (const f of formesTabouret()) formes.push(poser(f, a.tabouret.x, a.tabouret.z));
  }
  for (const t of tables) {
    for (const f of formesTable()) formes.push(poser(f, t.x, t.z));
    for (const p of placesTable(t)) for (const f of formesTabouret()) formes.push(poser(f, p.tabouret.x, p.tabouret.z));
  }
  if (disposition.poker) {
    const t = disposition.poker;
    for (const f of formesTablePoker()) formes.push(poser(f, t.x, t.z));
    placesPoker(t).forEach((p, i) => {
      for (const f of formesTabouret()) formes.push(poser(f, p.tabouret.x, p.tabouret.z));
      // les automates assis aux places 2 à 4, tournés vers le centre de la table
      if (i > 0) for (const f of formesBuste(TENUES_AUTOMATES[i - 1])) formes.push(poser(f, p.tabouret.x, p.tabouret.z, p.angle + Math.PI, -0.12));
    });
  }
  decor.geometry.dispose();
  decor.geometry = fusionner(formes);
  decor.visible = true;
  return true;
  }
  if (avecDecor) construireDecor();

  // ---- lampes au-dessus des tables et sabot du croupier : ils restent avec les objets de l'atelier
  const accessoires = [];
  for (const t of tables) {
    for (const f of formesLampe()) accessoires.push(poser(f, t.x, t.z + TABLE.centreZ + 0.4));
    const s = croupierTable(t).sabot;
    for (const f of formesSabot()) accessoires.push(poser(f, s.x, s.z));
  }
  if (disposition.poker) for (const f of formesLampe()) accessoires.push(poser(f, disposition.poker.x, disposition.poker.z));
  const lampes = new THREE.Mesh(fusionner(accessoires), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  lampes.name = 'casino-lampes';
  lampes.matrixAutoUpdate = false;
  racine.add(lampes);

  // ---- rouleaux : une texture pour les trois, un maillage instancié par rouleau (une instance par machine)
  const texRouleaux = new THREE.CanvasTexture(toiles.rouleaux ?? toileRouleaux(creerCanvas, bandes, salles));
  texRouleaux.colorSpace = THREE.SRGBColorSpace;
  texRouleaux.anisotropy = 4;
  const matRouleaux = new THREE.MeshBasicMaterial({ map: texRouleaux });
  // où sont les rouleaux et le pivot du levier : ceux des formes de repli, puis ceux de la machine de l'atelier
  const R = { x: [...ROULEAUX.x], y: ROULEAUX.y, z: ROULEAUX.z, rayon: ROULEAUX.rayon, largeur: ROULEAUX.largeur };
  const pivot = { ...PIVOT_LEVIER };
  let rouleaux = [0, 1, 2].map((col) => {
    const im = new THREE.InstancedMesh(rouleauGeometrie(ROULEAUX.rayon, ROULEAUX.largeur, col), matRouleaux, machines.length);
    im.name = `casino-rouleau-${col + 1}`;
    racine.add(im);
    return im;
  });

  // ---- leviers et bandeaux lumineux
  let leviers = new THREE.InstancedMesh(fusionner(formesLevier()), new THREE.MeshBasicMaterial({ vertexColors: true }), machines.length);
  leviers.name = 'casino-leviers';
  racine.add(leviers);
  let lumieres = new THREE.InstancedMesh(fusionner(formesLumieres()), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), machines.length);
  lumieres.name = 'casino-lumieres';
  racine.add(lumieres);

  // ---- tapis des tables : une texture (blackjack en haut, poker en bas), un seul maillage
  const texTapis = new THREE.CanvasTexture(toiles.tapis ?? toileTapis(creerCanvas));
  texTapis.colorSpace = THREE.SRGBColorSpace;
  const geosFeutre = tables.map((t) => feutreGeometrie().translate(t.x, 0, t.z));
  if (disposition.poker) geosFeutre.push(feutrePokerGeometrie().translate(disposition.poker.x, 0, disposition.poker.z));
  const feutre = new THREE.Mesh(fusionner(geosFeutre), new THREE.MeshBasicMaterial({ map: texTapis }));
  feutre.name = 'casino-feutre';
  racine.add(feutre);
  const feutres = [feutre];

  // ---- cartes (et la plaque de la salle, peinte dans l'atlas des cartes)
  const texCartes = new THREE.CanvasTexture(toiles.cartes ?? toileCartes(creerCanvas));
  texCartes.colorSpace = THREE.SRGBColorSpace;
  texCartes.anisotropy = 8;
  // après les cartes : la plaque de la salle, puis une plaque par machine
  const instancesCartes = CARTES_MAX + 1 + machines.length;
  const cartesGeo = carteGeometrie(TAILLE_CARTE.l, TAILLE_CARTE.h, instancesCartes);
  const cartes = new THREE.InstancedMesh(cartesGeo, materiauAtlas(texCartes), instancesCartes);
  cartes.name = 'casino-cartes';
  cartes.frustumCulled = false;
  racine.add(cartes);

  // ---- jetons
  const jetonGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.007, 12);
  const jetons = new THREE.InstancedMesh(jetonGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), JETONS_MAX);
  jetons.name = 'casino-jetons';
  jetons.frustumCulled = false;
  racine.add(jetons);

  // ---- outils de pose, réutilisés à chaque image
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const un = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const coul = new THREE.Color();
  const LAMPE = new THREE.Color(TEINTES.lampe);
  const TEINTES_JETONS = COULEURS_JETONS.map((c) => new THREE.Color(c));
  const uvBuf = cartesGeo.attributes.aCase;

  // les derniers angles posés : un rouleau ou un levier remplacé reprend sa pose
  const angles = machines.map(() => [0, 0, 0]);
  const anglesLevier = machines.map(() => 0);
  const eclats = machines.map(() => 0);
  function poserRouleau(i, r, angle) {
    const m = machines[i];
    angles[i][r] = angle;
    e.set(angle, 0, 0);
    q.setFromEuler(e);
    v.set(m.x + R.x[r], R.y, m.z + R.z);
    m4.compose(v, q, un);
    rouleaux[r].setMatrixAt(i, m4);
    rouleaux[r].instanceMatrix.needsUpdate = true;
  }
  function poserLevier(i, angle) {
    const m = machines[i];
    anglesLevier[i] = angle;
    e.set(angle, 0, 0);
    q.setFromEuler(e);
    v.set(m.x + pivot.x, pivot.y, m.z + pivot.z);
    m4.compose(v, q, un);
    leviers.setMatrixAt(i, m4);
    leviers.instanceMatrix.needsUpdate = true;
  }
  // éclat : 0 (éteint) à 1 (jackpot) ; teinte chaude de la lampe
  function eclairer(i, eclat) {
    eclats[i] = eclat;
    coul.copy(LAMPE).multiplyScalar(0.35 + 0.9 * eclat);
    lumieres.setColorAt(i, coul);
    if (lumieres.instanceColor) lumieres.instanceColor.needsUpdate = true;
  }
  machines.forEach((m, i) => {
    for (let r = 0; r < 3; r += 1) poserRouleau(i, r, 0);
    poserLevier(i, 0);
    m4.makeTranslation(m.x, 0, m.z);
    lumieres.setMatrixAt(i, m4);
    eclairer(i, 0);
  });

  // la plaque : la dernière instance de cartes, debout au fond de la salle
  const plaque = CARTES_MAX;
  {
    const l = 3.6;
    const h = (l * PLAQUE.h) / PLAQUE.l;
    e.set(Math.PI / 2, 0, 0);
    q.setFromEuler(e);
    v.set(0, 3.2, -disposition.profondeur / 2 + 0.06);
    m4.compose(v, q, new THREE.Vector3(l / TAILLE_CARTE.l, 1, h / TAILLE_CARTE.h));
    cartes.setMatrixAt(plaque, m4);
    uvBuf.setXYZW(plaque, PLAQUE.x / ATLAS_CARTES.l, 1 - (PLAQUE.y + PLAQUE.h) / ATLAS_CARTES.h, PLAQUE.l / ATLAS_CARTES.l, PLAQUE.h / ATLAS_CARTES.h);
  }
  // les plaques des machines, sur la face du fronton
  machines.forEach((m, i) => {
    const l = 0.34;
    e.set(Math.PI / 2, 0, 0);
    q.setFromEuler(e);
    v.set(m.x, 1.76, m.z + 0.153);
    m4.compose(v, q, new THREE.Vector3(l / TAILLE_CARTE.l, 1, (l * PLAQUE_MACHINE.h) / PLAQUE_MACHINE.l / TAILLE_CARTE.h));
    cartes.setMatrixAt(plaque + 1 + i, m4);
    uvBuf.setXYZW(plaque + 1 + i, PLAQUE_MACHINE.x / ATLAS_CARTES.l, 1 - (PLAQUE_MACHINE.y + PLAQUE_MACHINE.h) / ATLAS_CARTES.h, PLAQUE_MACHINE.l / ATLAS_CARTES.l, PLAQUE_MACHINE.h / ATLAS_CARTES.h);
  });
  for (let k = 0; k < CARTES_MAX; k += 1) cartes.setMatrixAt(k, zero);
  for (let k = 0; k < JETONS_MAX; k += 1) jetons.setMatrixAt(k, zero);
  uvBuf.needsUpdate = true;

  // Pose les cartes de la tranche [debut, fin[ : liste de { carte (0-51, ou null = dos), x, y, z, rot }.
  function poserCartes(liste, debut = 0, fin = CARTES_MAX) {
    const n = Math.min(liste.length, fin - debut);
    for (let k = debut; k < fin; k += 1) {
      if (k - debut >= n) {
        cartes.setMatrixAt(k, zero);
        continue;
      }
      const c = liste[k - debut];
      e.set(0, c.rot ?? 0, 0);
      q.setFromEuler(e);
      v.set(c.x, c.y ?? HAUTEUR_TABLE + 0.002, c.z);
      m4.compose(v, q, un);
      cartes.setMatrixAt(k, m4);
      const uv = uvCarte(c.carte);
      uvBuf.setXYZW(k, uv.u, uv.v, uv.su, uv.sv);
    }
    cartes.instanceMatrix.needsUpdate = true;
    uvBuf.needsUpdate = true;
  }

  // Pose les piles de jetons dans la tranche [debut, fin[ : liste de { x, z, n, valeur (0, 1, 2) }.
  function poserJetons(piles, debut = 0, fin = JETONS_MAX) {
    let k = debut;
    for (const p of piles) {
      for (let i = 0; i < p.n && k < fin; i += 1, k += 1) {
        m4.makeTranslation(p.x, HAUTEUR_TABLE + 0.004 + i * 0.0072, p.z);
        if (p.echelle) m4.scale(v.set(p.echelle, 1, p.echelle));
        jetons.setMatrixAt(k, m4);
        jetons.setColorAt(k, TEINTES_JETONS[p.valeur ?? 0]);
      }
    }
    for (; k < fin; k += 1) jetons.setMatrixAt(k, zero);
    jetons.instanceMatrix.needsUpdate = true;
    if (jetons.instanceColor) jetons.instanceColor.needsUpdate = true;
  }
  // la couleur par instance existe dès la création : la compilation anticipée couvre la bonne variante
  jetons.setColorAt(0, TEINTES_JETONS[0]);
  poserJetons([]);

  // Les objets de l'atelier : construits à part (rien n'est encore affiché), puis activer() les échange
  // avec les formes de repli une fois leurs programmes compilés. Rend null s'il manque l'essentiel.
  // souffle() rend la main au navigateur entre deux pièces : la préparation ne fige jamais une image entière.
  async function adopterObjets(objets, souffle = async () => {}) {
    const atlas = atlasDe(Object.values(objets).filter(Boolean));
    if (!atlas || !objets.machine) return null;
    const mat = materiauCuit(atlas);
    const groupe = new THREE.Group();
    groupe.name = 'casino-objets';
    const statiques = [];
    const placer = (g, x, z, angle = 0) => {
      const c = g.clone();
      if (angle) c.rotateY(angle);
      return c.translate(x, 0, z);
    };
    // machines : corps et bouton fusionnés ; levier et rouleaux restent mobiles
    const corps = geometrieDe(objets.machine, null, objets.machine, ['levier']);
    for (const m of machines) statiques.push(placer(corps, m.x, m.z));
    const noeudLevier = objets.machine.getObjectByName('levier');
    const fenetres = [1, 2, 3].map((k) => objets.machine.getObjectByName(`fenetre_${k}`));
    const nouveauxR = fenetres.every(Boolean)
      ? { x: fenetres.map((f) => f.position.x), y: fenetres[0].position.y, z: fenetres[0].position.z - 0.015, rayon: 0.1, largeur: 0.14 }
      : { ...R };
    const nouveauxRouleaux = [0, 1, 2].map((col) => {
      const im = new THREE.InstancedMesh(rouleauGeometrie(nouveauxR.rayon, nouveauxR.largeur, col), matRouleaux, machines.length);
      im.name = `casino-rouleau-${col + 1}`;
      return im;
    });
    const nouveauLevier = noeudLevier ? new THREE.InstancedMesh(geometrieDe(objets.machine, 'levier', noeudLevier), mat, machines.length) : null;
    if (nouveauLevier) nouveauLevier.name = 'casino-leviers';
    // le panneau du jackpot, sur le fronton au-dessus des fenêtres
    const bandeau = new THREE.BoxGeometry(0.4, 0.09, 0.01).translate(0, 1.56, 0.232);
    const nouvellesLumieres = new THREE.InstancedMesh(bandeau, lumieres.material, machines.length);
    nouvellesLumieres.name = 'casino-lumieres';
    // tables : calées sur la disposition (corde du blackjack, centre du poker), feutre peint par le casino
    const feutresGLB = [];
    if (objets.table_blackjack) {
      const b = boiteFeutre(objets.table_blackjack);
      const dz = b ? TABLE.centreZ - b.min.z : 0;
      await souffle();
    const g = geometrieDe(objets.table_blackjack);
      const f = feutreDe(objets.table_blackjack, 'blackjack');
      for (const t of tables) {
        statiques.push(placer(g, t.x, t.z + dz));
        if (f) feutresGLB.push(placer(f, t.x, t.z + dz));
      }
    }
    await souffle();
    if (objets.table_poker && disposition.poker) {
      const b = boiteFeutre(objets.table_poker);
      const c = b ? b.getCenter(new THREE.Vector3()) : new THREE.Vector3();
      const t = disposition.poker;
      statiques.push(placer(geometrieDe(objets.table_poker), t.x - c.x, t.z - c.z));
      const f = feutreDe(objets.table_poker, 'poker');
      if (f) feutresGLB.push(placer(f, t.x - c.x, t.z - c.z));
    }
    // tabourets : machines, places du blackjack, place du visiteur au poker (les automates sont debout)
    await souffle();
    if (objets.tabouret) {
      const g = geometrieDe(objets.tabouret);
      const sieges = [...machines.map((m) => assiseMachine(m).tabouret), ...tables.flatMap((t) => placesTable(t).map((p) => p.tabouret))];
      if (disposition.poker) sieges.push(placesPoker(disposition.poker)[0].tabouret);
      for (const p of sieges) statiques.push(placer(g, p.x, p.z));
    }
    // les automates du poker : le croupier de l'atelier, debout, tourné vers la table
    await souffle();
    if (objets.croupier && disposition.poker) {
      const g = geometrieDe(objets.croupier);
      for (const p of placesPoker(disposition.poker).slice(1)) statiques.push(placer(g, p.tabouret.x, p.tabouret.z, p.angle + Math.PI));
    }
    await souffle();
    const decorObjets = new THREE.Mesh(mergeGeometries(statiques, false), mat);
    decorObjets.name = 'casino-objets-decor';
    decorObjets.matrixAutoUpdate = false;
    const feutreObjets = feutresGLB.length ? new THREE.Mesh(mergeGeometries(feutresGLB, false), feutre.material) : null;
    for (const o of [decorObjets, feutreObjets, ...nouveauxRouleaux, nouveauLevier, nouvellesLumieres]) if (o) groupe.add(o);
    for (const g of [corps, ...statiques, ...feutresGLB]) g.dispose();
    return {
      groupe,
      // l'échange : les formes de repli sortent, les objets entrent, chaque pièce mobile reprend sa pose
      activer() {
        decor.visible = false;
        if (feutreObjets) feutre.visible = false;
        for (const im of rouleaux) {
          racine.remove(im);
          im.geometry.dispose();
        }
        racine.remove(lumieres);
        lumieres.geometry.dispose();
        Object.assign(R, nouveauxR);
        rouleaux = nouveauxRouleaux;
        lumieres = nouvellesLumieres;
        if (nouveauLevier) {
          racine.remove(leviers);
          leviers = nouveauLevier;
          Object.assign(pivot, { x: noeudLevier.position.x, y: noeudLevier.position.y, z: noeudLevier.position.z });
        }
        racine.add(groupe);
        machines.forEach((m, i) => {
          for (let r = 0; r < 3; r += 1) poserRouleau(i, r, angles[i][r]);
          poserLevier(i, anglesLevier[i]);
          m4.makeTranslation(m.x, 0, m.z);
          lumieres.setMatrixAt(i, m4);
          eclairer(i, eclats[i]);
          // la machine de l'atelier a sa propre plaque « Modèle 2046 »
          cartes.setMatrixAt(plaque + 1 + i, zero);
        });
        cartes.instanceMatrix.needsUpdate = true;
        return true;
      },
    };
  }

  const textures = [texRouleaux, texTapis, texCartes];
  return {
    racine,
    decor,
    cartes,
    jetons,
    feutres,
    textures,
    adopterObjets,
    construireDecor,
    get rouleaux() {
      return rouleaux;
    },
    get leviers() {
      return leviers;
    },
    get lumieres() {
      return lumieres;
    },
    poserRouleau,
    poserLevier,
    eclairer,
    poserCartes,
    poserJetons,
    croupiers: tables.map(croupierTable),
    places: tables.map(placesTable),
    placesPoker: disposition.poker ? placesPoker(disposition.poker) : [],
    appelsDeDessin: 1 + 1 + 3 + 2 + 1 + 2,
    jeter() {
      racine.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      for (const t of textures) t.dispose();
    },
  };
}
