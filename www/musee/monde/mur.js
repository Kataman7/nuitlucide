// Le mur de l'exposition éphémère « Ton souvenir du futur » : les cartels rapportés par les visiteurs de la nuit,
// dessinés sur une seule toile (un appel de dessin). Couleurs : jetons de la direction artistique.
import { couperLignes, POLICE_TEXTE, POLICE_TITRE } from '../moteur/editions3d.js';

// --nuit-800, --nuit-700, --nuit-600, --lune, --brume, --lampe
const NUIT_800 = '#0B0F18';
const NUIT_700 = '#121826';
const NUIT_600 = '#1C2435';
const LUNE = '#D9DFE8';
const BRUME = '#8D98AC';
const LAMPE = '#FFD49A';

// 11 m × 2,75 m sur le mur : 186 pixels par mètre
export const TOILE_MUR = [2048, 512];
export const GRILLE = { colonnes: 6, lignes: 2, marge: 40, gouttiere: 24, entete: 76 };
export const VIDE = 'Le mur attend le premier souvenir de la nuit. Compose le tien à la borne.';

// places des cartels sur la toile : les plus récents d'abord, de gauche à droite puis de haut en bas
export function placesCartels(l, h, n, g = GRILLE) {
  const largeur = (l - 2 * g.marge - (g.colonnes - 1) * g.gouttiere) / g.colonnes;
  const hauteur = (h - g.entete - g.marge / 2 - (g.lignes - 1) * g.gouttiere) / g.lignes;
  const places = [];
  for (let i = 0; i < Math.min(n, g.colonnes * g.lignes); i++) {
    const c = i % g.colonnes;
    const r = Math.floor(i / g.colonnes);
    places.push({ x: g.marge + c * (largeur + g.gouttiere), y: g.entete + r * (hauteur + g.gouttiere), largeur, hauteur });
  }
  return places;
}

// « vers 2038 » et le numéro d'inventaire de l'exposition
export function ligneDate(s) {
  const annee = s?.annee ? `vers ${s.annee}` : 'un jour';
  return s?.numero ? `${annee}, ${s.numero}` : annee;
}

// un cartel : plaque nuit, bord gauche en pointillés (souvenir du futur), titre, auteurs, date, filet, texte
export function dessinerCartel(ctx, p, s) {
  const pad = 14;
  ctx.fillStyle = NUIT_700;
  ctx.fillRect(p.x, p.y, p.largeur, p.hauteur);
  ctx.strokeStyle = BRUME;
  ctx.lineWidth = 2;
  ctx.setLineDash?.([2, 6]);
  ctx.beginPath?.();
  ctx.moveTo?.(p.x + 1, p.y);
  ctx.lineTo?.(p.x + 1, p.y + p.hauteur);
  ctx.stroke?.();
  ctx.setLineDash?.([]);
  const l = p.largeur - 2 * pad;
  let y = p.y + pad;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `640 20px ${POLICE_TITRE}`;
  ctx.fillStyle = LUNE;
  for (const ligne of couperLignes(ctx, s?.titre ?? 'Souvenir sans titre', l, 2)) {
    y += 22;
    ctx.fillText(ligne, p.x + pad, y);
  }
  ctx.font = `600 14px ${POLICE_TEXTE}`;
  ctx.fillStyle = LUNE;
  y += 20;
  ctx.fillText(couperLignes(ctx, s?.qui ?? '', l, 1)[0] ?? '', p.x + pad, y);
  ctx.font = `400 13px ${POLICE_TEXTE}`;
  ctx.fillStyle = BRUME;
  y += 17;
  ctx.fillText(couperLignes(ctx, ligneDate(s), l, 1)[0] ?? '', p.x + pad, y);
  y += 9;
  ctx.fillStyle = NUIT_600;
  ctx.fillRect(p.x + pad, y, l, 1);
  ctx.font = `400 13px ${POLICE_TEXTE}`;
  ctx.fillStyle = LUNE;
  const reste = Math.max(0, Math.floor((p.y + p.hauteur - pad - y) / 16));
  for (const ligne of couperLignes(ctx, s?.texte ?? '', l, reste)) {
    y += 16;
    ctx.fillText(ligne, p.x + pad, y);
  }
}

// l'en-tête compte les souvenirs déposés par les visiteurs (chiffre de l'API), sinon le texte général
export function enteteMur(depots) {
  const n = Number(depots);
  if (!Number.isInteger(n) || n <= 0) return 'Exposition éphémère : les souvenirs rapportés par les visiteurs';
  return n === 1 ? 'Exposition éphémère : 1 souvenir rapporté par un visiteur' : `Exposition éphémère : ${n} souvenirs rapportés par les visiteurs`;
}

// la toile entière : en-tête, puis les cartels (ou la phrase d'attente)
export function dessinerMur(ctx, l, h, souvenirs = [], depots = null) {
  ctx.fillStyle = NUIT_800;
  ctx.fillRect(0, 0, l, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `640 34px ${POLICE_TITRE}`;
  ctx.fillStyle = LAMPE;
  ctx.fillText('Ton souvenir du futur', GRILLE.marge, 50);
  ctx.font = `400 18px ${POLICE_TEXTE}`;
  ctx.fillStyle = BRUME;
  ctx.textAlign = 'right';
  ctx.fillText(enteteMur(depots), l - GRILLE.marge, 50);
  ctx.textAlign = 'left';
  const liste = Array.isArray(souvenirs) ? souvenirs : [];
  if (!liste.length) {
    ctx.font = `400 22px ${POLICE_TEXTE}`;
    ctx.fillStyle = BRUME;
    ctx.fillText(VIDE, GRILLE.marge, GRILLE.entete + 60);
    return 0;
  }
  const places = placesCartels(l, h, liste.length);
  places.forEach((p, i) => dessinerCartel(ctx, p, liste[i]));
  return places.length;
}
