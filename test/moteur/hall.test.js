// Tests de www/musee/moteur/hall.js : le plan, les œuvres, les textures dessinées (faux contexte 2D),
// la construction du musée en Node sans canvas puis avec un faux document, et le rai de lune.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ARCHE,
  HAUTEUR_SOCLE,
  HAUTEUR_SUSPENDU,
  OEUVRES,
  PLAN,
  construireMusee,
  creerHorloge,
  creerOeuvre,
  creerRaiDeLune,
  dessinerDalles,
  dessinerEnseigne,
  dessinerEtoiles,
  dessinerHalo,
  dessinerMur,
  dessinerTableau,
  dessinerVerre,
  dessinerVerriere,
  formeArcades,
  plafondPerce,
  VERRIERE,
  poserOeuvre,
  toile,
} from '../../www/musee/moteur/hall.js';
import { creerTorche, installerTorche } from '../../www/musee/moteur/torche.js';

// faux contexte 2D : accepte tous les appels et les note ; les dégradés notent leurs arrêts de couleur
function fauxContexte() {
  const appels = [];
  const proprietes = {};
  const degrades = [];
  const fabriqueDegrade = (type) => (...args) => {
    const g = {
      type,
      args,
      arrets: [],
      addColorStop(o, c) {
        this.arrets.push([o, c]);
      },
    };
    degrades.push(g);
    appels.push([type, args]);
    return g;
  };
  return new Proxy(
    {},
    {
      get(_, nom) {
        if (nom === 'appels') return appels;
        if (nom === 'degrades') return degrades;
        if (nom in proprietes) return proprietes[nom];
        if (nom === 'createLinearGradient' || nom === 'createRadialGradient') return fabriqueDegrade(nom);
        return (...args) => {
          appels.push([nom, args]);
        };
      },
      set(_, nom, valeur) {
        proprietes[nom] = valeur;
        appels.push([`=${String(nom)}`, valeur]);
        return true;
      },
    },
  );
}

const appelsDe = (ctx, nom) => ctx.appels.filter(([n]) => n === nom);

// faux document : chaque canvas rend un faux contexte 2D
function fauxDocument() {
  const toiles = [];
  return {
    toiles,
    createElement(tag) {
      const c = { tag, ctx: fauxContexte(), getContext: (type) => (type === '2d' ? c.ctx : null) };
      toiles.push(c);
      return c;
    },
  };
}

const lambertEquipee = (m) => m.isMeshLambertMaterial && m.customProgramCacheKey() === 'torche';

// œuvres posées dans le hall (les autres sont placées par le plan du musée)
const DU_HALL = OEUVRES.filter((o) => o.salle === 'hall');

describe('PLAN', () => {
  const salle = (id) => PLAN.salles.find((s) => s.id === id);

  it('décrit le hall et ses murs (les autres salles viennent du plan du musée)', () => {
    expect(PLAN.salles.map((s) => s.id)).toEqual(['hall']);
    for (const s of PLAN.salles) {
      expect(s.x1).toBeGreaterThan(s.x0);
      expect(s.z1).toBeGreaterThan(s.z0);
      expect(s.hauteur).toBeGreaterThan(PLAN.porte.hauteur);
      expect(s.nom).toBeTruthy();
    }
    for (const m of PLAN.murs) {
      expect(salle(m.salle)).toBeDefined();
      // murs axe-alignés
      expect(m.x0 === m.x1 || m.z0 === m.z1).toBe(true);
    }
  });

  it('laisse dans le mur sud du hall une ouverture de la largeur de la porte', () => {
    const sud = PLAN.murs.filter((m) => m.salle === 'hall' && m.z0 === PLAN.porte.z && m.z1 === PLAN.porte.z);
    expect(sud).toHaveLength(2);
    const [gauche, droite] = sud.sort((a, b) => a.x0 - b.x0);
    expect(droite.x0 - gauche.x1).toBeCloseTo(PLAN.porte.largeur);
    expect((gauche.x1 + droite.x0) / 2).toBeCloseTo(PLAN.porte.x);
  });

  it('fait partir le visiteur dans le hall, loin des murs et des socles', () => {
    const { depart } = PLAN;
    const hall = salle('hall');
    expect(depart.x).toBeGreaterThan(hall.x0);
    expect(depart.x).toBeLessThan(hall.x1);
    expect(depart.z).toBeGreaterThan(hall.z0);
    expect(depart.z).toBeLessThan(hall.z1);
    const { boites } = construireMusee({ torche: creerTorche(), doc: null });
    for (const b of boites) {
      const cx = Math.min(Math.max(depart.x, b.minX), b.maxX);
      const cz = Math.min(Math.max(depart.z, b.minZ), b.maxZ);
      expect(Math.hypot(depart.x - cx, depart.z - cz)).toBeGreaterThan(0.32);
    }
  });
});

describe('OEUVRES', () => {
  it('a des identifiants uniques', () => {
    const ids = OEUVRES.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('donne à chaque œuvre un titre, une année et un résumé', () => {
    for (const o of OEUVRES) {
      expect(typeof o.titre).toBe('string');
      expect(o.titre.length).toBeGreaterThan(5);
      expect(Number.isInteger(o.annee)).toBe(true);
      expect(typeof o.resume).toBe('string');
      expect(o.resume.length).toBeGreaterThan(20);
      expect(['reelle', 'futur']).toContain(o.type);
    }
  });

  it('place chaque œuvre du hall à l’écart des murs', () => {
    for (const o of OEUVRES.filter((x) => x.salle === 'hall')) {
      const s = PLAN.salles.find((x) => x.id === o.salle);
      expect(s, o.id).toBeDefined();
      expect(o.x - 0.4).toBeGreaterThan(s.x0 + PLAN.epaisseur);
      expect(o.x + 0.4).toBeLessThan(s.x1 - PLAN.epaisseur);
      expect(o.z - 0.4).toBeGreaterThan(s.z0 + PLAN.epaisseur);
      expect(o.z + 0.4).toBeLessThan(s.z1 - PLAN.epaisseur);
    }
  });

  it('ne date du futur que les œuvres de type « futur »', () => {
    for (const o of OEUVRES) {
      if (o.type === 'futur') expect(o.annee).toBeGreaterThan(2026);
      else expect(o.annee).toBeLessThanOrEqual(2026);
    }
  });
});

describe('toile', () => {
  it('rend null sans document, sans canvas ou sans contexte 2D', () => {
    const dessiner = () => {
      throw new Error('ne doit pas dessiner');
    };
    expect(toile(8, 8, dessiner, undefined)).toBeNull();
    expect(toile(8, 8, dessiner, {})).toBeNull();
    expect(toile(8, 8, dessiner, { createElement: () => ({}) })).toBeNull();
    expect(toile(8, 8, dessiner, { createElement: () => ({ getContext: () => null }) })).toBeNull();
    // en Node, le document global n’existe pas
    expect(globalThis.document).toBeUndefined();
    expect(toile(8, 8, dessiner)).toBeNull();
  });

  it('dessine dans un canvas à la taille demandée et en fait une texture sRGB', () => {
    const doc = fauxDocument();
    const vus = [];
    const t = toile(64, 32, (ctx, l, h) => vus.push([ctx, l, h]), doc);
    expect(t).toBeInstanceOf(THREE.CanvasTexture);
    const c = doc.toiles[0];
    expect([c.width, c.height]).toEqual([64, 32]);
    expect(vus).toHaveLength(1);
    expect(vus[0][0]).toBe(c.ctx);
    expect(vus[0].slice(1)).toEqual([64, 32]);
    expect(t.image).toBe(c);
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(t.anisotropy).toBe(4);
  });
});

describe('dessins', () => {
  it('dessinerDalles : 16 dalles teintées, des veines et la grille des joints', () => {
    const ctx = fauxContexte();
    dessinerDalles(ctx, 1024, 1024);
    const dalles = appelsDe(ctx, 'fillRect');
    expect(dalles).toHaveLength(16);
    expect(dalles[0][1]).toEqual([0, 0, 256, 256]);
    expect(appelsDe(ctx, 'bezierCurveTo')).toHaveLength(16);
    expect(appelsDe(ctx, 'stroke')).toHaveLength(16 + 5);
    const couleurs = appelsDe(ctx, '=fillStyle').map(([, v]) => v);
    for (const c of couleurs) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    // teintes variées mais déterministes
    expect(new Set(couleurs).size).toBeGreaterThan(4);
    const encore = fauxContexte();
    dessinerDalles(encore, 1024, 1024);
    expect(encore.appels).toEqual(ctx.appels);
    // base blanche : aucune composante ne dépasse #ffffff
    const blanc = fauxContexte();
    dessinerDalles(blanc, 64, 64, 0xffffff);
    for (const [, c] of appelsDe(blanc, '=fillStyle')) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('dessinerMur : dégradé, lambris, cimaise et plinthe en bas', () => {
    const ctx = fauxContexte();
    dessinerMur(ctx, 64, 650);
    expect(ctx.degrades).toHaveLength(1);
    expect(ctx.degrades[0].args).toEqual([0, 0, 0, 650]);
    expect(ctx.degrades[0].arrets).toHaveLength(2);
    const rects = appelsDe(ctx, 'fillRect').map(([, a]) => a);
    expect(rects).toHaveLength(4);
    expect(rects[0]).toEqual([0, 0, 64, 650]);
    // lambris jusqu’à 1,1 m sur 6,5 m : il touche le bas de la texture
    expect(rects[1][1] + rects[1][3]).toBeCloseTo(650);
    expect(rects[1][3]).toBeCloseTo(110);
    // plinthe de 16 cm
    expect(rects[3][3]).toBeCloseTo(16);
  });

  it('dessinerTableau : un dégradé, 14 taches, une ligne d’horizon ; propre à chaque graine', () => {
    const a = fauxContexte();
    dessinerTableau(a, 512, 384, 3);
    expect(a.degrades[0].arrets).toHaveLength(3);
    expect(appelsDe(a, 'arc')).toHaveLength(14);
    expect(appelsDe(a, 'lineTo').length).toBeGreaterThanOrEqual(12);
    const b = fauxContexte();
    dessinerTableau(b, 512, 384, 3);
    expect(JSON.stringify(b.appels)).toBe(JSON.stringify(a.appels));
    const c = fauxContexte();
    dessinerTableau(c, 512, 384, 8);
    expect(c.degrades[0].arrets[0][1]).not.toBe(a.degrades[0].arrets[0][1]);
    // graine par défaut
    const d = fauxContexte();
    dessinerTableau(d, 100, 100);
    expect(appelsDe(d, 'arc')).toHaveLength(14);
  });

  it('dessinerEtoiles : un fond nuit et 900 étoiles dans la toile', () => {
    const ctx = fauxContexte();
    dessinerEtoiles(ctx, 1024, 512);
    const arcs = appelsDe(ctx, 'arc').map(([, a]) => a);
    expect(arcs).toHaveLength(900);
    for (const [x, y, r] of arcs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1024);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(512);
      expect(r).toBeGreaterThanOrEqual(0.4);
      expect(r).toBeLessThanOrEqual(2.6);
    }
  });

  it('dessinerVerriere : un ciel et une résille de 7 × 7 barreaux', () => {
    const ctx = fauxContexte();
    dessinerVerriere(ctx, 256, 256);
    expect(appelsDe(ctx, 'fillRect')).toHaveLength(1 + 14);
  });

  it('dessinerEnseigne : le nom en capitales espacées, centré', () => {
    const ctx = fauxContexte();
    dessinerEnseigne(ctx, 1024, 128, 'Espace');
    expect(appelsDe(ctx, 'fillText')).toEqual([['fillText', ['E S P A C E', 512, 64]]]);
    expect(ctx.font).toContain(`${Math.round(128 * 0.42)}px`);
    expect(ctx.textAlign).toBe('center');
    expect(ctx.textBaseline).toBe('middle');
  });

  it('dessinerHalo : un dégradé radial qui s’éteint au bord', () => {
    const ctx = fauxContexte();
    dessinerHalo(ctx, 128, 128);
    const [g] = ctx.degrades;
    expect(g.type).toBe('createRadialGradient');
    expect(g.args).toEqual([64, 64, 0, 64, 64, 64]);
    expect(g.arrets.at(-1)).toEqual([1, 'rgba(255,255,255,0)']);
    expect(appelsDe(ctx, 'fillRect')).toEqual([['fillRect', [0, 0, 128, 128]]]);
  });
});

describe('creerOeuvre', () => {
  // uniformes que la matière d’une pièce reçoit à la compilation
  const uniformesDe = (materiau) => {
    const s = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>' };
    materiau.onBeforeCompile(s);
    return s.uniforms;
  };

  it('assemble chaque forme sur son socle, avec des matières branchées sur la lampe', () => {
    const torche = creerTorche();
    for (const o of OEUVRES) {
      const oe = creerOeuvre(o, torche);
      expect(oe.oeuvre).toBe(o);
      expect(oe.groupe.name).toBe(`oeuvre:${o.id}`);
      expect(oe.groupe.position.toArray()).toEqual([o.x, 0, o.z]);
      expect(oe.centre.toArray()).toEqual([o.x, HAUTEUR_SOCLE + 0.75, o.z]);
      expect(oe.rayon).toBe(0.55);
      expect(lambertEquipee(oe.materiau)).toBe(true);
      expect(oe.materiau.color.getHex()).toBe(o.couleur);
      // sans halo : seulement la forme
      expect(oe.groupe.children).toHaveLength(1);
      const forme = oe.groupe.children[0];
      expect(forme.position.y).toBe(HAUTEUR_SOCLE);
      expect(forme.children.length).toBeGreaterThan(0);
      for (const piece of forme.children) {
        expect(piece.isMesh).toBe(true);
        expect(lambertEquipee(piece.material)).toBe(true);
        // toutes les matières d’une œuvre se réveillent ensemble
        expect(uniformesDe(piece.material).uEveil).toBe(oe.uEveil);
      }
    }
  });

  it('donne une matière secondaire aux pièces marquées, partagée entre elles, la matière de l’œuvre aux autres', () => {
    const torche = creerTorche();
    let marquees = 0;
    for (const o of OEUVRES) {
      const oe = creerOeuvre(o, torche);
      const parMatiere = new Map();
      for (const piece of oe.groupe.children[0].children) {
        const nom = piece.geometry.userData.matiere;
        if (!nom) {
          expect(piece.material).toBe(oe.materiau);
          continue;
        }
        marquees++;
        expect(piece.material).not.toBe(oe.materiau);
        if (parMatiere.has(nom)) expect(piece.material).toBe(parMatiere.get(nom));
        parMatiere.set(nom, piece.material);
      }
    }
    expect(marquees).toBeGreaterThan(0);
  });

  it('pose derrière l’anneau du trou noir un disque presque noir', () => {
    const oe = creerOeuvre(OEUVRES.find((x) => x.forme === 'anneau'), creerTorche());
    const [anneau, ombre] = oe.groupe.children[0].children;
    expect(anneau.material).toBe(oe.materiau);
    expect(anneau.geometry.type).toBe('TorusGeometry');
    expect(ombre.geometry.type).toBe('CircleGeometry');
    expect(ombre.material).not.toBe(oe.materiau);
    expect(ombre.material.color.getHSL({}).l).toBeLessThan(0.05);
    ombre.geometry.computeBoundingBox();
    expect(ombre.geometry.boundingBox.max.z).toBeLessThan(0);
  });

  it('se rabat sur un cube pour une forme inconnue', () => {
    const oe = creerOeuvre({ ...OEUVRES[0], id: 'mystere', forme: 'inconnue' }, creerTorche());
    const [piece] = oe.groupe.children[0].children;
    expect(piece.geometry.type).toBe('BoxGeometry');
  });

  it('déforme la comète de façon déterministe', () => {
    const o = { id: 'comete-essai', forme: 'comete', couleur: 0xb9a48a, x: 0, z: 0 };
    const a = creerOeuvre(o, creerTorche()).groupe.children[0].children[0].geometry;
    const b = creerOeuvre(o, creerTorche()).groupe.children[0].children[0].geometry;
    expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array));
    a.computeBoundingBox();
    // allongée en x
    expect(a.boundingBox.max.x - a.boundingBox.min.x).toBeGreaterThan(a.boundingBox.max.y - a.boundingBox.min.y);
  });

  it('a un reflet plus marqué que le réglage par défaut des matières', () => {
    const torche = creerTorche();
    const oe = creerOeuvre(OEUVRES[1], torche);
    const parDefaut = uniformesDe(installerTorche(new THREE.MeshLambertMaterial(), torche)).uBrillance.value;
    const brillance = uniformesDe(oe.materiau).uBrillance.value;
    expect(brillance.y).toBeGreaterThan(parDefaut.y);
  });

  it('maj() anime l’éveil : lueur propre, rotation, flottement et halo', () => {
    const halo = new THREE.Texture();
    const o = OEUVRES.find((x) => x.forme === 'helice');
    const oe = creerOeuvre(o, creerTorche(), { halo });
    const [forme, sprite] = oe.groupe.children;
    expect(sprite).toBeInstanceOf(THREE.Sprite);
    expect(sprite.material.map).toBe(halo);
    expect(sprite.material.blending).toBe(THREE.AdditiveBlending);
    expect(sprite.material.opacity).toBe(0);
    expect(sprite.position.y).toBeCloseTo(HAUTEUR_SOCLE + 0.8);

    // endormie, dans le noir : aucune lueur, rotation lente, ni flottement ni halo
    oe.maj({ eveil: 0, progres: 0 }, 1, 2);
    expect(oe.uEveil.value).toBe(0);
    expect(oe.materiau.emissiveIntensity).toBe(0);
    const lente = forme.rotation.y;
    expect(lente).toBeGreaterThan(0);
    expect(forme.position.y).toBe(HAUTEUR_SOCLE);
    expect(sprite.material.opacity).toBe(0);

    // éclairée sans être réveillée : une lueur qui annonce le réveil
    oe.maj({ eveil: 0, progres: 1 }, 0, 2);
    const annonce = oe.materiau.emissiveIntensity;
    expect(annonce).toBeGreaterThan(0);

    // réveillée : lueur plus forte, rotation plus vive, flottement, halo
    oe.maj({ eveil: 1, progres: 1 }, 1, 1);
    expect(oe.uEveil.value).toBe(1);
    expect(oe.materiau.emissiveIntensity).toBeGreaterThan(annonce);
    expect(forme.rotation.y - lente).toBeGreaterThan(lente);
    expect(forme.position.y).not.toBe(HAUTEUR_SOCLE);
    expect(Math.abs(forme.position.y - HAUTEUR_SOCLE)).toBeLessThan(0.1);
    expect(sprite.material.opacity).toBeGreaterThan(0);
    expect(sprite.material.opacity).toBeLessThanOrEqual(1);
  });

  it('maj() : l’anneau reste de face et respire', () => {
    const oe = creerOeuvre(OEUVRES.find((x) => x.forme === 'anneau'), creerTorche());
    const [forme] = oe.groupe.children;
    oe.maj({ eveil: 0, progres: 0 }, 0.5, 1);
    expect(forme.rotation.y).toBe(0);
    expect(forme.scale.x).toBe(1);
    oe.maj({ eveil: 1, progres: 1 }, 0.5, 0.5);
    expect(forme.rotation.y).toBe(0);
    expect(forme.scale.x).not.toBe(1);
    expect(forme.scale.x).toBeCloseTo(forme.scale.y);
    expect(forme.scale.x).toBeCloseTo(forme.scale.z);
    expect(Math.abs(forme.scale.x - 1)).toBeLessThan(0.1);
  });

  it('maj() : le miroir hexagonal oscille sans tourner sur lui-même', () => {
    const oe = creerOeuvre(OEUVRES.find((x) => x.forme === 'hexagones'), creerTorche());
    const [forme] = oe.groupe.children;
    oe.maj({ eveil: 0, progres: 0 }, 0.5, 2);
    expect(forme.rotation.y).toBe(0);
    oe.maj({ eveil: 1, progres: 0 }, 0.5, 2);
    const angle = forme.rotation.y;
    expect(angle).not.toBe(0);
    expect(Math.abs(angle)).toBeLessThan(Math.PI / 4);
    // même instant, même angle : pas de cumul d’une image à l’autre
    oe.maj({ eveil: 1, progres: 0 }, 0.5, 2);
    expect(forme.rotation.y).toBe(angle);
  });

  it('maj() fonctionne sans halo', () => {
    const oe = creerOeuvre(OEUVRES[2], creerTorche());
    expect(() => oe.maj({ eveil: 0.5, progres: 0.2 }, 0.1, 3)).not.toThrow();
    expect(oe.uEveil.value).toBe(0.5);
  });
});

describe('poserOeuvre', () => {
  it('suspend une œuvre sous le plafond : un câble, ni socle ni obstacle', () => {
    const { kit } = construireMusee({ torche: creerTorche() });
    const o = { id: 'x', x: 2, z: -3, forme: 'visuel', support: 'suspendu', couleur: 0xffffff };
    const p = poserOeuvre(kit, o);
    expect(p.boites).toHaveLength(0);
    const [cable, groupe] = p.objets;
    expect(cable.geometry).toBe(kit.cableGeo);
    expect(cable.position.toArray()).toEqual([2, HAUTEUR_SUSPENDU + 0.6, -3]);
    expect(groupe.children[0].position.y).toBe(HAUTEUR_SUSPENDU);
    expect(p.oeuvre.centre.y).toBeCloseTo(HAUTEUR_SUSPENDU + 0.75, 6);
    // sur socle : un obstacle
    expect(poserOeuvre(kit, { ...o, support: 'socle' }).boites).toHaveLength(1);
  });
});

describe('construireMusee', () => {
  const meshes = (racine) => {
    const l = [];
    racine.traverse((o) => {
      if (o.isMesh) l.push(o);
    });
    return l;
  };

  it('construit le bâtiment en Node, sans canvas : aucune texture, tout éclairé par la lampe', () => {
    const torche = creerTorche();
    const musee = construireMusee({ torche });
    expect(musee.racine.name).toBe('musee');
    expect(musee.depart).toBe(PLAN.depart);
    expect(musee.murs).toHaveLength(PLAN.murs.length);
    // une boîte de collision par mur et par socle
    expect(musee.boites).toHaveLength(PLAN.murs.length + DU_HALL.length);
    expect(musee.oeuvres.map((o) => o.oeuvre.id)).toEqual(DU_HALL.map((o) => o.id));
    const sol = musee.racine.getObjectByName('sol:hall');
    expect(sol.material.map).toBeNull();
    expect(musee.racine.getObjectByName('rai-de-lune')).toBeDefined();
    // sans canvas : pas de halo, donc pas de sprite
    let sprites = 0;
    musee.racine.traverse((o) => {
      if (o.isSprite) sprites++;
    });
    expect(sprites).toBe(0);
    // aucune lumière three ; toutes les matières Lambert passent par la lampe
    let lumieres = 0;
    musee.racine.traverse((o) => {
      if (o.isLight) lumieres++;
    });
    expect(lumieres).toBe(0);
    // une veilleuse par socle, dessus du socle
    const veilleuses = meshes(musee.racine).filter((m) => m.geometry.type === 'PlaneGeometry' && Math.abs(m.position.y - HAUTEUR_SOCLE) < 0.01);
    expect(veilleuses).toHaveLength(DU_HALL.length);
    expect(veilleuses.map((v) => [v.parent.position.x, v.parent.position.z])).toEqual(DU_HALL.map((o) => [o.x, o.z]));
    for (const v of veilleuses) {
      expect(v.position.y).toBeGreaterThan(HAUTEUR_SOCLE);
      // elle luit d’elle-même, faiblement
      expect(v.material.emissive.getHex()).not.toBe(0);
      expect(v.material.emissiveIntensity).toBeGreaterThan(0);
      expect(v.material.emissiveIntensity).toBeLessThan(0.5);
    }
    // le sol poli a un reflet plus marqué que le réglage par défaut
    const reflet = (m) => {
      const s = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      m.onBeforeCompile(s);
      return s.uniforms.uBrillance.value;
    };
    expect(reflet(sol.material).y).toBeGreaterThan(reflet(installerTorche(new THREE.MeshLambertMaterial(), torche)).y);
    const lambert = meshes(musee.racine).filter((m) => m.material.isMeshLambertMaterial);
    expect(lambert.length).toBeGreaterThan(30);
    for (const m of lambert) expect(lambertEquipee(m.material)).toBe(true);
  });

  it('place sous la verrière la flaque de lune que les matières reçoivent', () => {
    const torche = creerTorche();
    const musee = construireMusee({ torche, doc: null });
    const [rai] = musee.racine.getObjectByName('rai-de-lune').children;
    const lune = torche.uniforms.uLune.value;
    expect([lune.x, lune.y]).toEqual([rai.position.x, rai.position.z]);
  });

  it('perce les murs latéraux du hall d’arcades : niches à tableau et galerie noire', () => {
    const doc = fauxDocument();
    const musee = construireMusee({ torche: creerTorche(), doc });
    for (const cote of ['ouest', 'est']) {
      const g = musee.racine.getObjectByName(`arcades:${cote}`);
      expect(g).toBeDefined();
      const plan = PLAN.murs.find((m) => m.arches && (cote === 'ouest' ? m.x0 < 0 : m.x0 > 0));
      // le mur percé, un creux par arche, et un tableau par niche qui en porte un
      const creux = g.children.filter((c) => c.isMesh && c.geometry.type === 'BoxGeometry');
      expect(creux).toHaveLength(plan.arches.length);
      for (const c of creux) expect(c.material.side).toBe(THREE.BackSide);
      const tableaux = g.children.filter((c) => c.isGroup);
      expect(tableaux).toHaveLength(plan.arches.filter((a) => a.tableau).length);
      // l’arcade est tournée face à la salle : en monde, ses arches sont aux z prévus
      g.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      const zArches = creux.map((c) => Number(c.getWorldPosition(p).z.toFixed(3)) + 0).sort((a, b) => a - b);
      expect(zArches).toEqual(plan.arches.map((a) => a.z).sort((a, b) => a - b));
      // les creux sont derrière le mur, hors de la salle
      for (const c of creux) expect(Math.abs(c.getWorldPosition(p).x)).toBeGreaterThan(Math.abs(plan.x0));
    }
  });

  it('ne place aucun pilastre devant une arche', () => {
    const musee = construireMusee({ torche: creerTorche(), doc: null });
    let pilastres = null;
    musee.racine.traverse((o) => {
      if (o.isInstancedMesh) pilastres = o;
    });
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const arches = PLAN.murs.filter((x) => x.arches).flatMap((x) => x.arches.map((a) => a.z));
    for (let i = 0; i < pilastres.count; i++) {
      pilastres.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      // pilastre de 0,36 m de large
      for (const z of arches) expect(Math.abs(p.z - z)).toBeGreaterThan(ARCHE.largeur / 2 + 0.18);
    }
  });

  it('accroche au-dessus de la porte une horloge à l’heure du visiteur', () => {
    const musee = construireMusee({ torche: creerTorche(), doc: null });
    expect(musee.horloge.groupe.parent).toBe(musee.racine);
    const pos = musee.horloge.groupe.position;
    expect(pos.x).toBe(PLAN.porte.x);
    expect(pos.y).toBeGreaterThan(PLAN.porte.hauteur);
    expect(pos.y).toBeLessThan(PLAN.salles[0].hauteur);
    expect(typeof musee.horloge.maj).toBe('function');
  });

  it('perce le plafond du hall d’une verrière en verre, au fond d’un puits, ouverte sur le ciel', () => {
    const musee = construireMusee({ torche: creerTorche(), doc: null });
    const verriere = musee.racine.getObjectByName('verriere');
    expect(verriere.material.transparent).toBe(true);
    expect(verriere.material.depthWrite).toBe(false);
    expect(verriere.position.y).toBeCloseTo(PLAN.salles[0].hauteur + VERRIERE.puits - 0.02, 6);
    // le plafond n'a plus de surface sous la verrière : un rayon vertical au centre ne le touche pas
    const geo = plafondPerce(14, 18, { ...VERRIERE, x: 0, z: 0.5 });
    const plafond = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    plafond.updateMatrixWorld();
    const rayon = new THREE.Raycaster(new THREE.Vector3(0, -1, 0.5), new THREE.Vector3(0, 1, 0));
    expect(rayon.intersectObject(plafond)).toHaveLength(0);
    // ailleurs, si
    rayon.set(new THREE.Vector3(5, -1, 5), new THREE.Vector3(0, 1, 0));
    expect(rayon.intersectObject(plafond)).toHaveLength(1);
    // et les parois du puits montent au-dessus du trou
    geo.computeBoundingBox();
    expect(geo.boundingBox.max.y).toBeCloseTo(VERRIERE.puits, 6);
  });

  it('dessine un verre presque transparent entre des meneaux opaques', () => {
    const appels = [];
    const ctx = { clearRect: () => appels.push('vide'), fillRect: () => {}, set fillStyle(v) {
      appels.push(v);
    } };
    dessinerVerre(ctx, 256, 256);
    expect(appels[0]).toBe('vide');
    expect(appels).toContain('rgba(159, 182, 232, 0.1)');
    expect(appels).toContain('#1a1f2c');
  });

  it('met sous vitrine les œuvres fragiles, et seulement elles', () => {
    const musee = construireMusee({ torche: creerTorche(), doc: null });
    const vitrines = meshes(musee.racine).filter((m) => m.renderOrder === 6);
    expect(vitrines.length).toBeGreaterThan(0);
    expect(vitrines.length).toBeLessThan(OEUVRES.length);
    for (const v of vitrines) {
      expect(DU_HALL.some((o) => o.x === v.parent.position.x && o.z === v.parent.position.z)).toBe(true);
      // verre additif : ne cache pas l’œuvre
      expect(v.material.blending).toBe(THREE.AdditiveBlending);
      expect(v.material.depthWrite).toBe(false);
      expect(v.position.y).toBe(HAUTEUR_SOCLE);
    }
  });

  it('pose les murs aux boîtes de collision et les pilastres en instances', () => {
    const musee = construireMusee({ torche: creerTorche(), doc: null });
    for (const b of musee.murs) {
      expect(b.maxX - b.minX).toBeGreaterThan(0);
      expect(b.maxZ - b.minZ).toBeGreaterThan(0);
    }
    let pilastres = null;
    musee.racine.traverse((o) => {
      if (o.isInstancedMesh) pilastres = o;
    });
    expect(pilastres.count).toBe(8);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      pilastres.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.abs(p.x)).toBeCloseTo(6.82);
    }
  });

  it('avec un document : textures de sol répétées, murs, enseigne, ciel étoilé, tableaux et halos', () => {
    const doc = fauxDocument();
    const musee = construireMusee({ torche: creerTorche(), doc });
    // mur, dalles, enseigne, verrière, étoiles, 4 tableaux, halo
    expect(doc.toiles).toHaveLength(10);
    const solHall = musee.racine.getObjectByName('sol:hall');
    const tHall = solHall.material.map;
    expect(tHall).toBeInstanceOf(THREE.CanvasTexture);
    // une copie par salle, chacune avec sa répétition (la texture d'origine reste dans le kit)
    expect(tHall).not.toBe(musee.kit.texDalles);
    expect(tHall.image).toBe(musee.kit.texDalles.image);
    expect(tHall.wrapS).toBe(THREE.RepeatWrapping);
    expect(tHall.wrapT).toBe(THREE.RepeatWrapping);
    expect(tHall.repeat.x).toBeCloseTo(14 / 6);
    expect(tHall.repeat.y).toBeCloseTo(18 / 6);
    // les murs droits d’une salle partagent leur matière et la texture verticale ;
    // les murs à arcades la lisent en mètres (UV de l’extrusion)
    const texMur = doc.toiles.find((c) => c.width === 64 && c.height === 512);
    const avecMur = meshes(musee.racine).filter((m) => m.material.map?.image === texMur);
    const droits = new Set(avecMur.filter((m) => m.geometry.type === 'BoxGeometry').map((m) => m.material));
    expect(droits.size).toBe(PLAN.salles.length);
    const extrudes = avecMur.filter((m) => m.geometry.type === 'ExtrudeGeometry');
    expect(extrudes).toHaveLength(PLAN.murs.filter((m) => m.arches).length);
    for (const m of extrudes) expect(m.material.map.repeat.y).toBeCloseTo(1 / PLAN.salles[0].hauteur);
    // l’enseigne écrit le nom de la salle
    const enseigne = doc.toiles.find((c) => c.width === 1024 && c.height === 128);
    expect(appelsDe(enseigne.ctx, 'fillText')[0][1][0]).toBe('L E S   S A L L E S');
    // le ciel étoilé est préparé pour la salle de l'Espace, et se répète
    expect(musee.kit.texEtoiles.wrapS).toBe(THREE.RepeatWrapping);
    // un halo par œuvre
    let sprites = 0;
    musee.racine.traverse((o) => {
      if (o.isSprite) sprites++;
    });
    expect(sprites).toBe(DU_HALL.length);
    // quatre tableaux, chacun sa graine
    const tableaux = doc.toiles.filter((c) => c.width === 512 && c.height === 384);
    expect(tableaux).toHaveLength(4);
    const premieresCouleurs = tableaux.map((c) => c.ctx.degrades[0].arrets[0][1]);
    expect(new Set(premieresCouleurs).size).toBe(4);
  });
});

describe('formeArcades', () => {
  const bornes = (points) => {
    const b = new THREE.Box2();
    for (const p of points) b.expandByPoint(p);
    return b;
  };

  it('dessine un mur plein du sol à la hauteur, percé d’une arche par centre', () => {
    const f = formeArcades(18, 6.5, [-5, 0, 5]);
    expect(f).toBeInstanceOf(THREE.Shape);
    const mur = bornes(f.getPoints());
    expect(mur.min.x).toBeCloseTo(-9);
    expect(mur.max.x).toBeCloseTo(9);
    expect(mur.max.y).toBeCloseTo(6.5);
    expect(mur.min.y).toBeLessThan(0);
    expect(f.holes).toHaveLength(3);
    f.holes.forEach((trou, i) => {
      const b = bornes(trou.getPoints(16));
      const c = [-5, 0, 5][i];
      expect(b.min.x).toBeCloseTo(c - ARCHE.largeur / 2);
      expect(b.max.x).toBeCloseTo(c + ARCHE.largeur / 2);
      // plein cintre : le sommet de l’arche est à sa hauteur
      expect(b.max.y).toBeCloseTo(ARCHE.hauteur);
      expect(b.min.y).toBeLessThan(0.01);
    });
  });

  it('accepte des arches d’une autre taille, et un mur sans arche', () => {
    const f = formeArcades(4, 3, [0], { largeur: 1, hauteur: 2 });
    const b = bornes(f.holes[0].getPoints(16));
    expect(b.max.x - b.min.x).toBeCloseTo(1);
    expect(b.max.y).toBeCloseTo(2);
    expect(formeArcades(4, 3, []).holes).toHaveLength(0);
  });

  it('s’extrude en un mur épais', () => {
    const geo = new THREE.ExtrudeGeometry(formeArcades(18, 6.5, [0]), { depth: 0.3, bevelEnabled: false });
    geo.computeBoundingBox();
    expect(geo.boundingBox.max.z - geo.boundingBox.min.z).toBeCloseTo(0.3);
  });
});

describe('creerHorloge', () => {
  const tm = (o) => installerTorche(new THREE.MeshLambertMaterial(o), creerTorche());
  const laiton = new THREE.MeshLambertMaterial({ color: 0xb08d4a });

  it('assemble cadran, anneau, deux aiguilles et douze repères sans chiffres', () => {
    const { groupe } = creerHorloge(tm, laiton);
    expect(groupe.name).toBe('horloge');
    expect(groupe.children).toHaveLength(4 + 12);
    const reperes = groupe.children.slice(4);
    for (const r of reperes) {
      expect(r.material).toBe(laiton);
      expect(Math.hypot(r.position.x, r.position.y)).toBeCloseTo(0.62);
    }
    // midi, trois, six et neuf heures sont plus longs
    const longs = reperes.filter((r) => r.geometry.parameters.height > 0.1);
    expect(longs).toHaveLength(4);
  });

  it('maj(h, m) place les aiguilles dans le sens des aiguilles d’une montre', () => {
    const { groupe, maj } = creerHorloge(tm, laiton);
    const [, , heures, minutes] = groupe.children;
    // à la création : l’heure du début de la Nuit, 16 h 39
    expect(minutes.rotation.z).toBeCloseTo((-39 / 60) * Math.PI * 2);
    expect(heures.rotation.z).toBeCloseTo((-(4 + 39 / 60) / 12) * Math.PI * 2);
    maj(3, 0);
    expect(heures.rotation.z).toBeCloseTo(-Math.PI / 2);
    expect(minutes.rotation.z).toBeCloseTo(0);
    maj(15, 30);
    expect(heures.rotation.z).toBeCloseTo((-3.5 / 12) * Math.PI * 2);
    expect(minutes.rotation.z).toBeCloseTo(-Math.PI);
    maj(0, 0);
    expect(heures.rotation.z).toBeCloseTo(0);
  });
});

describe('creerRaiDeLune', () => {
  it('fabrique un prisme additif et une flaque au sol, en deux appels', () => {
    const g = creerRaiDeLune({ x: 1, z: 2, largeur: 4, profondeur: 6, hauteur: 5 });
    expect(g.name).toBe('rai-de-lune');
    expect(g.children).toHaveLength(2);
    const [rai, flaque] = g.children;
    expect(rai.position.toArray()).toEqual([1, 0, 2]);
    expect(rai.renderOrder).toBe(4);
    rai.geometry.computeBoundingBox();
    const b = rai.geometry.boundingBox;
    expect(b.min.y).toBeCloseTo(0);
    expect(b.max.y).toBeCloseTo(5);
    expect(b.max.x - b.min.x).toBeCloseTo(3.6);
    expect(b.max.z - b.min.z).toBeCloseTo(5.4);
    expect(rai.material.uniforms.uH.value).toBe(5);
    expect(rai.material.blending).toBe(THREE.AdditiveBlending);
    expect(rai.material.depthWrite).toBe(false);
    expect(flaque.position.toArray()).toEqual([1, 0.01, 2]);
    expect(flaque.renderOrder).toBe(3);
    flaque.geometry.computeBoundingBox();
    const f = flaque.geometry.boundingBox;
    expect(f.max.x - f.min.x).toBeCloseTo(5.2);
    expect(f.max.z - f.min.z).toBeCloseTo(7.8);
    expect(f.max.y - f.min.y).toBeCloseTo(0);
    expect(flaque.material.blending).toBe(THREE.AdditiveBlending);
  });
});
