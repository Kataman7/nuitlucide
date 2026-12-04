// Le hall de l'oubli et la salle de l'Espace : plan, matières, socles et œuvres de démonstration.
// Aucune lumière three : tout est éclairé par la lampe (torche.js), une ambiance bleutée faible et des émissifs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boiteCentree, boiteDuMur } from './collisions.js';
import { hachage, installerTorche } from './torche.js';

export const PLAN = {
  epaisseur: 0.3,
  salles: [
    { id: 'hall', nom: "Hall de l'oubli", x0: -7, x1: 7, z0: -9, z1: 9, hauteur: 6.5, mur: 0x8a8174, sol: 0xb3a690 },
  ],
  murs: [
    { salle: 'hall', x0: -7, z0: 9, x1: 7, z1: 9 },
    // murs latéraux du hall : trois arches chacun (galerie noire au centre, tableaux au fond des niches)
    { salle: 'hall', x0: -7, z0: -9, x1: -7, z1: 9, arches: [{ z: -5, tableau: 3 }, { z: 0, galerie: true }, { z: 5, tableau: 8 }] },
    { salle: 'hall', x0: 7, z0: -9, x1: 7, z1: 9, arches: [{ z: -5, tableau: 5 }, { z: 0, galerie: true }, { z: 5, tableau: 11 }] },
    { salle: 'hall', x0: -7, z0: -9, x1: -1.6, z1: -9 },
    { salle: 'hall', x0: 1.6, z0: -9, x1: 7, z1: -9 },
  ],
  porte: { x: 0, z: -9, largeur: 3.2, hauteur: 3.6 },
  depart: { x: 0, z: 7.2, yaw: 0 },
};

// œuvres exposées : ids, textes, auteurs et inventaires repris de src/data/oeuvres.json (et remis à jour
// au chargement par /api/musee) ; forme, couleur et place sont propres à la 3D
export const OEUVRES = [
  {
    id: 'tuile-mer-2034',
    inventaire: 'NL-2034-004',
    salle: 'hall',
    type: 'futur',
    annee: 2034,
    titre: 'La tuile qui boit la mer',
    qui: 'Un atelier de céramistes et d’hydrologues, Dakar et Marseille',
    lieu: 'Rufisque, Sénégal',
    resume: 'Posée au soleil, elle rend un verre d’eau douce par heure, et un peu de sel pour la soupe.',
    forme: 'visuel',
    visuel: '/assets/futur-tuile-dessalement-800.webp',
    couleur: 0xc9744a,
    x: 0,
    z: 2.2,
  },
  {
    id: 'atelier-vaccins-2031',
    inventaire: 'NL-2031-001',
    salle: 'hall',
    type: 'futur',
    annee: 2031,
    titre: 'L’atelier à vaccins de quartier',
    qui: 'Un réseau de onze laboratoires publics, du Cap à Dakar',
    lieu: 'Le Cap, Afrique du Sud',
    resume: 'Une séquence reçue le lundi, des doses prêtes le vendredi, à deux rues de l’hôpital.',
    forme: 'helice',
    couleur: 0xc77ddc,
    x: -3.4,
    z: -3,
  },
  {
    id: 'courbe-redescend-2033',
    inventaire: 'NL-2033-003',
    salle: 'hall',
    type: 'futur',
    annee: 2033,
    titre: 'La courbe qui redescend',
    qui: 'Les statisticiens du bilan mondial du climat, dans presque tous les pays',
    lieu: 'Bonn, Allemagne',
    resume: 'Pendant deux siècles, elle n’avait fait que monter. Ce matin-là, le graphique du bilan mondial pointait vers le bas.',
    forme: 'accord',
    couleur: 0xe6dcc4,
    x: 3.4,
    z: -3,
  },
  {
    id: 'film-trou-noir-2036',
    inventaire: 'NL-2036-005',
    salle: 'espace',
    type: 'futur',
    annee: 2036,
    titre: 'Le premier film d’un trou noir',
    qui: 'Une collaboration de radiotélescopes sur Terre et en orbite',
    lieu: 'De la Terre à l’orbite basse',
    resume: 'La première image était fixe. Celle-ci bouge : on y voit la matière tourner autour du trou noir de notre galaxie.',
    forme: 'anneau',
    couleur: 0xff8a3d,
    x: 0,
    z: -19.5,
  },
  {
    id: 'ciel-autre-terre-2045',
    inventaire: 'NL-2045-023',
    salle: 'espace',
    type: 'futur',
    annee: 2045,
    titre: 'Le premier ciel d’une autre Terre',
    qui: 'Les astronomes d’un grand télescope spatial international',
    lieu: 'Point de Lagrange L2, à 1,5 million de kilomètres de la Terre',
    resume: 'Une planète de la taille de la Terre, à la bonne distance de son étoile, et dans sa lumière, de la vapeur d’eau.',
    forme: 'hexagones',
    couleur: 0xe9c25a,
    x: -3.4,
    z: -14,
  },
  {
    id: 'potager-lunaire-2039',
    inventaire: 'NL-2039-006',
    salle: 'espace',
    type: 'futur',
    annee: 2039,
    titre: 'Le premier potager de la Lune',
    qui: 'Les agronomes de la base du pôle Sud lunaire, avec des écoles de douze pays',
    lieu: 'Bord du cratère Shackleton, pôle Sud de la Lune',
    resume: 'Une laitue a poussé dans de la poussière de Lune. Elle avait un goût de fer, et personne ne s’en est plaint.',
    forme: 'potager',
    couleur: 0x7fb069,
    x: 3.4,
    z: -14,
  },
];

export const HAUTEUR_SOCLE = 1.05;
// une œuvre suspendue (support « suspendu ») flotte au-dessus des têtes, tenue par un câble au plafond
export const HAUTEUR_SUSPENDU = 2.35;
const LONGUEUR_CABLE = 3;
// hauteur du centre d'un tableau accroché
export const HAUTEUR_TABLEAU = 2.05;
// petites œuvres exposées sous vitrine
const VITRINES = new Set(['bocal', 'helice', 'potager']);

// ------------------------------------------------------------------ textures dessinées (canvas 2D)
export function toile(largeur, hauteur, dessiner, doc = globalThis.document) {
  const c = doc?.createElement?.('canvas');
  const ctx = c?.getContext?.('2d');
  if (!ctx) return null;
  c.width = largeur;
  c.height = hauteur;
  dessiner(ctx, largeur, hauteur);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const teinte = (base, ecart, n) => {
  const c = new THREE.Color(base);
  const k = 1 + (hachage(n) - 0.5) * ecart;
  return `#${c.multiplyScalar(k).getHexString()}`;
};

export function dessinerDalles(ctx, l, h, base = 0x8a8276) {
  const n = 4;
  const p = l / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      ctx.fillStyle = teinte(base, 0.16, i * 17 + j * 31);
      ctx.fillRect(i * p, j * p, p, p);
      // veines douces
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const y0 = j * p + hachage(i * 7 + j) * p;
      ctx.moveTo(i * p, y0);
      ctx.bezierCurveTo(i * p + p * 0.3, y0 + p * 0.2, i * p + p * 0.6, y0 - p * 0.25, i * p + p, y0 + p * 0.1);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(10,8,6,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * p, 0);
    ctx.lineTo(i * p, h);
    ctx.moveTo(0, i * p);
    ctx.lineTo(l, i * p);
    ctx.stroke();
  }
}

// mur : plinthe, lambris jusqu'à 1,1 m, cimaise, enduit plus sombre vers le haut (texture verticale)
export function dessinerMur(ctx, l, h, hauteurMur = 6.5) {
  const y = (m) => h - (m / hauteurMur) * h;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#9a9a9a');
  g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, l, h);
  ctx.fillStyle = '#8a6a4a';
  ctx.fillRect(0, y(1.1), l, y(0) - y(1.1));
  ctx.fillStyle = '#c9a35b';
  ctx.fillRect(0, y(1.16), l, y(1.1) - y(1.16));
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(0, y(0.16), l, y(0) - y(0.16));
}

export function dessinerTableau(ctx, l, h, graine = 1) {
  const a = hachage(graine) * 360;
  const g = ctx.createLinearGradient(0, 0, l, h);
  g.addColorStop(0, `hsl(${a}, 55%, 22%)`);
  g.addColorStop(0.6, `hsl(${(a + 40) % 360}, 60%, 45%)`);
  g.addColorStop(1, `hsl(${(a + 80) % 360}, 70%, 70%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, l, h);
  for (let i = 0; i < 14; i++) {
    const r = 10 + hachage(graine * 13 + i) * l * 0.18;
    ctx.fillStyle = `hsla(${(a + hachage(i + graine) * 160) % 360}, 75%, ${45 + hachage(i * 3) * 35}%, 0.55)`;
    ctx.beginPath();
    ctx.arc(hachage(graine + i * 5) * l, hachage(graine + i * 9) * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,240,210,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.7);
  for (let x = 0; x <= l; x += l / 12) ctx.lineTo(x, h * (0.62 + 0.1 * Math.sin(x * 0.03 + graine)));
  ctx.stroke();
}

export function dessinerEtoiles(ctx, l, h) {
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, l, h);
  for (let i = 0; i < 900; i++) {
    const r = hachage(i * 2.1) ** 6 * 2.2 + 0.4;
    ctx.fillStyle = `rgba(${200 + hachage(i) * 55},${210 + hachage(i + 1) * 45},255,${0.35 + hachage(i * 5) * 0.65})`;
    ctx.beginPath();
    ctx.arc(hachage(i * 7.3) * l, hachage(i * 3.7) * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// la verrière du hall : un vrai trou dans le plafond, au fond d'un puits ; derrière le verre, le ciel de la station
export const VERRIERE = { x: 0, z: 0.5, largeur: 5, profondeur: 7, puits: 1.2 };

// le verre de la verrière : des carreaux presque transparents, des meneaux sombres et opaques
export function dessinerVerre(ctx, l, h) {
  ctx.clearRect(0, 0, l, h);
  ctx.fillStyle = 'rgba(159, 182, 232, 0.1)';
  ctx.fillRect(0, 0, l, h);
  ctx.fillStyle = '#1a1f2c';
  const n = 6;
  for (let i = 0; i <= n; i++) {
    ctx.fillRect((i * l) / n - 3, 0, 6, h);
    ctx.fillRect(0, (i * h) / n - 3, l, 6);
  }
}

// plafond d'une salle (L × P, centré) percé de trous rectangulaires, chacun avec les quatre parois de son puits
export function plafondPerce(L, P, trous) {
  const forme = new THREE.Shape([new THREE.Vector2(-L / 2, -P / 2), new THREE.Vector2(L / 2, -P / 2), new THREE.Vector2(L / 2, P / 2), new THREE.Vector2(-L / 2, P / 2)]);
  const parties = [];
  for (const trou of Array.isArray(trous) ? trous : [trous]) {
    const [x0, x1, z0, z1] = [trou.x - trou.largeur / 2, trou.x + trou.largeur / 2, trou.z - trou.profondeur / 2, trou.z + trou.profondeur / 2];
    forme.holes.push(new THREE.Path([new THREE.Vector2(x0, z0), new THREE.Vector2(x0, z1), new THREE.Vector2(x1, z1), new THREE.Vector2(x1, z0)]));
    const h = trou.puits;
    // parois tournées vers l'intérieur du puits
    parties.push(
      new THREE.PlaneGeometry(trou.largeur, h).translate(trou.x, h / 2, z0),
      new THREE.PlaneGeometry(trou.largeur, h).rotateY(Math.PI).translate(trou.x, h / 2, z1),
      new THREE.PlaneGeometry(trou.profondeur, h).rotateY(Math.PI / 2).translate(x0, h / 2, trou.z),
      new THREE.PlaneGeometry(trou.profondeur, h).rotateY(-Math.PI / 2).translate(x1, h / 2, trou.z),
    );
  }
  parties.unshift(new THREE.ShapeGeometry(forme).rotateX(Math.PI / 2));
  for (const g of parties) g.deleteAttribute('uv');
  return mergeGeometries(parties.map((g) => g.toNonIndexed()));
}

// le verre d'une verrière, au fond de son puits (ouvert sur le ciel de la station)
export function verreDeVerriere(tm, doc = globalThis.document) {
  const tex = toile(256, 256, (c, l, h) => dessinerVerre(c, l, h), doc);
  return tm({ color: 0xffffff, map: tex, transparent: true, depthWrite: false, opacity: tex ? 1 : 0.15 }, [120, 0.8]);
}

export function dessinerVerriere(ctx, l, h) {
  ctx.fillStyle = '#9fb6e8';
  ctx.fillRect(0, 0, l, h);
  ctx.fillStyle = '#1a1f2c';
  const n = 6;
  for (let i = 0; i <= n; i++) {
    ctx.fillRect((i * l) / n - 3, 0, 6, h);
    ctx.fillRect(0, (i * h) / n - 3, l, 6);
  }
}

export function dessinerEnseigne(ctx, l, h, texte) {
  ctx.fillStyle = '#14110d';
  ctx.fillRect(0, 0, l, h);
  ctx.fillStyle = '#e8c77d';
  ctx.font = `600 ${Math.round(h * 0.42)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texte.toUpperCase().split('').join(' '), l / 2, h / 2);
}

// ------------------------------------------------------------------ formes des œuvres
function geometriesDe(forme) {
  switch (forme) {
    case 'helice': {
      const brin = (phase) =>
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.42 + phase) * 0.28, i * 0.032, Math.sin(i * 0.42 + phase) * 0.28))),
          120,
          0.035,
          8,
        );
      return [brin(0), brin(Math.PI)];
    }
    case 'soleil': {
      const g = [new THREE.SphereGeometry(0.22, 24, 16).translate(0, 0.65, 0)];
      for (let i = 0; i < 12; i++) {
        const r = new THREE.BoxGeometry(0.05, 0.3, 0.012).translate(0, 0.42, 0).rotateZ((i / 12) * Math.PI * 2).translate(0, 0.65, 0);
        g.push(r);
      }
      return g;
    }
    case 'bocal': {
      // un échantillon d'eau de mer dans un bocal de verre, couvercle de laiton : le futur exposé comme un objet ordinaire
      const profil = [
        [0, 0],
        [0.19, 0],
        [0.23, 0.04],
        [0.24, 0.42],
        [0.2, 0.5],
        [0.16, 0.53],
        [0.16, 0.57],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      const couvercle = new THREE.CylinderGeometry(0.18, 0.18, 0.07, 32).translate(0, 0.6, 0);
      couvercle.userData.matiere = 'laiton';
      return [new THREE.LatheGeometry(profil, 40), couvercle];
    }
    case 'anneau': {
      // l'ombre du trou noir : un disque noir derrière l'anneau
      const ombre = new THREE.CircleGeometry(0.4, 48).translate(0, 0.95, -0.02);
      ombre.userData.matiere = 'sombre';
      return [new THREE.TorusGeometry(0.5, 0.12, 16, 64).translate(0, 0.95, 0), ombre];
    }
    case 'hexagones': {
      const g = [];
      const pas = 0.21;
      for (const [q, r] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1], [2, -1], [-2, 1], [1, 1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [2, -2], [-2, 2], [1, -2]]) {
        const x = pas * (q + r / 2) * 1.05;
        const y = pas * r * 0.91;
        g.push(new THREE.CylinderGeometry(0.105, 0.105, 0.03, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6).translate(x, y + 0.85, 0));
      }
      return g;
    }
    case 'accord': {
      // la feuille signée sur un pupitre incliné vers le visiteur, et le stylo posé dessus
      const pupitre = new THREE.BoxGeometry(0.5, 0.36, 0.06).rotateX(-1.1).translate(0, 0.12, 0);
      pupitre.userData.matiere = 'bois';
      const feuille = new THREE.BoxGeometry(0.42, 0.3, 0.006).rotateX(-1.1).translate(0, 0.151, 0.016);
      const stylo = new THREE.CylinderGeometry(0.011, 0.011, 0.26, 10).rotateZ(Math.PI / 2).translate(0.03, 0.165, 0.03);
      stylo.userData.matiere = 'sombre';
      return [pupitre, feuille, stylo];
    }
    case 'potager': {
      // un bac de régolithe gris et ses laitues
      const bac = new THREE.BoxGeometry(0.56, 0.1, 0.4).translate(0, 0.05, 0);
      bac.userData.matiere = 'regolithe';
      const g = [bac];
      for (const [x, z] of [[-0.18, -0.1], [0, -0.11], [0.18, -0.09], [-0.17, 0.1], [0.01, 0.1], [0.19, 0.11], [-0.08, 0], [0.1, 0]]) {
        g.push(new THREE.SphereGeometry(0.065, 10, 8).scale(1, 0.7, 1).translate(x, 0.13, z));
      }
      return g;
    }
    case 'visuel': {
      // le visuel de l'œuvre (4:3) dans un cadre de laiton, posé sur le socle
      const cadre = new THREE.BoxGeometry(0.94, 0.72, 0.04).translate(0, 0.42, 0);
      cadre.userData.matiere = 'laiton';
      const image = new THREE.PlaneGeometry(0.86, 0.645).translate(0, 0.42, 0.021);
      image.userData.matiere = 'image';
      return [cadre, image];
    }
    case 'tableau': {
      // un tableau accroché au mur (4:3), le centre à 2 m du sol : cadre de laiton, image à fleur
      const cadre = new THREE.BoxGeometry(1.76, 1.36, 0.06).translate(0, HAUTEUR_TABLEAU, 0.03);
      cadre.userData.matiere = 'laiton';
      const image = new THREE.PlaneGeometry(1.6, 1.2).translate(0, HAUTEUR_TABLEAU, 0.065);
      image.userData.matiere = 'image';
      return [cadre, image];
    }
    case 'comete': {
      const geo = new THREE.IcosahedronGeometry(0.38, 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 0.78 + hachage(Math.round(p.getX(i) * 50) * 7 + Math.round(p.getY(i) * 50) * 13 + Math.round(p.getZ(i) * 50)) * 0.32;
        p.setXYZ(i, p.getX(i) * k * 1.25, p.getY(i) * k, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      return [geo.translate(0, 0.7, 0), new THREE.BoxGeometry(0.1, 0.07, 0.1).translate(0.12, 1.08, 0.05)];
    }
    default:
      return [new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.5, 0)];
  }
}

// formes qui tournent lentement sur leur socle ; les autres restent de face
const TOURNENT = new Set(['helice', 'bocal', 'soleil', 'comete', 'potager']);
// matières secondaires d'une œuvre : couleur et reflet de la lampe
const MATIERES = {
  sombre: [0x050506, [8, 0]],
  laiton: [0xa8874a, [40, 0.7]],
  bois: [0x6e4a2c, [22, 0.14]],
  regolithe: [0x77736c, [8, 0.03]],
  image: [0xffffff, [30, 0.1]],
  // une œuvre sans visuel : une plaque sombre dans son cadre, pas un blanc vide
  voile: [0x2b2620, [30, 0.1]],
};

// le visuel d'une œuvre, en texture (mipmaps : le flou de l'oubli vient d'un niveau de mip plus élevé)
export function chargeurImages(doc = globalThis.document) {
  if (!doc?.createElementNS) return null;
  const loader = new THREE.TextureLoader();
  return (url) => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
}

// adresse du visuel : les fiches donnent une base sans extension (« /assets/oeuvres/x »), on prend la version 800 px
export function urlVisuel(v) {
  if (!v) return null;
  return /\.(webp|jpe?g|png|avif)$/i.test(v) ? v : `${v}-800.webp`;
}

// une œuvre : forme (sur socle, ou tableau au mur), halo ; maj(etat, dt, t) l'anime selon son éveil.
// oeuvre.orientation : direction vers laquelle elle regarde (radians, 0 = +z)
export function creerOeuvre(oeuvre, torche, { halo = null, charger = null } = {}) {
  const auMur = oeuvre.forme === 'tableau';
  const suspendue = !auMur && oeuvre.support === 'suspendu';
  let base = auMur ? 0 : suspendue ? HAUTEUR_SUSPENDU : HAUTEUR_SOCLE;
  const groupe = new THREE.Group();
  groupe.name = `oeuvre:${oeuvre.id}`;
  groupe.position.set(oeuvre.x, 0, oeuvre.z);
  groupe.rotation.y = oeuvre.orientation ?? 0;
  const uEveil = { value: 0 };
  let mat = installerTorche(new THREE.MeshLambertMaterial({ color: oeuvre.couleur, emissive: 0xffd49a, emissiveIntensity: 0 }), torche, {
    eveil: uEveil,
    brillance: [48, 0.5],
  });
  const forme = new THREE.Group();
  forme.position.y = base;
  const autres = {};
  for (const g of geometriesDe(oeuvre.forme)) {
    const m = g.userData.matiere;
    if (m && !autres[m]) {
      const map = m === 'image' && oeuvre.visuel && charger ? charger(urlVisuel(oeuvre.visuel)) : null;
      const [couleur, brillance] = MATIERES[m === 'image' && !map ? 'voile' : m];
      autres[m] = installerTorche(new THREE.MeshLambertMaterial({ color: couleur, map }), torche, { eveil: uEveil, brillance, flou: 3 });
    }
    forme.add(new THREE.Mesh(g, m ? autres[m] : mat));
  }
  groupe.add(forme);
  let sprite = null;
  if (halo) {
    sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffd49a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    sprite.scale.set(auMur ? 2.8 : 2.2, auMur ? 2.8 : 2.2, 1);
    sprite.position.set(0, auMur ? HAUTEUR_TABLEAU : base + 0.8, auMur ? -0.05 : 0);
    sprite.renderOrder = 5;
    sprite.visible = false;
    groupe.add(sprite);
  }
  const centre = new THREE.Vector3(oeuvre.x, auMur ? HAUTEUR_TABLEAU : base + 0.75, oeuvre.z);
  return {
    oeuvre,
    groupe,
    centre,
    rayon: 0.55,
    uEveil,
    materiau: mat,
    // l'objet en volume de l'atelier remplace la forme dessinée : même éveil, même animation
    remplacerForme(objet, materiau, nouvelleBase = base, hauteur = 0.6) {
      forme.clear();
      forme.add(objet);
      mat = materiau;
      this.materiau = materiau;
      base = nouvelleBase;
      forme.position.y = base;
      this.centre.y = base + hauteur / 2;
      this.rayon = Math.max(0.35, hauteur / 2);
    },
    maj({ eveil, progres }, dt, t) {
      uEveil.value = eveil;
      mat.emissiveIntensity = eveil * 0.35 + progres * 0.06;
      if (auMur) {
        // un tableau ne bouge pas : seule la lumière change
        if (sprite) {
          sprite.material.opacity = eveil * 0.14;
          sprite.visible = eveil > 0.01;
        }
        return;
      }
      if (oeuvre.forme === 'anneau') {
        // l'anneau reste de face et respire
        const s = 1 + Math.sin(t * 2.2) * 0.05 * eveil;
        forme.scale.set(s, s, s);
      } else if (TOURNENT.has(oeuvre.forme)) {
        forme.rotation.y += dt * (0.08 + 0.55 * eveil);
      } else {
        forme.rotation.y = Math.sin(t * 0.5) * 0.3 * eveil;
      }
      forme.position.y = base + Math.sin(t * 1.3) * 0.04 * eveil;
      if (sprite) {
        sprite.material.opacity = eveil * 0.18;
        // un halo éteint n'est pas dessiné (un appel de dessin de moins par œuvre)
        sprite.visible = eveil > 0.01;
      }
    },
  };
}

// ------------------------------------------------------------------ arcades
export const ARCHE = { largeur: 2.6, hauteur: 4.4 };

// contour d'un mur (longueur centrée sur 0, du sol à la hauteur) percé d'arches en plein cintre
export function formeArcades(longueur, hauteur, centres, { largeur, hauteur: hArche } = ARCHE) {
  const L = longueur / 2;
  const r = largeur / 2;
  const forme = new THREE.Shape();
  forme.moveTo(-L, -0.05);
  forme.lineTo(L, -0.05);
  forme.lineTo(L, hauteur);
  forme.lineTo(-L, hauteur);
  forme.lineTo(-L, -0.05);
  for (const c of centres) {
    const trou = new THREE.Path();
    trou.moveTo(c - r, -0.03);
    trou.lineTo(c - r, hArche - r);
    trou.absarc(c, hArche - r, r, Math.PI, 0, true);
    trou.lineTo(c + r, -0.03);
    trou.lineTo(c - r, -0.03);
    forme.holes.push(trou);
  }
  return forme;
}

// un mur latéral à arcades, dans son repère local (x le long du mur, z vers la salle), puis tourné en place
// moulures de pierre d'un mur à arcades, fusionnées en un seul maillage : archivoltes, piédroits et corniche
export function geometrieMoulures(longueur, hauteur, centres, epaisseur, { largeur, hauteur: hArche } = ARCHE) {
  const r = largeur / 2;
  const pieces = [new THREE.BoxGeometry(longueur, 0.22, 0.18).translate(0, hauteur - 0.4, epaisseur + 0.05)];
  for (const c of centres) {
    pieces.push(new THREE.TorusGeometry(r + 0.07, 0.07, 8, 28, Math.PI).translate(c, hArche - r, epaisseur));
    for (const cote of [-1, 1]) pieces.push(new THREE.BoxGeometry(0.14, hArche - r, 0.1).translate(c + cote * (r + 0.07), (hArche - r) / 2, epaisseur));
  }
  return mergeGeometries(pieces);
}

function creerMurArcades(m, s, { materiau, niche, galerie, cadre, moulure, tm, doc }) {
  const e = PLAN.epaisseur;
  const ouest = m.x0 < 0;
  const sens = ouest ? -1 : 1;
  const longueur = Math.abs(m.z1 - m.z0);
  const g = new THREE.Group();
  g.name = `arcades:${ouest ? 'ouest' : 'est'}`;
  g.rotation.y = ouest ? Math.PI / 2 : -Math.PI / 2;
  g.position.set(m.x0 + sens * (e / 2), 0, (m.z0 + m.z1) / 2);
  // ouest : x local = -z du monde ; est : x local = z du monde
  const local = (z) => (ouest ? -z : z);
  const centres = m.arches.map((a) => local(a.z));
  const mur = new THREE.Mesh(new THREE.ExtrudeGeometry(formeArcades(longueur, s.hauteur, centres), { depth: e, bevelEnabled: false, curveSegments: 20 }), materiau);
  mur.userData.coque = true;
  g.add(mur);
  if (moulure) g.add(Object.assign(new THREE.Mesh(geometrieMoulures(longueur, s.hauteur, centres, e), moulure), { userData: { coque: true } }));
  for (const a of m.arches) {
    const profondeur = a.galerie ? 3.2 : 1.3;
    const creux = new THREE.Mesh(new THREE.BoxGeometry(ARCHE.largeur, ARCHE.hauteur, profondeur), a.galerie ? galerie : niche);
    creux.position.set(local(a.z), ARCHE.hauteur / 2, -profondeur / 2);
    creux.userData.coque = true;
    g.add(creux);
    if (a.tableau) {
      const t = new THREE.Group();
      t.position.set(local(a.z), 2.1, -profondeur + 0.06);
      const tex = toile(512, 384, (c, l, h) => dessinerTableau(c, l, h, a.tableau), doc);
      const peinture = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.3), tm({ color: 0xffffff, map: tex }, [30, 0.12]));
      peinture.position.z = 0.045;
      t.add(new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.5, 0.08), cadre), peinture);
      g.add(t);
    }
  }
  return g;
}

// horloge sans chiffres : un cadran, deux aiguilles, l'heure du visiteur
export function creerHorloge(tm, laiton) {
  const g = new THREE.Group();
  g.name = 'horloge';
  const cadran = new THREE.Mesh(new THREE.CircleGeometry(0.72, 48), tm({ color: 0x1c2230 }, [20, 0.2]));
  const anneau = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.045, 10, 64), laiton);
  const aiguille = (longueur, epaisseur) => {
    const pivot = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(epaisseur, longueur, 0.02).translate(0, longueur / 2 - 0.06, 0.03), laiton);
    pivot.add(a);
    return pivot;
  };
  const heures = aiguille(0.42, 0.05);
  const minutes = aiguille(0.62, 0.03);
  g.add(cadran, anneau, heures, minutes);
  // douze repères sans chiffres
  for (let i = 0; i < 12; i++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.03, i % 3 === 0 ? 0.12 : 0.06, 0.015), laiton);
    const a = (i / 12) * Math.PI * 2;
    r.position.set(Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0.02);
    r.rotation.z = -a;
    g.add(r);
  }
  const maj = (h, m) => {
    minutes.rotation.z = -(m / 60) * Math.PI * 2;
    heures.rotation.z = -(((h % 12) + m / 60) / 12) * Math.PI * 2;
  };
  maj(16, 39);
  return { groupe: g, maj };
}

// ------------------------------------------------------------------ le bâtiment
export function construireMusee({ torche, doc = globalThis.document, charger = chargeurImages(doc) } = {}) {
  const racine = new THREE.Group();
  racine.name = 'musee';
  const boites = [];
  const murs = [];
  const tm = (o, brillance = undefined) => installerTorche(new THREE.MeshLambertMaterial(o), torche, { brillance });
  const texMur = toile(64, 512, (c, l, h) => dessinerMur(c, l, h), doc);
  const texDalles = toile(1024, 1024, (c, l, h) => dessinerDalles(c, l, h, 0xffffff), doc);
  if (texDalles) {
    texDalles.wrapS = THREE.RepeatWrapping;
    texDalles.wrapT = THREE.RepeatWrapping;
  }

  for (const s of PLAN.salles) {
    const L = s.x1 - s.x0;
    const P = s.z1 - s.z0;
    const cx = (s.x0 + s.x1) / 2;
    const cz = (s.z0 + s.z1) / 2;
    // sol
    const tSol = texDalles?.clone();
    tSol?.repeat.set(L / 6, P / 6);
    const sol = new THREE.Mesh(new THREE.PlaneGeometry(L, P).rotateX(-Math.PI / 2), tm({ color: s.sol, map: tSol ?? null }, [70, 0.55]));
    sol.position.set(cx, 0, cz);
    sol.name = `sol:${s.id}`;
    sol.userData.coque = true;
    racine.add(sol);
    // plafond, percé de la verrière dans le hall
    const geoPlafond = s.id === 'hall' ? plafondPerce(L, P, { ...VERRIERE, x: VERRIERE.x - cx, z: VERRIERE.z - cz }) : new THREE.PlaneGeometry(L, P).rotateX(Math.PI / 2);
    const plafond = new THREE.Mesh(geoPlafond, tm({ color: 0x2a2a30, side: THREE.DoubleSide }));
    plafond.position.set(cx, s.hauteur, cz);
    plafond.userData.coque = true;
    racine.add(plafond);
  }

  const laiton = tm({ color: 0xb08d4a, emissive: 0x3a2a10, emissiveIntensity: 0.2 }, [40, 0.7]);
  const cadreMat = tm({ color: 0x9c7f45 }, [36, 0.5]);
  // murs : une matière par salle ; les murs à arcades lisent la texture en mètres (UV de l'extrusion)
  const matMur = {};
  for (const s of PLAN.salles) matMur[s.id] = tm({ color: s.mur, map: texMur });
  const hHall = PLAN.salles[0].hauteur;
  const texArcades = texMur?.clone();
  texArcades?.repeat.set(1, 1 / hHall);
  const arcades = {
    materiau: tm({ color: PLAN.salles[0].mur, map: texArcades ?? null }),
    moulure: tm({ color: 0xa39a8b }, [16, 0.06]),
    niche: tm({ color: 0x5a554c, side: THREE.BackSide }),
    galerie: tm({ color: 0x1c2230, side: THREE.BackSide }),
    cadre: cadreMat,
    tm,
    doc,
  };
  for (const m of PLAN.murs) {
    const s = PLAN.salles.find((x) => x.id === m.salle);
    const b = boiteDuMur(m, PLAN.epaisseur);
    boites.push(b);
    murs.push(b);
    if (m.arches) {
      racine.add(creerMurArcades(m, s, arcades));
      continue;
    }
    const mur = new THREE.Mesh(new THREE.BoxGeometry(b.maxX - b.minX, s.hauteur, b.maxZ - b.minZ), matMur[s.id]);
    mur.position.set((b.minX + b.maxX) / 2, s.hauteur / 2, (b.minZ + b.maxZ) / 2);
    mur.userData.coque = true;
    racine.add(mur);
  }
  // linteau au-dessus de la porte, côté hall
  const { porte } = PLAN;
  const linteau = new THREE.Mesh(new THREE.BoxGeometry(porte.largeur, hHall - porte.hauteur, PLAN.epaisseur), matMur.hall);
  linteau.position.set(porte.x, porte.hauteur + (hHall - porte.hauteur) / 2, porte.z);
  linteau.userData.coque = true;
  racine.add(linteau);
  // horloge au-dessus de la porte
  const horloge = creerHorloge(tm, laiton);
  horloge.groupe.position.set(porte.x, 5.35, porte.z + PLAN.epaisseur / 2 + 0.02);
  racine.add(horloge.groupe);
  // encadrement de la porte (laiton)
  for (const dx of [-1, 1]) {
    const montant = new THREE.Mesh(new THREE.BoxGeometry(0.16, porte.hauteur, 0.42), laiton);
    montant.position.set(porte.x + (dx * porte.largeur) / 2, porte.hauteur / 2, porte.z);
    montant.userData.coque = true;
    racine.add(montant);
  }
  const traverse = new THREE.Mesh(new THREE.BoxGeometry(porte.largeur + 0.16, 0.16, 0.42), laiton);
  traverse.position.set(porte.x, porte.hauteur, porte.z);
  traverse.userData.coque = true;
  racine.add(traverse);
  // enseigne de la salle
  const texEnseigne = toile(1024, 128, (c, l, h) => dessinerEnseigne(c, l, h, 'Les salles'), doc);
  const enseigne = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.32),
    tm({ color: 0xffffff, map: texEnseigne, emissive: 0xe8c77d, emissiveMap: texEnseigne, emissiveIntensity: 0.35 }),
  );
  enseigne.position.set(porte.x, porte.hauteur + 0.45, porte.z + PLAN.epaisseur / 2 + 0.01);
  racine.add(enseigne);

  // pilastres du hall : rythme des murs latéraux (une instance par pilastre)
  const pilastres = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, hHall, 0.36), tm({ color: 0x6e665b }), 8);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (const x of [-6.82, 6.82]) for (const z of [-7.5, -2.5, 2.5, 7.5]) pilastres.setMatrixAt(n++, m4.makeTranslation(x, hHall / 2, z));
  pilastres.userData.coque = true;
  racine.add(pilastres);

  // verrière : du verre au fond du puits ; le ciel de la station se voit au travers, et la lune entre par là
  const verriere = new THREE.Mesh(new THREE.PlaneGeometry(VERRIERE.largeur, VERRIERE.profondeur).rotateX(Math.PI / 2), verreDeVerriere(tm, doc));
  verriere.name = 'verriere';
  verriere.renderOrder = 7;
  verriere.position.set(VERRIERE.x, hHall + VERRIERE.puits - 0.02, VERRIERE.z);
  verriere.userData.coque = true;
  racine.add(verriere);
  racine.add(creerRaiDeLune({ x: 0, z: 0.5, largeur: 5, profondeur: 7, hauteur: hHall }));

  // ciel étoilé (salle de l'Espace, construite avec les autres salles)
  const texEtoiles = toile(1024, 1024, (c, l, h) => dessinerEtoiles(c, l, h), doc);
  if (texEtoiles) {
    texEtoiles.wrapS = THREE.RepeatWrapping;
    texEtoiles.wrapT = THREE.RepeatWrapping;
  }

  // socles (une géométrie partagée) et œuvres
  const socleGeo = new THREE.BoxGeometry(0.8, HAUTEUR_SOCLE, 0.8).translate(0, HAUTEUR_SOCLE / 2, 0);
  const socleMat = tm({ color: 0x6e4a2c }, [22, 0.14]);
  const plaqueGeo = new THREE.BoxGeometry(0.34, 0.12, 0.02);
  const cableGeo = new THREE.CylinderGeometry(0.006, 0.006, LONGUEUR_CABLE, 5).translate(0, LONGUEUR_CABLE / 2, 0);
  // veilleuse : le dessus du socle luit à peine, pour trouver les œuvres dans le noir
  const veilleuseGeo = new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2);
  const veilleuseMat = tm({ color: 0x000000, emissive: 0xffe6b8, emissiveIntensity: 0.16 });
  const halo = toile(128, 128, dessinerHalo, doc);
  // vitrine de verre : additive, elle n'ajoute que les reflets de la lampe et un léger voile
  const vitrineGeo = new THREE.BoxGeometry(0.76, 1.2, 0.76).translate(0, 0.6, 0);
  const verre = tm({ color: 0x0c1016, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }, [140, 1.6]);
  // le nécessaire partagé avec les autres salles (mêmes matières : mêmes programmes)
  const kit = { tm, laiton, cadreMat, texMur, texDalles, texEtoiles, socleGeo, socleMat, plaqueGeo, cableGeo, veilleuseGeo, veilleuseMat, halo, vitrineGeo, verre, torche, charger, doc };
  const oeuvres = [];
  for (const o of OEUVRES.filter((x) => x.salle === 'hall')) {
    // une copie par visite : les fiches de /api/musee la mettent à jour sans toucher à la liste de départ
    const p = poserOeuvre(kit, { ...o });
    racine.add(...p.objets);
    boites.push(...p.boites);
    oeuvres.push(p.oeuvre);
  }
  return { racine, boites, murs, oeuvres, horloge, kit, depart: PLAN.depart };
}

// pose une œuvre : socle de chêne, plaque, veilleuse et vitrine si elle en a une, ou rien pour un tableau au mur
export function poserOeuvre(kit, o) {
  const objets = [];
  const boites = [];
  if (o.forme !== 'tableau' && o.support === 'suspendu') {
    // ni socle ni obstacle : un câble de laiton monte de l'œuvre au plafond
    const cable = new THREE.Mesh(kit.cableGeo, kit.laiton);
    cable.position.set(o.x, HAUTEUR_SUSPENDU + 0.6, o.z);
    objets.push(cable);
  } else if (o.forme !== 'tableau') {
    const pied = new THREE.Group();
    pied.position.set(o.x, 0, o.z);
    pied.rotation.y = o.orientation ?? 0;
    const plaque = new THREE.Mesh(kit.plaqueGeo, kit.laiton);
    plaque.position.set(0, HAUTEUR_SOCLE - 0.18, 0.41);
    const veilleuse = new THREE.Mesh(kit.veilleuseGeo, kit.veilleuseMat);
    veilleuse.position.y = HAUTEUR_SOCLE + 0.003;
    const socle = new THREE.Mesh(kit.socleGeo, kit.socleMat);
    socle.userData.socle = true;
    pied.add(socle, plaque, veilleuse);
    if (VITRINES.has(o.forme)) {
      const vitrine = new THREE.Mesh(kit.vitrineGeo, kit.verre);
      vitrine.position.y = HAUTEUR_SOCLE;
      vitrine.renderOrder = 6;
      pied.add(vitrine);
    }
    objets.push(pied);
    boites.push(boiteCentree(o.x, o.z, 0.8, 0.8));
  }
  const oeuvre = creerOeuvre(o, kit.torche, { halo: kit.halo, charger: kit.charger });
  objets.push(oeuvre.groupe);
  return { objets, boites, oeuvre };
}

export function dessinerHalo(ctx, l, h) {
  const g = ctx.createRadialGradient(l / 2, h / 2, 0, l / 2, h / 2, l / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, l, h);
}

// rai de lune : un prisme additif très léger sous la verrière, plus une flaque pâle au sol (2 appels)
export function creerRaiDeLune({ x, z, largeur, profondeur, hauteur }) {
  const g = new THREE.Group();
  g.name = 'rai-de-lune';
  const mat = new THREE.ShaderMaterial({
    uniforms: { uH: { value: hauteur } },
    vertexShader: 'varying float vY; varying vec2 vXZ; void main() { vY = position.y; vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uH; varying float vY; varying vec2 vXZ;
      void main() { float a = smoothstep(0.0, uH, vY + 0.6) * 0.045; gl_FragColor = vec4(vec3(0.55, 0.68, 1.0) * a, 1.0); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // faces avant seulement : sous la verrière, le rai ne recouvre pas tout l'écran deux fois
    side: THREE.FrontSide,
  });
  const rai = new THREE.Mesh(new THREE.BoxGeometry(largeur * 0.9, hauteur, profondeur * 0.9, 1, 1, 1).translate(0, hauteur / 2, 0), mat);
  rai.position.set(x, 0, z);
  rai.renderOrder = 4;
  const flaque = new THREE.Mesh(
    new THREE.PlaneGeometry(largeur * 1.3, profondeur * 1.3).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv;
        void main() { vec2 d = abs(vUv - 0.5) * 2.0; float a = (1.0 - smoothstep(0.55, 1.0, max(d.x, d.y))) * 0.10; gl_FragColor = vec4(vec3(0.5, 0.62, 0.95) * a, 1.0); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  flaque.position.set(x, 0.01, z);
  flaque.renderOrder = 3;
  g.add(rai, flaque);
  return g;
}
