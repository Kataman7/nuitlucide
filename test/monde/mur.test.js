// Tests de www/musee/monde/mur.js : la toile des cartels de la nuit.
import { describe, expect, it } from 'vitest';
import { dessinerCartel, dessinerMur, enteteMur, GRILLE, ligneDate, placesCartels, TOILE_MUR, VIDE } from '../../www/musee/monde/mur.js';

// contexte 2D de papier : chaque tracé est noté ; un caractère fait 0,55 em
class Papier {
  constructor() {
    this.traces = [];
    this.font = '10px sans-serif';
    this.tirets = [];
  }
  get px() {
    return Number(/(\d+)px/.exec(this.font)[1]);
  }
  measureText(t) {
    return { width: t.length * this.px * 0.55 };
  }
  fillRect(...a) {
    this.traces.push({ quoi: 'fillRect', a, couleur: this.fillStyle });
  }
  fillText(t, x, y) {
    this.traces.push({ quoi: 'fillText', t, x, y, couleur: this.fillStyle, police: this.font });
  }
  setLineDash(d) {
    this.tirets.push(d);
  }
  beginPath() {}
  moveTo() {}
  lineTo() {}
  stroke() {
    this.traces.push({ quoi: 'stroke', couleur: this.strokeStyle });
  }
}
const ecrits = (p) => p.traces.filter((x) => x.quoi === 'fillText').map((x) => x.t);

const souvenir = (i) => ({
  id: `s${i}`,
  numero: `NL-EPH-${String(i).padStart(4, '0')}`,
  titre: `La forêt qui revient ${i}`,
  qui: 'Une classe de CM2 de Brest',
  annee: 2038,
  texte: 'Ils ont planté des glands dans la cour, puis dans le quartier, puis dans toute la vallée. Vingt ans plus tard, les chênes leur font de l’ombre.',
});

describe('placesCartels', () => {
  it('range six cartels par ligne sur deux lignes, sans déborder de la toile', () => {
    const [l, h] = TOILE_MUR;
    const p = placesCartels(l, h, 30);
    expect(p).toHaveLength(GRILLE.colonnes * GRILLE.lignes);
    for (const x of p) {
      expect(x.x + x.largeur).toBeLessThanOrEqual(l - GRILLE.marge + 0.01);
      expect(x.y + x.hauteur).toBeLessThanOrEqual(h);
      expect(x.y).toBeGreaterThanOrEqual(GRILLE.entete);
    }
    expect(p[6].y).toBeGreaterThan(p[0].y);
    expect(placesCartels(l, h, 2)).toHaveLength(2);
  });
});

describe('ligneDate', () => {
  it('écrit « vers 2038 » et le numéro d’inventaire', () => {
    expect(ligneDate({ annee: 2038, numero: 'NL-EPH-0001' })).toBe('vers 2038, NL-EPH-0001');
    expect(ligneDate({ annee: 2040 })).toBe('vers 2040');
    expect(ligneDate({})).toBe('un jour');
    expect(ligneDate(null)).toBe('un jour');
  });
});

describe('dessinerCartel', () => {
  it('dessine la plaque, le bord en pointillés, le titre, les auteurs, la date et le texte', () => {
    const p = new Papier();
    dessinerCartel(p, { x: 40, y: 76, largeur: 300, hauteur: 200 }, souvenir(1));
    expect(p.traces[0]).toMatchObject({ quoi: 'fillRect', couleur: '#121826' });
    expect(p.tirets[0]).toEqual([2, 6]);
    const t = ecrits(p);
    expect(t.join(' ')).toContain('La forêt qui revient 1');
    expect(t).toContain('Une classe de CM2 de Brest');
    expect(t).toContain('vers 2038, NL-EPH-0001');
    expect(t.some((x) => x.startsWith('Ils ont planté'))).toBe(true);
  });
  it('tient un souvenir incomplet', () => {
    const p = new Papier();
    dessinerCartel(p, { x: 0, y: 0, largeur: 300, hauteur: 200 }, {});
    expect(ecrits(p)).toContain('Souvenir sans titre');
  });
});

describe('enteteMur', () => {
  it('compte les souvenirs déposés, au singulier comme au pluriel, sinon le texte général', () => {
    expect(enteteMur(7)).toBe('Exposition éphémère : 7 souvenirs rapportés par les visiteurs');
    expect(enteteMur(1)).toBe('Exposition éphémère : 1 souvenir rapporté par un visiteur');
    expect(enteteMur(0)).toBe('Exposition éphémère : les souvenirs rapportés par les visiteurs');
    expect(enteteMur(null)).toBe(enteteMur(0));
    expect(enteteMur(2.5)).toBe(enteteMur(0));
  });
  it('dessinerMur écrit ce compte dans l’en-tête', () => {
    const p = new Papier();
    dessinerMur(p, 2048, 512, [], 3);
    expect(p.traces.filter((x) => x.quoi === 'fillText').map((x) => x.t)).toContain('Exposition éphémère : 3 souvenirs rapportés par les visiteurs');
  });
});

describe('dessinerMur', () => {
  it('écrit l’en-tête puis la phrase d’attente quand le mur est vide', () => {
    const p = new Papier();
    expect(dessinerMur(p, 2048, 512, [])).toBe(0);
    const t = ecrits(p);
    expect(t[0]).toBe('Ton souvenir du futur');
    expect(t).toContain(VIDE);
    expect(dessinerMur(new Papier(), 2048, 512, null)).toBe(0);
  });
  it('dessine au plus douze cartels', () => {
    const p = new Papier();
    expect(dessinerMur(p, 2048, 512, Array.from({ length: 20 }, (_, i) => souvenir(i)))).toBe(12);
    expect(ecrits(p)).toContain('Une classe de CM2 de Brest');
  });
});
