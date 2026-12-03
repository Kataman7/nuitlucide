// Le cartel de la Terre, devant la vitre de la baie : la planète exposée comme une œuvre du musée, avec le même
// sérieux qu'un vase grec. Il dit au visiteur que la Terre guérit à mesure qu'il réveille des souvenirs, et où il en est.
// Un pupitre de laiton et sa plaque : une seule géométrie, une seule matière (un appel de dessin).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { couperLignes, POLICE_TEXTE, POLICE_TITRE, apresPolices } from '../moteur/editions3d.js';
import { toile } from '../moteur/hall.js';
import { installerTorche } from '../moteur/torche.js';

// --nuit-700, --nuit-600, --lune, --brume, --lampe ; laiton du musée
const NUIT_700 = '#121826';
const NUIT_600 = '#1C2435';
const LUNE = '#D9DFE8';
const BRUME = '#8D98AC';
const LAMPE = '#FFD49A';
const LAITON = '#8C7040';

export const CARTEL_TERRE = {
  titre: 'La Terre, vue de la baie',
  qui: 'Huit milliards d’habitants, et beaucoup d’autres espèces',
  date: 'Souvenir du futur, vers 2046',
  texte:
    'Les taches brunes sont les grands feux des années 2030 : leurs bords reverdissent. Les côtes ont reculé, et des villes avec elles, sans murs. La nuit, les lumières sont plus rares et plus chaudes. Sous le Sahara, une bande verte traverse l’Afrique. Chaque souvenir que tu réveilles l’aide à guérir.',
  mentions: 'NL-2046-001. Prêt permanent de la planète.',
};

// plaque de 0,6 × 0,45 m ; la toile garde une bande de laiton en bas pour habiller le pied (mêmes uv)
export const TOILE_CARTEL = [640, 512];
const BANDE = 32;

export const ligneGuerison = (trouvees, total) => `Guérison : ${Math.max(0, Math.min(trouvees, total))} souvenirs réveillés sur ${total}`;

export function dessinerCartelTerre(ctx, l, h, { trouvees = 0, total = 40 } = {}, c = CARTEL_TERRE) {
  const hp = h - BANDE;
  ctx.fillStyle = NUIT_700;
  ctx.fillRect(0, 0, l, hp);
  ctx.fillStyle = LAITON;
  ctx.fillRect(0, hp, l, BANDE);
  const m = 34;
  const lt = l - 2 * m;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = m;
  ctx.font = `640 40px ${POLICE_TITRE}`;
  ctx.fillStyle = LUNE;
  for (const ligne of couperLignes(ctx, c.titre, lt, 2)) {
    y += 42;
    ctx.fillText(ligne, m, y);
  }
  ctx.font = `600 20px ${POLICE_TEXTE}`;
  y += 30;
  ctx.fillText(couperLignes(ctx, c.qui, lt, 1)[0] ?? '', m, y);
  ctx.font = `400 19px ${POLICE_TEXTE}`;
  ctx.fillStyle = BRUME;
  y += 26;
  ctx.fillText(c.date, m, y);
  y += 14;
  ctx.fillStyle = NUIT_600;
  ctx.fillRect(m, y, lt, 2);
  ctx.font = `400 19px ${POLICE_TEXTE}`;
  ctx.fillStyle = LUNE;
  for (const ligne of couperLignes(ctx, c.texte, lt, 8)) {
    y += 26;
    ctx.fillText(ligne, m, y);
  }
  // la ligne qui bouge : le visiteur voit où il en est
  ctx.font = `640 20px ${POLICE_TEXTE}`;
  ctx.fillStyle = LAMPE;
  ctx.fillText(ligneGuerison(trouvees, total), m, hp - m - 22);
  ctx.font = `400 15px ${POLICE_TEXTE}`;
  ctx.fillStyle = BRUME;
  ctx.fillText(c.mentions, m, hp - m + 4);
}

// pupitre : un pied fin et une plaque inclinée vers le visiteur (+z), dessus à 1,15 m
export function geometrieCartel() {
  const [l, h] = TOILE_CARTEL;
  const vLaiton = (BANDE / 2) / h;
  const plaque = new THREE.PlaneGeometry(0.6, 0.6 * ((h - BANDE) / l));
  // la bande de laiton du bas de la toile sort de la plaque : on ne montre que la partie texte
  const uv = plaque.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) < 0.5 ? BANDE / h : 1);
  plaque.rotateX(-Math.PI / 5).translate(0, 1.0, 0);
  const pied = new THREE.BoxGeometry(0.05, 0.9, 0.05).translate(0, 0.45, -0.04);
  const socle = new THREE.BoxGeometry(0.34, 0.03, 0.26).translate(0, 0.015, -0.04);
  for (const g of [pied, socle]) {
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, 0.5, vLaiton);
  }
  return mergeGeometries([plaque, pied, socle].map((g) => g.toNonIndexed()));
}

export function creerCartelTerre(place, torche, { doc = globalThis.document, total = 40 } = {}) {
  const [l, h] = TOILE_CARTEL;
  const etat = { trouvees: 0, total };
  const tex = toile(l, h, (c) => dessinerCartelTerre(c, l, h, etat), doc);
  const matiere = installerTorche(
    new THREE.MeshLambertMaterial(
      tex ? { color: 0xffffff, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 } : { color: 0x121826, emissive: 0xffd49a, emissiveIntensity: 0.04 },
    ),
    torche,
    { brillance: [40, 0.3] },
  );
  const objet = new THREE.Mesh(geometrieCartel(), matiere);
  objet.position.set(place.x, 0, place.z);
  objet.rotation.y = place.orientation;
  objet.name = 'monde:cartel-terre';
  const redessiner = () => {
    if (!tex) return false;
    dessinerCartelTerre(tex.image.getContext('2d'), l, h, etat);
    tex.needsUpdate = true;
    return true;
  };
  if (tex) void apresPolices(doc, [`640 40px ${POLICE_TITRE}`, `400 19px ${POLICE_TEXTE}`], redessiner);
  return {
    objet,
    etat,
    // hors de la boucle de rendu : seulement quand le nombre de souvenirs réveillés change
    maj(trouvees) {
      if (trouvees === etat.trouvees) return false;
      etat.trouvees = trouvees;
      return redessiner();
    },
  };
}
