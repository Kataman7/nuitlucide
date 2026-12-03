// Les plaques des éditions : une par Nuit de l'Info, accrochée au mur comme un cartel.
// Plaque #121826 dans un cadre de laiton fin ; l'année, le rang, le thème et les chiffres sont
// dessinés sur une toile (canvas → texture), avec les polices du site. Aucune lumière three :
// la plaque est éclairée par la lampe (torche.js) et ses lettres luisent à peine dans le noir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toile } from './hall.js';
import { installerTorche } from './torche.js';

// jetons de la direction artistique
const NUIT_700 = '#121826';
const NUIT_600 = '#1C2435';
const LUNE = '#D9DFE8';
const BRUME = '#8D98AC';
export const POLICE_TITRE = "'Commissioner Variable', sans-serif";
export const POLICE_TEXTE = "'Atkinson Hyperlegible Next Variable', Verdana, sans-serif";

// dimensions en mètres ; la toile garde les proportions de la plaque (512 × 372)
export const CARTE = { largeur: 1.1, hauteur: 0.8, epaisseur: 0.02, cadre: 0.022, toile: [512, 372] };

// 6027 → « 6 027 » (espace fine insécable, comme sur les pages du site)
function nombre(n) {
  const s = String(Math.round(Math.abs(n)));
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ' ';
    out += s[i];
  }
  return out;
}

const pluriel = (n, mot) => `${nombre(n)} ${mot}${n > 1 ? 's' : ''}`;

// textes d'une plaque ; chaque champ absent vaut null (l'année vaut '' si elle manque)
export function texteEdition(edition = {}) {
  const e = edition ?? {};
  const annee = e.annee == null ? '' : String(e.annee);
  const n = Number(e.edition);
  const rang = Number.isInteger(n) && n > 0 ? `${n}${n === 1 ? 're' : 'e'} édition` : null;
  const theme = typeof e.theme === 'string' && e.theme.trim() ? e.theme.trim() : null;
  const morceaux = [];
  if (Number.isFinite(e.participants)) morceaux.push(pluriel(e.participants, 'participant'));
  if (Number.isFinite(e.equipes)) morceaux.push(pluriel(e.equipes, 'équipe'));
  return { annee, rang, theme, chiffres: morceaux.length ? morceaux.join(' · ') : null };
}

const PONCTUATION_FINALE = new Set([',', ';', ':', '.', ' ', ' ', ' ', '–', '—', '-']);
// pas de ponctuation orpheline avant les points de suspension
function sansPonctuationFinale(texte) {
  let fin = texte.length;
  while (fin > 0 && PONCTUATION_FINALE.has(texte[fin - 1])) fin--;
  return texte.slice(0, fin);
}

// coupe un texte en lignes d'au plus largeurMax pixels (police courante du contexte), aux espaces
// ordinaires seulement : les espaces insécables du français gardent leurs mots ensemble.
// Au-delà de maxLignes, la dernière ligne gardée se termine par « … ».
export function couperLignes(ctx, texte, largeurMax, maxLignes = Infinity) {
  if (!(maxLignes > 0)) return [];
  const mots = String(texte ?? '')
    .split(/[ \t\r\n]+/)
    .filter(Boolean);
  const lignes = [];
  let ligne = '';
  for (const mot of mots) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (ligne && ctx.measureText(essai).width > largeurMax) {
      lignes.push(ligne);
      ligne = mot;
    } else {
      ligne = essai;
    }
  }
  if (ligne) lignes.push(ligne);
  if (lignes.length <= maxLignes) return lignes;
  const gardees = lignes.slice(0, maxLignes);
  let derniere = sansPonctuationFinale(gardees[maxLignes - 1]);
  while (derniere.includes(' ') && ctx.measureText(`${derniere}…`).width > largeurMax) {
    derniere = sansPonctuationFinale(derniere.slice(0, derniere.lastIndexOf(' ')));
  }
  gardees[maxLignes - 1] = `${derniere}…`;
  return gardees;
}

// la plaque : fond nuit, l'année en grand, le rang, un filet, le thème (3 lignes au plus), les chiffres
export function dessinerCarte(ctx, l, h, texte) {
  const m = Math.round(l * 0.07);
  ctx.fillStyle = NUIT_700;
  ctx.fillRect(0, 0, l, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = LUNE;
  if (!texte.rang && !texte.theme && !texte.chiffres) {
    // l'année seule, plus grande, au milieu de la plaque
    ctx.font = `640 ${Math.round(h * 0.42)}px ${POLICE_TITRE}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(texte.annee, m, h / 2);
    return;
  }
  const tAnnee = Math.round(h * 0.3);
  ctx.font = `640 ${tAnnee}px ${POLICE_TITRE}`;
  let y = m + Math.round(tAnnee * 0.74);
  ctx.fillText(texte.annee, m, y);
  if (texte.rang) {
    ctx.font = `400 ${Math.round(h * 0.065)}px ${POLICE_TEXTE}`;
    ctx.fillStyle = BRUME;
    y += Math.round(h * 0.108);
    ctx.fillText(texte.rang, m, y);
  }
  // le filet horizontal du cartel
  y += Math.round(h * 0.045);
  ctx.fillStyle = NUIT_600;
  ctx.fillRect(m, y, l - 2 * m, 2);
  if (texte.theme) {
    const t = Math.round(h * 0.07);
    ctx.font = `400 ${t}px ${POLICE_TEXTE}`;
    ctx.fillStyle = LUNE;
    y += Math.round(h * 0.035);
    for (const ligne of couperLignes(ctx, texte.theme, l - 2 * m, 3)) {
      y += Math.round(t * 1.27);
      ctx.fillText(ligne, m, y);
    }
  }
  if (texte.chiffres) {
    ctx.font = `400 ${Math.round(h * 0.06)}px ${POLICE_TEXTE}`;
    ctx.fillStyle = BRUME;
    ctx.fillText(texte.chiffres, m, h - m);
  }
}

// redessine une toile quand les polices du site sont chargées (sinon le canvas garde le repli)
export function apresPolices(doc, polices, rappel) {
  const fonts = doc?.fonts;
  if (typeof fonts?.load !== 'function') return null;
  return Promise.all(polices.map((p) => fonts.load(p)))
    .then(() => rappel())
    .catch(() => {
      // police introuvable : la toile garde la police de repli, rien d'autre à faire
    });
}

// une plaque d'édition : groupe à poser contre un mur, la face vers +z, l'origine au dos de la plaque
export function creerCarteEdition(edition, torche, { doc = globalThis.document } = {}) {
  const { largeur: L, hauteur: H, epaisseur: e, cadre: c } = CARTE;
  const texte = texteEdition(edition);
  const groupe = new THREE.Group();
  groupe.name = `edition:${texte.annee}`;
  const [tl, th] = CARTE.toile;
  const dessiner = (ctx, l, h) => dessinerCarte(ctx, l, h, texte);
  const tex = toile(tl, th, dessiner, doc);
  const tm = (o, brillance) => installerTorche(new THREE.MeshLambertMaterial(o), torche, { brillance, flou: 2 });
  // les lettres luisent à peine : on devine la plaque dans le noir, on la lit sous la lampe
  const face = tm(tex ? { color: 0xffffff, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 } : { color: NUIT_700 }, [24, 0.08]);
  const dos = new THREE.Mesh(new THREE.BoxGeometry(L, H, e).translate(0, 0, e / 2), tm({ color: NUIT_700 }, [8, 0.02]));
  dos.name = 'dos';
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(L, H), face);
  plaque.position.z = e + 0.001;
  plaque.name = 'plaque';
  // cadre de laiton fin, en un seul maillage, un peu en saillie sur la plaque
  const p = e + 0.012;
  const cadre = new THREE.Mesh(
    mergeGeometries([
      new THREE.BoxGeometry(L + 2 * c, c, p).translate(0, (H + c) / 2, p / 2),
      new THREE.BoxGeometry(L + 2 * c, c, p).translate(0, -(H + c) / 2, p / 2),
      new THREE.BoxGeometry(c, H, p).translate((L + c) / 2, 0, p / 2),
      new THREE.BoxGeometry(c, H, p).translate(-(L + c) / 2, 0, p / 2),
    ]),
    tm({ color: 0xb08d4a, emissive: 0x3a2a10, emissiveIntensity: 0.2 }, [40, 0.7]),
  );
  cadre.name = 'cadre';
  groupe.add(dos, plaque, cadre);
  if (tex) {
    void apresPolices(doc, [`640 ${Math.round(th * 0.3)}px ${POLICE_TITRE}`, `400 ${Math.round(th * 0.07)}px ${POLICE_TEXTE}`], () => {
      dessiner(tex.image.getContext('2d'), tl, th);
      tex.needsUpdate = true;
    });
  }
  return groupe;
}
