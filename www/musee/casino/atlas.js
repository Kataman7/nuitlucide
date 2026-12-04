// Les textures du casino, peintes en canvas au montage (aucune image à télécharger) :
// les rouleaux des machines, le jeu de cartes et le tapis de la table de blackjack.
// Chaque fonction reçoit un contexte 2D : le navigateur donne celui d'un canvas, les tests un faux.
import { FACES, libelleCase } from './rouleaux.js';
import { COULEURS, RANGS } from './regles/blackjack.js';

// Couleurs de la direction artistique (www/styles.css), reprises pour la peinture des textures.
export const TEINTES = {
  nuit: '#0b0f18',
  lune: '#d9dfe8',
  lampe: '#ffd49a',
  filament: '#f2a65a',
  encre: '#17110b',
  tapis: '#0f2a20',
  ivoire: '#f4ecdc',
  rouge: '#a3243b',
  bordeaux: '#4a1622',
  laiton: '#c9a45c',
};
export const POLICE = "'Commissioner Variable', 'Optima', 'Candara', sans-serif";

// ---------- rouleaux : 3 colonnes (époque, domaine, rareté) × FACES cases ----------
export const CASE_ROULEAU = { l: 256, h: 128 };
export const ATLAS_ROULEAUX = { l: CASE_ROULEAU.l * 3, h: CASE_ROULEAU.h * FACES };

// Écrit un texte centré, réduit jusqu'à tenir dans la largeur.
export function texteAjuste(g, texte, x, y, largeur, taille, graisse = 700) {
  let t = taille;
  g.font = `${graisse} ${t}px ${POLICE}`;
  while (t > 10 && g.measureText(texte).width > largeur) {
    t -= 2;
    g.font = `${graisse} ${t}px ${POLICE}`;
  }
  g.fillText(texte, x, y);
  return t;
}

export function peindreRouleaux(g, bandes, salles = []) {
  const { l, h } = CASE_ROULEAU;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  bandes.forEach((bande, r) => {
    bande.forEach((valeur, f) => {
      const x = r * l;
      const y = f * h;
      // fond ivoire, ombré vers les bords comme un rouleau éclairé de face
      const fond = g.createLinearGradient(0, y, 0, y + h);
      fond.addColorStop(0, '#cfc6b4');
      fond.addColorStop(0.5, TEINTES.ivoire);
      fond.addColorStop(1, '#cfc6b4');
      g.fillStyle = fond;
      g.fillRect(x, y, l, h);
      const { grand, petit } = libelleCase(r, valeur, salles);
      const legendaire = r === 2 && valeur === 'légendaire';
      g.fillStyle = legendaire ? TEINTES.rouge : TEINTES.encre;
      texteAjuste(g, grand, x + l / 2, y + h * (petit ? 0.42 : 0.5), l - 24, r === 2 ? 64 : 54);
      if (petit) {
        g.fillStyle = legendaire ? TEINTES.rouge : '#5a4a3a';
        texteAjuste(g, petit, x + l / 2, y + h * 0.8, l - 24, 24, 600);
      }
      // filet entre deux cases
      g.fillStyle = 'rgba(23, 17, 11, 0.35)';
      g.fillRect(x, y, l, 2);
    });
  });
}

// ---------- cartes : 13 colonnes (rangs) × 4 lignes (couleurs), le dos en ligne 5 ----------
export const CASE_CARTE = { l: 128, h: 176 };
export const ATLAS_CARTES = { l: 2048, h: 1024 };
export const DOS = 52;

// Case d'une carte dans l'atlas (en pixels, origine en haut à gauche).
export const caseCarte = (c) => (c === DOS || c === null || c === undefined ? { col: 0, ligne: 4 } : { col: c % 13, ligne: Math.floor(c / 13) % 4 });

// Décalage et échelle d'UV d'une case (texture retournée : v = 0 en bas de l'image).
export function uvCarte(c) {
  const { col, ligne } = caseCarte(c);
  const su = CASE_CARTE.l / ATLAS_CARTES.l;
  const sv = CASE_CARTE.h / ATLAS_CARTES.h;
  return { u: col * su, v: 1 - (ligne + 1) * sv, su, sv };
}

const ROUGES = new Set([1, 2]);

function arrondi(g, x, y, l, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + l, y, x + l, y + h, r);
  g.arcTo(x + l, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + l, y, r);
  g.closePath();
}

export function peindreCartes(g) {
  const { l, h } = CASE_CARTE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let c = 0; c < 52; c += 1) {
    const { col, ligne } = caseCarte(c);
    const x = col * l;
    const y = ligne * h;
    const coul = Math.floor(c / 13);
    g.fillStyle = TEINTES.ivoire;
    arrondi(g, x + 3, y + 3, l - 6, h - 6, 12);
    g.fill();
    g.fillStyle = ROUGES.has(coul) ? TEINTES.rouge : TEINTES.encre;
    // le rang en grand en haut, la couleur au centre : lisible de loin, assis à la table
    texteAjuste(g, RANGS[c % 13], x + l / 2, y + h * 0.26, l - 20, 58, 760);
    texteAjuste(g, COULEURS[coul], x + l / 2, y + h * 0.66, l - 20, 72, 400);
  }
  // le dos : bordeaux, double filet de laiton, la date du musée
  const { col, ligne } = caseCarte(DOS);
  const x = col * l;
  const y = ligne * h;
  g.fillStyle = TEINTES.bordeaux;
  arrondi(g, x + 3, y + 3, l - 6, h - 6, 12);
  g.fill();
  g.strokeStyle = TEINTES.laiton;
  g.lineWidth = 3;
  arrondi(g, x + 12, y + 12, l - 24, h - 24, 8);
  g.stroke();
  g.fillStyle = TEINTES.laiton;
  texteAjuste(g, '2046', x + l / 2, y + h / 2, l - 40, 34, 700);
}

// ---------- tapis de la table : feutre vert, places et inscriptions ----------
// Le tapis du blackjack en haut de l'image (512 px), celui du poker en bas : une seule texture.
export const ATLAS_TAPIS = { l: 1024, h: 1024 };
const HAUT_BLACKJACK = 512;
export const INSCRIPTIONS = {
  arc: 'LE BLACKJACK PAIE 3 CONTRE 2',
  regle: 'Le croupier reste sur 17',
  devise: 'Les souvenirs paient trois contre deux',
};

// Le tapis couvre le demi-disque : l'arc en bas de l'image (côté joueurs), le côté plat en haut (croupier).
export function peindreTapis(g, angles = []) {
  const { l } = ATLAS_TAPIS;
  const h = HAUT_BLACKJACK;
  // feutre, plus clair sous la lampe de la table (une lumière cuite dans la texture)
  const fond = g.createRadialGradient(l / 2, h * 0.35, 20, l / 2, h * 0.35, l * 0.6);
  fond.addColorStop(0, '#1f5a40');
  fond.addColorStop(1, TEINTES.tapis);
  g.fillStyle = fond;
  g.fillRect(0, 0, l, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = TEINTES.laiton;
  g.fillStyle = TEINTES.laiton;
  g.lineWidth = 3;
  // l'arc des inscriptions
  g.beginPath();
  g.arc(l / 2, 0, h * 0.62, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  texteAjuste(g, INSCRIPTIONS.arc, l / 2, h * 0.5, l * 0.5, 30, 700);
  g.fillStyle = TEINTES.lune;
  texteAjuste(g, INSCRIPTIONS.regle, l / 2, h * 0.58, l * 0.4, 22, 500);
  texteAjuste(g, INSCRIPTIONS.devise, l / 2, h * 0.07, l * 0.5, 22, 500);
  // les cercles des mises, un par place (angle depuis l'axe des joueurs)
  g.strokeStyle = TEINTES.lune;
  g.lineWidth = 2;
  for (const a of angles) {
    const cx = l / 2 + Math.sin(a) * h * 0.78;
    const cy = Math.cos(a) * h * 0.78;
    g.beginPath();
    g.arc(cx, cy, 26, 0, 2 * Math.PI);
    g.stroke();
  }
}

export const INSCRIPTIONS_POKER = { titre: 'TEXAS HOLD’EM DES AUTOMATES', blindes: 'Petite blinde 1 · Grosse blinde 2' };

// Le tapis ovale du poker, dans la moitié basse de l'image : le haut de l'ovale côté automates (nord).
export function peindreTapisPoker(g) {
  const { l } = ATLAS_TAPIS;
  const y0 = HAUT_BLACKJACK;
  const h = ATLAS_TAPIS.h - y0;
  const fond = g.createRadialGradient(l / 2, y0 + h / 2, 20, l / 2, y0 + h / 2, l * 0.55);
  fond.addColorStop(0, '#1d4f6a');
  fond.addColorStop(1, '#0f2a3a');
  g.fillStyle = fond;
  g.fillRect(0, y0, l, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = TEINTES.laiton;
  g.lineWidth = 3;
  // l'emplacement des cinq cartes du tableau (l'ovale de 2,4 × 1,4 m occupe toute la moitié de l'image)
  for (let k = 0; k < 5; k += 1) g.strokeRect(l / 2 + (k - 2) * 43 - 20, y0 + h * 0.46 - 24, 40, 48);
  g.fillStyle = TEINTES.laiton;
  texteAjuste(g, INSCRIPTIONS_POKER.titre, l / 2, y0 + h * 0.2, l * 0.6, 34, 700);
  g.fillStyle = TEINTES.lune;
  texteAjuste(g, INSCRIPTIONS_POKER.blindes, l / 2, y0 + h * 0.3, l * 0.4, 22, 500);
}

// Un canvas de la bonne taille, et la peinture faite dessus.
export function canvasPeint(creer, taille, peindre) {
  const canvas = creer(taille.l, taille.h);
  // canvas en mémoire (willReadFrequently) : l'envoi au GPU est une copie simple ; un canvas accéléré
  // demanderait de relire la carte graphique, ce qui fige une image (vu : plus de 100 ms sur l'Iris Xe)
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (g) peindre(g);
  return canvas;
}
