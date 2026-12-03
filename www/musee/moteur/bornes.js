// Les bornes du musée : un socle de pierre sombre, un pupitre de laiton incliné vers le visiteur
// et un écran dessiné (canvas → texture) qui luit faiblement. Le visiteur vise une borne et appuie
// sur E pour l'ouvrir ; borneVisee() dit laquelle il regarde. Aucune lumière three.
import * as THREE from 'three';
import { toile } from './hall.js';
import { couperLignes, POLICE_TEXTE, POLICE_TITRE, apresPolices } from './editions3d.js';
import { installerTorche } from './torche.js';

const NUIT_800 = '#0B0F18';
const NUIT_600 = '#1C2435';
const LAMPE = '#FFD49A';
const BRUME = '#8D98AC';

// hauteur totale d'environ 1,25 m ; pupitre incliné de 35° vers +z ; écran 16:10
export const BORNE = { inclinaison: THREE.MathUtils.degToRad(35), ecran: [0.54, 0.3375], toile: [512, 320], angleVisee: THREE.MathUtils.degToRad(12) };

// l'écran : fond nuit, filet, le titre en lampe (2 lignes au plus), la touche E puis « pour ouvrir »
export function dessinerEcran(ctx, l, h, titre) {
  const m = Math.round(l * 0.07);
  ctx.fillStyle = NUIT_800;
  ctx.fillRect(0, 0, l, h);
  ctx.strokeStyle = NUIT_600;
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, l - 24, h - 24);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const t = Math.round(h * 0.14);
  ctx.font = `640 ${t}px ${POLICE_TITRE}`;
  ctx.fillStyle = LAMPE;
  let y = m;
  for (const ligne of couperLignes(ctx, titre, l - 2 * m, 2)) {
    y += Math.round(t * 1.12);
    ctx.fillText(ligne, m, y);
  }
  // « E pour ouvrir » : la lettre dans une touche (plaque à angles vifs), le reste à côté
  const s = Math.round(h * 0.08);
  ctx.font = `600 ${s}px ${POLICE_TEXTE}`;
  ctx.fillStyle = BRUME;
  ctx.strokeStyle = BRUME;
  const base = h - m;
  const lE = ctx.measureText('E').width;
  const pad = Math.round(s * 0.4);
  ctx.strokeRect(m, base - s * 0.72 - pad, lE + 2 * pad, s * 0.72 + 2 * pad);
  ctx.fillText('E', m + pad, base);
  ctx.fillText('pour ouvrir', m + lE + 2 * pad + Math.round(s * 0.5), base);
}

// une borne ; centre : milieu de l'écran, en coordonnées locales du groupe
export function creerBorne({ titre, action }, torche, { doc = globalThis.document } = {}) {
  const groupe = new THREE.Group();
  groupe.name = `borne:${titre}`;
  const tm = (o, brillance) => installerTorche(new THREE.MeshLambertMaterial(o), torche, { brillance });
  const pierre = tm({ color: 0x2f2d2a }, [14, 0.05]);
  const laiton = tm({ color: 0xb08d4a, emissive: 0x3a2a10, emissiveIntensity: 0.2 }, [40, 0.7]);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.46), pierre);
  base.position.y = 0.03;
  const fut = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.92, 0.34), pierre);
  fut.position.y = 0.06 + 0.46;
  // le pupitre : la tête de la borne, tournée vers le haut et vers +z
  const tete = new THREE.Group();
  tete.name = 'pupitre';
  tete.position.set(0, 1.06, 0.04);
  tete.rotation.x = -BORNE.inclinaison;
  const cadre = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), laiton);
  const [tl, th] = BORNE.toile;
  const dessiner = (ctx, l, h) => dessinerEcran(ctx, l, h, String(titre ?? ''));
  const tex = toile(tl, th, dessiner, doc);
  // l'écran luit faiblement de lui-même ; la lampe le révèle
  const ecranMat = tm(
    tex ? { color: 0xffffff, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.4 } : { color: 0x0b0f18, emissive: 0xffd49a, emissiveIntensity: 0.06 },
    [60, 0.35],
  );
  const ecran = new THREE.Mesh(new THREE.PlaneGeometry(...BORNE.ecran), ecranMat);
  ecran.name = 'ecran';
  ecran.position.z = 0.031;
  tete.add(cadre, ecran);
  groupe.add(base, fut, tete);
  tete.updateMatrix();
  const centre = ecran.position.clone().applyMatrix4(tete.matrix);
  if (tex) {
    void apresPolices(doc, [`640 ${Math.round(th * 0.14)}px ${POLICE_TITRE}`, `600 ${Math.round(th * 0.08)}px ${POLICE_TEXTE}`], () => {
      dessiner(tex.image.getContext('2d'), tl, th);
      tex.needsUpdate = true;
    });
  }
  return { groupe, centre, titre, action };
}

// la borne la plus proche que le visiteur regarde : centre (en monde, par groupe.localToWorld) à
// moins de portee de l'origine et à moins de 12° de la direction du regard ; sinon null.
// Les matrices monde des groupes doivent être à jour (elles le sont après un rendu).
export function borneVisee(bornes, origine, direction, portee = 3) {
  const dir = new THREE.Vector3().copy(direction);
  if (dir.lengthSq() === 0) return null;
  dir.normalize();
  const cosMax = Math.cos(BORNE.angleVisee);
  const p = new THREE.Vector3();
  let meilleure = null;
  let dMin = Infinity;
  for (const b of bornes ?? []) {
    b.groupe.localToWorld(p.copy(b.centre));
    p.sub(origine);
    const d = p.length();
    if (d >= portee || d >= dMin) continue;
    if (d > 1e-6 && p.dot(dir) / d < cosMax) continue;
    meilleure = b;
    dMin = d;
  }
  return meilleure;
}
