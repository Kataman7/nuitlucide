// Tests de www/musee/moteur/editions3d.js : les textes d'une plaque (fonction pure), la coupure aux
// mots, le dessin de la toile (faux contexte 2D qui mesure le texte), et la plaque 3D en Node,
// sans canvas, puis avec un faux document.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CARTE, apresPolices, couperLignes, creerCarteEdition, dessinerCarte, texteEdition } from '../../www/musee/moteur/editions3d.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

// faux contexte 2D : note les appels, garde les propriétés, et mesure un texte à 0,5 em par caractère
function enregistreur() {
  const appels = [];
  const etat = { font: '10px sans-serif' };
  const taille = () => Number(/(\d+)px/.exec(etat.font)[1]);
  return new Proxy(etat, {
    get(cible, nom) {
      if (nom === 'appels') return appels;
      if (nom === 'measureText') return (t) => ({ width: t.length * taille() * 0.5 });
      if (nom in cible) return cible[nom];
      return (...args) => appels.push([nom, args, cible.fillStyle, cible.font]);
    },
    set(cible, nom, valeur) {
      cible[nom] = valeur;
      return true;
    },
  });
}

const textes = (ctx) => ctx.appels.filter(([n]) => n === 'fillText').map(([, [t, x, y], couleur, police]) => ({ t, x, y, couleur, police }));

// faux document : chaque canvas rend son faux contexte ; fonts.load facultatif
function document2D(fonts) {
  const toiles = [];
  return {
    toiles,
    fonts,
    createElement() {
      const ctx = enregistreur();
      const c = { ctx, getContext: () => ctx };
      toiles.push(c);
      return c;
    },
  };
}

const E2007 = { annee: 2007, edition: 1, theme: 'Le défi d’une nuit, un projet de folie, votre seul ennui : le lever du soleil', participants: 202, equipes: 23 };

describe('texteEdition', () => {
  it('compose l’année, le rang, le thème et les chiffres', () => {
    expect(texteEdition(E2007)).toEqual({
      annee: '2007',
      rang: '1re édition',
      theme: E2007.theme,
      chiffres: '202 participants · 23 équipes',
    });
    expect(texteEdition({ annee: 2008, edition: 2 }).rang).toBe('2e édition');
    expect(texteEdition({ annee: 2026, edition: 20 }).rang).toBe('20e édition');
  });

  it('groupe les milliers par une espace fine insécable et accorde au singulier', () => {
    expect(texteEdition({ annee: 2024, participants: 6027, equipes: 904 }).chiffres).toBe('6 027 participants · 904 équipes');
    expect(texteEdition({ annee: 1, participants: 1234567, equipes: 1 }).chiffres).toBe('1 234 567 participants · 1 équipe');
    expect(texteEdition({ annee: 1, participants: 12 }).chiffres).toBe('12 participants');
    expect(texteEdition({ annee: 1, equipes: 3 }).chiffres).toBe('3 équipes');
  });

  it('laisse à null ce qui manque', () => {
    expect(texteEdition({ annee: 2025, edition: 19, theme: null, participants: null, equipes: null })).toEqual({
      annee: '2025',
      rang: '19e édition',
      theme: null,
      chiffres: null,
    });
    expect(texteEdition({ annee: 2007 })).toEqual({ annee: '2007', rang: null, theme: null, chiffres: null });
    expect(texteEdition({ annee: 2007, edition: 0, theme: '   ' })).toEqual({ annee: '2007', rang: null, theme: null, chiffres: null });
    expect(texteEdition({ edition: 1.5 })).toEqual({ annee: '', rang: null, theme: null, chiffres: null });
    expect(texteEdition()).toEqual({ annee: '', rang: null, theme: null, chiffres: null });
    expect(texteEdition(null).annee).toBe('');
  });
});

describe('couperLignes', () => {
  // 10 px par caractère
  const ctx = { measureText: (t) => ({ width: t.length * 10 }) };

  it('coupe aux mots sans dépasser la largeur', () => {
    const lignes = couperLignes(ctx, 'Le défi d’une nuit, un projet de folie', 120, 10);
    expect(lignes).toEqual(['Le défi', 'd’une nuit,', 'un projet de', 'folie']);
    for (const l of lignes) expect(l.length * 10).toBeLessThanOrEqual(120);
    expect(couperLignes(ctx, '  court\n ', 120)).toEqual(['court']);
  });

  it('garde ensemble les mots liés par une espace insécable', () => {
    expect(couperLignes(ctx, 'Nuit « sociable » ici', 100, 3)).toEqual(['Nuit', '« sociable »', 'ici']);
  });

  it('termine par « … » au-delà du nombre de lignes, sans ponctuation orpheline', () => {
    const lignes = couperLignes(ctx, 'aaa bbb, ccc ddd eee fff', 80, 2);
    expect(lignes).toEqual(['aaa bbb,', 'ccc ddd…']);
    // la dernière ligne raccourcie aux mots pour laisser la place
    expect(couperLignes(ctx, 'aaaa bbb cccc dddd', 80, 1)).toEqual(['aaaa…']);
    expect(couperLignes(ctx, 'aaa bb, cc dd', 70, 1)).toEqual(['aaa bb…']);
  });

  it('laisse un mot trop long sur sa propre ligne, et rend une liste vide sans texte', () => {
    expect(couperLignes(ctx, 'interminablement court', 50, 3)).toEqual(['interminablement', 'court']);
    expect(couperLignes(ctx, '', 50, 3)).toEqual([]);
    expect(couperLignes(ctx, null, 50, 3)).toEqual([]);
    expect(couperLignes(ctx, 'un deux', 50, 0)).toEqual([]);
  });
});

describe('dessinerCarte', () => {
  it('dessine sur fond nuit l’année en grand, le rang, un filet, le thème sur 3 lignes et les chiffres', () => {
    const ctx = enregistreur();
    dessinerCarte(ctx, 512, 372, texteEdition({ ...E2007, theme: `${E2007.theme} ${E2007.theme}` }));
    const [fond] = ctx.appels;
    expect(fond).toEqual(['fillRect', [0, 0, 512, 372], '#121826', '10px sans-serif']);
    const t = textes(ctx);
    expect(t[0].t).toBe('2007');
    expect(t[0].couleur).toBe('#D9DFE8');
    expect(t[0].police).toMatch(/^640 \d+px 'Commissioner Variable', sans-serif$/);
    expect(t[1].t).toBe('1re édition');
    expect(t[1].couleur).toBe('#8D98AC');
    const theme = t.slice(2, -1);
    expect(theme).toHaveLength(3);
    expect(theme.at(-1).t.endsWith('…')).toBe(true);
    for (const l of theme) {
      expect(l.couleur).toBe('#D9DFE8');
      expect(l.t.length * Number(/(\d+)px/.exec(l.police)[1]) * 0.5).toBeLessThanOrEqual(512 - 2 * l.x);
    }
    const chiffres = t.at(-1);
    expect(chiffres.t).toBe('202 participants · 23 équipes');
    expect(chiffres.couleur).toBe('#8D98AC');
    // de haut en bas, dans la toile, calé à gauche
    const ys = t.map((x) => x.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(ys.at(-1)).toBeLessThan(372);
    for (const x of t) expect(x.x).toBe(t[0].x);
    // l’année est la plus grande
    const px = (p) => Number(/(\d+)px/.exec(p)[1]);
    for (const x of t.slice(1)) expect(px(x.police)).toBeLessThan(px(t[0].police) / 2);
    // un filet entre le rang et le thème
    const filet = ctx.appels.filter(([n]) => n === 'fillRect')[1];
    expect(filet[2]).toBe('#1C2435');
    expect(filet[1][1]).toBeGreaterThan(t[1].y);
    expect(filet[1][1]).toBeLessThan(theme[0].y);
  });

  it('dessine l’année seule quand l’édition n’a qu’une année', () => {
    const ctx = enregistreur();
    dessinerCarte(ctx, 512, 372, texteEdition({ annee: 2030 }));
    const t = textes(ctx);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ t: '2030', y: 186, couleur: '#D9DFE8' });
    expect(ctx.textBaseline).toBe('middle');
    expect(ctx.appels.filter(([n]) => n === 'fillRect')).toHaveLength(1);
  });

  it('se passe du rang, du thème ou des chiffres manquants', () => {
    const ctx = enregistreur();
    dessinerCarte(ctx, 512, 372, texteEdition({ annee: 2025, participants: 6177, equipes: 903 }));
    expect(textes(ctx).map((x) => x.t)).toEqual(['2025', '6 177 participants · 903 équipes']);
    const sansChiffres = enregistreur();
    dessinerCarte(sansChiffres, 512, 372, texteEdition({ annee: 2014, edition: 8, theme: 'La Nuit au service de l’Humanité' }));
    expect(textes(sansChiffres).map((x) => x.t)).toEqual(['2014', '8e édition', 'La Nuit au service de l’Humanité']);
  });
});

describe('creerCarteEdition', () => {
  const lambertEquipee = (m) => m.isMeshLambertMaterial && m.customProgramCacheKey() === 'torche';

  it('construit en Node, sans canvas, une plaque murale encadrée de laiton, face vers +z', () => {
    const g = creerCarteEdition(E2007, creerTorche());
    expect(g).toBeInstanceOf(THREE.Group);
    expect(g.name).toBe('edition:2007');
    const plaque = g.getObjectByName('plaque');
    const cadre = g.getObjectByName('cadre');
    const dos = g.getObjectByName('dos');
    expect(plaque.geometry.parameters).toMatchObject({ width: 1.1, height: 0.8 });
    expect(plaque.material.map).toBeNull();
    expect(plaque.material.color.getHexString()).toBe('121826');
    // face vers +z, devant le dos
    plaque.geometry.computeVertexNormals();
    expect(plaque.geometry.getAttribute('normal').getZ(0)).toBe(1);
    dos.geometry.computeBoundingBox();
    expect(plaque.position.z).toBeGreaterThan(dos.geometry.boundingBox.max.z);
    expect(dos.geometry.boundingBox.min.z).toBeCloseTo(0);
    // cadre fin autour de la plaque, en un seul maillage
    cadre.geometry.computeBoundingBox();
    const b = cadre.geometry.boundingBox;
    expect(b.max.x - b.min.x).toBeCloseTo(CARTE.largeur + 2 * CARTE.cadre);
    expect(b.max.y - b.min.y).toBeCloseTo(CARTE.hauteur + 2 * CARTE.cadre);
    expect(b.max.z).toBeGreaterThan(plaque.position.z);
    expect(CARTE.cadre).toBeLessThan(0.04);
    expect(cadre.material.color.getHex()).toBe(0xb08d4a);
    // tout est éclairé par la lampe, sans lumière three
    let lumieres = 0;
    g.traverse((o) => {
      if (o.isLight) lumieres++;
      if (o.isMesh) expect(lambertEquipee(o.material)).toBe(true);
    });
    expect(lumieres).toBe(0);
  });

  it('dessine la texture 512 × 372 avec un document, et la redessine quand les polices sont là', async () => {
    let fini;
    const pret = new Promise((r) => {
      fini = r;
    });
    const load = vi.fn(() => pret);
    const doc = document2D({ load });
    const g = creerCarteEdition(E2007, creerTorche(), { doc });
    expect(doc.toiles).toHaveLength(1);
    const [c] = doc.toiles;
    expect([c.width, c.height]).toEqual([512, 372]);
    const plaque = g.getObjectByName('plaque');
    const tex = plaque.material.map;
    expect(tex).toBeInstanceOf(THREE.CanvasTexture);
    expect(tex.image).toBe(c);
    // les lettres luisent à peine dans le noir
    expect(plaque.material.emissiveMap).toBe(tex);
    expect(plaque.material.emissiveIntensity).toBeGreaterThan(0);
    expect(plaque.material.emissiveIntensity).toBeLessThan(0.3);
    expect(textes(c.ctx).map((x) => x.t)).toContain('2007');
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[0][0]).toContain('Commissioner Variable');
    expect(load.mock.calls[1][0]).toContain('Atkinson Hyperlegible Next Variable');
    const avant = textes(c.ctx).length;
    const version = tex.version;
    fini();
    await new Promise((r) => setTimeout(r, 0));
    expect(textes(c.ctx).length).toBe(avant * 2);
    expect(tex.version).toBeGreaterThan(version);
  });

  it('se passe des polices introuvables ou d’un document sans fonts', async () => {
    const doc = document2D({ load: () => Promise.reject(new Error('absente')) });
    const g = creerCarteEdition({ annee: 2040 }, creerTorche(), { doc });
    const [c] = doc.toiles;
    await new Promise((r) => setTimeout(r, 0));
    expect(textes(c.ctx).map((x) => x.t)).toEqual(['2040']);
    expect(g.getObjectByName('plaque').material.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(() => creerCarteEdition({ annee: 2041 }, creerTorche(), { doc: document2D() })).not.toThrow();
  });
});

describe('apresPolices', () => {
  it('rend null sans document ou sans fonts.load', () => {
    const rappel = vi.fn();
    expect(apresPolices(null, ['x'], rappel)).toBeNull();
    expect(apresPolices({}, ['x'], rappel)).toBeNull();
    expect(apresPolices({ fonts: {} }, ['x'], rappel)).toBeNull();
    expect(rappel).not.toHaveBeenCalled();
  });

  it('appelle le rappel une fois toutes les polices chargées, et avale un rappel qui échoue', async () => {
    const rappel = vi.fn();
    await apresPolices({ fonts: { load: async () => [] } }, ['a', 'b'], rappel);
    expect(rappel).toHaveBeenCalledTimes(1);
    const casse = vi.fn(() => {
      throw new Error('toile perdue');
    });
    await expect(apresPolices({ fonts: { load: async () => [] } }, ['a'], casse)).resolves.toBeUndefined();
    expect(casse).toHaveBeenCalledTimes(1);
  });
});
