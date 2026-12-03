// Tests de www/musee/moteur/torche.js : la lampe (uniformes partagés), la part de lumière reçue par une sphère,
// l’injection dans les shaders des matières, le faisceau, la poussière et le hachage déterministe.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CONE_EXT,
  CONE_INT,
  PORTEE,
  allumage,
  creerFaisceau,
  creerPoussiere,
  creerTorche,
  eclairageSphere,
  hachage,
  installerTorche,
} from '../../www/musee/moteur/torche.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ORIGINE = v3(0, 0, 0);
const DEVANT = v3(0, 0, -1);

describe('creerTorche', () => {
  it('part allumée, avec des uniformes cohérents (cône, couleur × force, portée)', () => {
    const t = creerTorche({ couleur: 0xffffff, force: 2 });
    expect(t.allumee).toBe(true);
    const u = t.uniforms;
    expect(u.uTorche.value.w).toBeCloseTo(Math.cos(CONE_EXT));
    expect(u.uTorcheDir.value.w).toBeCloseTo(Math.cos(CONE_INT));
    expect(u.uTorcheLum.value.toArray()).toEqual([2, 2, 2, PORTEE]);
    expect(u.uAmbiance.value).toBeInstanceOf(THREE.Color);
    // l’ambiance de lune est très faible devant la lampe
    expect(u.uAmbiance.value.r).toBeLessThan(u.uTorcheLum.value.x);
    // flaque de lune : centre (x, z) et demi-étendue (x, z), positive
    expect(u.uLune.value).toBeInstanceOf(THREE.Vector4);
    expect(u.uLune.value.z).toBeGreaterThan(0);
    expect(u.uLune.value.w).toBeGreaterThan(0);
    expect(u.uVoile.value).toBeInstanceOf(THREE.Color);
    expect(u.uTemps.value).toBe(0);
    expect(t.zero.value).toBe(0);
    expect(CONE_INT).toBeLessThan(CONE_EXT);
  });

  it('règle l’ambiance de lune par sa couleur et son intensité', () => {
    const t = creerTorche({ ambiance: 0xffffff, lune: 0.5 });
    expect(t.uniforms.uAmbiance.value.toArray()).toEqual([0.5, 0.5, 0.5]);
    expect(creerTorche({ ambiance: 0xffffff, lune: 0 }).uniforms.uAmbiance.value.getHex()).toBe(0);
  });

  it('basculer() inverse l’état, ou impose celui qu’on lui donne', () => {
    const t = creerTorche();
    expect(t.basculer()).toBe(false);
    expect(t.allumee).toBe(false);
    expect(t.basculer()).toBe(true);
    expect(t.basculer(true)).toBe(true);
    expect(t.allumee).toBe(true);
  });

  it('suivre() place la lampe et la tourne vers le regard avec un léger retard', () => {
    const t = creerTorche();
    const droite = v3(1, 0, 0);
    t.suivre(v3(1, 1.5, 2), droite, 1 / 60);
    expect(t.pos.toArray()).toEqual([1, 1.5, 2]);
    // en une image, la lampe n’a fait qu’une partie du chemin, et reste unitaire
    expect(t.dir.x).toBeGreaterThan(0);
    expect(t.dir.x).toBeLessThan(0.9);
    expect(t.dir.length()).toBeCloseTo(1);
    expect(t.uniforms.uTorche.value.toArray().slice(0, 3)).toEqual([1, 1.5, 2]);
    expect(t.uniforms.uTorcheDir.value.x).toBeCloseTo(t.dir.x);
    // k = 0 : sans retard
    t.suivre(v3(0, 0, 0), droite, 1 / 60, 0);
    expect(t.dir.x).toBeCloseTo(1);
    expect(t.uniforms.uTorcheDir.value.x).toBeCloseTo(1);
  });

  it('éteinte, sa lumière décroît en douceur et elle n’éclaire plus rien', () => {
    const t = creerTorche({ couleur: 0xffffff, force: 1 });
    const oeuvre = v3(0, 0, -3);
    t.suivre(ORIGINE, DEVANT, 1 / 60, 0);
    expect(t.eclairage(oeuvre)).toBeCloseTo(1);
    t.basculer(false);
    t.suivre(ORIGINE, DEVANT, 0.02, 0);
    const apres1 = t.uniforms.uTorcheLum.value.x;
    expect(apres1).toBeGreaterThan(0.5);
    expect(apres1).toBeLessThan(1);
    expect(t.eclairage(oeuvre)).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) t.suivre(ORIGINE, DEVANT, 0.05, 0);
    expect(t.uniforms.uTorcheLum.value.x).toBeLessThan(0.01);
    expect(t.uniforms.uTorcheLum.value.w).toBe(PORTEE);
    expect(t.eclairage(oeuvre)).toBe(0);
    // rallumée, elle revient
    t.basculer(true);
    for (let i = 0; i < 30; i++) t.suivre(ORIGINE, DEVANT, 0.05, 0);
    expect(t.eclairage(oeuvre)).toBeCloseTo(1);
  });

  it('facteur multiplie la force (allumage qui vacille) et coupe l’éclairage sous la moitié', () => {
    const t = creerTorche({ couleur: 0xffffff, force: 2 });
    expect(t.facteur).toBe(1);
    t.suivre(ORIGINE, DEVANT, 1, 0);
    const oeuvre = v3(0, 0, -3);
    t.facteur = 0.6;
    t.suivre(ORIGINE, DEVANT, 0.016, 0);
    expect(t.facteur).toBe(0.6);
    expect(t.uniforms.uTorcheLum.value.x).toBeCloseTo(1.2);
    expect(t.eclairage(oeuvre)).toBeCloseTo(1);
    t.facteur = 0.3;
    t.suivre(ORIGINE, DEVANT, 0.016, 0);
    expect(t.uniforms.uTorcheLum.value.x).toBeCloseTo(0.6);
    expect(t.eclairage(oeuvre)).toBe(0);
  });

  it('eclairage() utilise le rayon par défaut de 0,4 m', () => {
    const t = creerTorche();
    t.suivre(ORIGINE, DEVANT, 1, 0);
    const c = v3(0.9, 0, -3);
    expect(t.eclairage(c)).toBeCloseTo(eclairageSphere(ORIGINE, DEVANT, c, 0.4));
    expect(t.eclairage(c, 1)).toBeCloseTo(eclairageSphere(ORIGINE, DEVANT, c, 1));
  });
});

describe('les lampes des autres visiteurs', () => {
  it('pose au plus quatre lampes dans les uniformes partagés, et aucune quand on est seul', () => {
    const t = creerTorche();
    expect(t.autres.nombre).toBe(0);
    const lampe = (x) => ({ x, y: 1.4, z: 0, dx: 0, dy: 0, dz: -1 });
    expect(t.autres.definir([lampe(1), { ...lampe(2), force: 0.5 }])).toBe(2);
    expect(t.uniforms.uAutres.value[1].toArray()).toEqual([2, 1.4, 0, 0.5]);
    expect(t.uniforms.uAutres.value[0].w).toBe(1);
    expect(t.uniforms.uAutresDir.value[0].toArray()).toEqual([0, 0, -1, 0]);
    expect(t.autres.definir([1, 2, 3, 4, 5, 6].map(lampe))).toBe(4);
    expect(t.uniforms.uAutresN.value).toBe(4);
    expect(t.autres.definir()).toBe(0);
    expect(t.autres.definir(null)).toBe(0);
    // leur couleur ne dépend pas de ma lampe
    t.basculer(false);
    expect(t.uniforms.uAutresLum.value.r).toBeGreaterThan(0);
  });

  it('les ajoute au shader de la lampe, boucle bornée par leur nombre', () => {
    const t = creerTorche();
    const m = installerTorche(new THREE.MeshLambertMaterial(), t);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    m.onBeforeCompile(shader);
    expect(shader.uniforms.uAutresN).toBe(t.uniforms.uAutresN);
    expect(shader.fragmentShader).toContain('uniform vec4 uAutres[ 4 ]');
    expect(shader.fragmentShader).toContain('if ( i >= uAutresN ) break;');
    expect(shader.fragmentShader).toContain('uAutresLum * tacheA');
  });
});

describe('allumage', () => {
  it('reste noir, hésite deux fois, puis monte à la pleine lumière', () => {
    expect(allumage(-0.4)).toBe(0);
    expect(allumage(0)).toBe(0);
    expect(allumage(0.4)).toBe(0.55);
    expect(allumage(0.5)).toBe(0.08);
    expect(allumage(0.7)).toBe(0.8);
    expect(allumage(0.8)).toBe(0.25);
    expect(allumage(0.85)).toBeCloseTo(0.6);
    expect(allumage(1)).toBeCloseTo(0.84);
    expect(allumage(1.2)).toBe(1);
    expect(allumage(60)).toBe(1);
  });

  it('sans vacillement si le mouvement est réduit : une montée douce en 0,6 s', () => {
    expect(allumage(-1, true)).toBe(0);
    expect(allumage(0, true)).toBe(0);
    expect(allumage(0.3, true)).toBeCloseTo(0.5);
    expect(allumage(0.6, true)).toBe(1);
    expect(allumage(5, true)).toBe(1);
    // aucun retour au noir pendant la montée
    let prec = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      expect(allumage(t, true)).toBeGreaterThanOrEqual(prec);
      prec = allumage(t, true);
    }
  });
});

describe('eclairageSphere', () => {
  it('vaut 1 au cœur du faisceau, à distance moyenne', () => {
    expect(eclairageSphere(ORIGINE, DEVANT, v3(0, 0, -3))).toBe(1);
  });

  it('vaut 0 hors du cône, même tout près', () => {
    expect(eclairageSphere(ORIGINE, DEVANT, v3(3, 0, -1))).toBe(0);
    expect(eclairageSphere(ORIGINE, DEVANT, v3(0, 0, 3))).toBe(0);
  });

  it('vaut 0 au-delà de la portée, et pour une sphère sur la lampe', () => {
    expect(eclairageSphere(ORIGINE, DEVANT, v3(0, 0, -(PORTEE + 0.1)))).toBe(0);
    expect(eclairageSphere(ORIGINE, DEVANT, v3(0, 0, -5), 0.4, 4)).toBe(0);
    expect(eclairageSphere(ORIGINE, DEVANT, ORIGINE)).toBe(0);
  });

  it('s’atténue dans le dernier tiers de la portée', () => {
    const proche = eclairageSphere(ORIGINE, DEVANT, v3(0, 0, -0.7 * PORTEE));
    const loin = eclairageSphere(ORIGINE, DEVANT, v3(0, 0, -0.9 * PORTEE));
    expect(proche).toBe(1);
    expect(loin).toBeGreaterThan(0);
    expect(loin).toBeLessThan(1);
  });

  it('décroît du cœur vers le bord du cône, et tient compte du rayon de la sphère', () => {
    const d = 5;
    const a = (angle, rayon = 0.01) => eclairageSphere(ORIGINE, DEVANT, v3(Math.sin(angle) * d, 0, -Math.cos(angle) * d), rayon);
    const milieu = (CONE_INT + CONE_EXT) / 2;
    expect(a(0)).toBe(1);
    expect(a(milieu)).toBeGreaterThan(0);
    expect(a(milieu)).toBeLessThan(1);
    expect(a(CONE_EXT + 0.05)).toBe(0);
    // une grosse sphère juste hors du cône en reçoit une part
    expect(a(CONE_EXT + 0.05, 0.8)).toBeGreaterThan(0);
  });

  it('suit la lampe où qu’elle soit et où qu’elle regarde', () => {
    const pos = v3(4, 1.6, 4);
    const dir = v3(-1, 0, 0);
    expect(eclairageSphere(pos, dir, v3(1, 1.6, 4))).toBe(1);
    expect(eclairageSphere(pos, dir, v3(7, 1.6, 4))).toBe(0);
  });
});

describe('installerTorche', () => {
  const faux = () => ({
    uniforms: { diffuse: { value: new THREE.Color() } },
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <map_fragment>\n#include <opaque_fragment>\n}',
  });

  it('injecte la lampe et l’oubli dans les shaders, aux bons marqueurs', () => {
    const torche = creerTorche();
    const mat = new THREE.MeshLambertMaterial();
    expect(installerTorche(mat, torche)).toBe(mat);
    const s = faux();
    mat.onBeforeCompile(s);
    const v = s.vertexShader;
    expect(v.indexOf('varying vec3 vPosM;')).toBeGreaterThan(v.indexOf('#include <common>'));
    expect(v.indexOf('vPosM = ( modelMatrix * pmT ).xyz;')).toBeGreaterThan(v.indexOf('#include <project_vertex>'));
    const f = s.fragmentShader;
    expect(f).not.toContain('#include <map_fragment>');
    expect(f).toContain('uniform vec4 uTorche;');
    expect(f).toMatch(/texture2D\( map, vMapUv, uFlou/);
    expect(f).toMatch(/outgoingLight = mix\( oubliT, [^;]*reveleT \);/);
    expect(f.search(/outgoingLight = mix\( oubliT/)).toBeLessThan(f.indexOf('#include <opaque_fragment>'));
    expect(f.indexOf('#include <opaque_fragment>')).toBeGreaterThan(-1);
    // la tache de la lampe est calculée avant l’oubli qui l’utilise
    expect(f.indexOf('float tacheT')).toBeLessThan(f.indexOf('tacheT * ndlT'));
  });

  it('partage les uniformes de la lampe entre toutes les matières', () => {
    const torche = creerTorche();
    const a = installerTorche(new THREE.MeshLambertMaterial(), torche);
    const b = installerTorche(new THREE.MeshStandardMaterial(), torche, { flou: 4 });
    const sa = faux();
    const sb = faux();
    a.onBeforeCompile(sa);
    b.onBeforeCompile(sb);
    for (const nom of ['uTorche', 'uTorcheDir', 'uTorcheLum', 'uAmbiance', 'uLune', 'uVoile', 'uTemps']) {
      expect(sa.uniforms[nom]).toBe(torche.uniforms[nom]);
      expect(sb.uniforms[nom]).toBe(torche.uniforms[nom]);
    }
    // les uniformes de la matière elle-même sont gardés
    expect(sa.uniforms.diffuse).toBeDefined();
    // sans éveil propre : l’uniforme nul partagé ; flou propre à chaque matière
    expect(sa.uniforms.uEveil).toBe(torche.zero);
    expect(sa.uniforms.uFlou.value).toBe(2.5);
    expect(sb.uniforms.uFlou.value).toBe(4);
    expect(sa.uniforms.uFlou).not.toBe(sb.uniforms.uFlou);
    // reflet : [exposant, intensité], discret par défaut
    expect(sa.uniforms.uBrillance.value.toArray()).toEqual([12, 0.04]);
    // un mouvement de la lampe est vu par toutes les matières sans recopie
    torche.suivre(v3(3, 2, 1), DEVANT, 0.1);
    expect(sa.uniforms.uTorche.value.x).toBe(3);
    expect(sb.uniforms.uTorche.value.x).toBe(3);
  });

  it('donne à une œuvre son propre uniforme d’éveil et son propre reflet', () => {
    const torche = creerTorche();
    const eveil = { value: 0.7 };
    const mat = installerTorche(new THREE.MeshLambertMaterial(), torche, { eveil, brillance: [48, 0.5] });
    const s = faux();
    mat.onBeforeCompile(s);
    expect(s.uniforms.uEveil).toBe(eveil);
    expect(s.uniforms.uBrillance.value.toArray()).toEqual([48, 0.5]);
    expect(s.fragmentShader).toContain('uniform vec2 uBrillance;');
    expect(s.fragmentShader).toMatch(/uBrillance\.x/);
    expect(s.fragmentShader).toMatch(/uBrillance\.y/);
  });

  it('partage un seul programme entre les matières équipées', () => {
    const torche = creerTorche();
    const mat = installerTorche(new THREE.MeshLambertMaterial(), torche);
    expect(mat.customProgramCacheKey()).toBe('torche');
  });

  it('trouve ses marqueurs dans les vrais shaders Lambert et Standard de three', () => {
    const torche = creerTorche();
    for (const nom of ['lambert', 'standard']) {
      const lib = THREE.ShaderLib[nom];
      const s = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      installerTorche(new THREE.MeshLambertMaterial(), torche).onBeforeCompile(s);
      expect(s.vertexShader).toContain('vNorM = normalize');
      expect(s.fragmentShader).toContain('float reveleT');
      expect(s.fragmentShader).toMatch(/outgoingLight \+=[^;]*uAmbiance/);
      expect(s.fragmentShader).not.toContain('#include <map_fragment>');
    }
  });
});

describe('creerFaisceau', () => {
  it('fabrique un cône additif, sommet sur la lampe, long de la longueur demandée', () => {
    const torche = creerTorche();
    const f = creerFaisceau(torche, { longueur: 6 });
    expect(f).toBeInstanceOf(THREE.Mesh);
    expect(f.name).toBe('faisceau');
    expect(f.frustumCulled).toBe(false);
    expect(f.renderOrder).toBe(10);
    f.geometry.computeBoundingBox();
    const b = f.geometry.boundingBox;
    // le sommet est sur la lampe, la base à 6 m sur l’axe z
    expect(Math.min(Math.abs(b.min.z), Math.abs(b.max.z))).toBeCloseTo(0);
    expect(b.max.z - b.min.z).toBeCloseTo(6);
    // ouverture un peu sous le bord du cône de la lampe
    expect(b.max.x).toBeCloseTo(Math.tan(CONE_EXT * 0.92) * 6, 2);
    const m = f.material;
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.depthWrite).toBe(false);
    expect(m.transparent).toBe(true);
    // le visiteur est à la pointe du cône : il doit en voir l’intérieur
    expect([THREE.BackSide, THREE.DoubleSide]).toContain(m.side);
    expect(m.uniforms.uLum).toBe(torche.uniforms.uTorcheLum);
    expect(m.uniforms.uLong.value).toBe(6);
    expect(m.vertexShader).toContain('-position.z / 6.00');
  });

  // jeu.js oriente le -z local du faisceau selon le regard : le cône doit s’ouvrir vers -z,
  // et le shader lit la position le long du faisceau par vAxe = clamp(-position.z / longueur, 0, 1)
  it('s’ouvre vers -z, devant la lampe, et n’est pas noir sur toute sa longueur', () => {
    const longueur = 7.5;
    const f = creerFaisceau(creerTorche(), { longueur });
    f.geometry.computeBoundingBox();
    expect(f.geometry.boundingBox.min.z).toBeCloseTo(-longueur);
    expect(f.geometry.boundingBox.max.z).toBeCloseTo(0);
    const p = f.geometry.getAttribute('position');
    let axeMax = 0;
    for (let i = 0; i < p.count; i++) axeMax = Math.max(axeMax, THREE.MathUtils.clamp(-p.getZ(i) / longueur, 0, 1));
    // vAxe nul partout donnerait smoothstep(0, 0.08, 0) = 0 : un faisceau entièrement noir
    expect(axeMax).toBeCloseTo(1);
  });

  it('a une longueur de 7,5 m par défaut', () => {
    const f = creerFaisceau(creerTorche());
    expect(f.material.uniforms.uLong.value).toBe(7.5);
    expect(f.material.vertexShader).toContain('7.50');
  });
});

describe('creerPoussiere', () => {
  it('sème les grains autour du visiteur, de façon déterministe', () => {
    const torche = creerTorche();
    const p = creerPoussiere(torche, { nombre: 300 });
    expect(p).toBeInstanceOf(THREE.Points);
    expect(p.name).toBe('poussiere');
    expect(p.frustumCulled).toBe(false);
    expect(p.renderOrder).toBe(11);
    const pos = p.geometry.getAttribute('position');
    const graine = p.geometry.getAttribute('graine');
    expect(pos.count).toBe(300);
    expect(graine.count).toBe(300);
    for (let i = 0; i < pos.count; i++) {
      expect(Math.abs(pos.getX(i))).toBeLessThanOrEqual(5);
      expect(pos.getY(i)).toBeGreaterThanOrEqual(0.2);
      expect(pos.getY(i)).toBeLessThanOrEqual(3.6);
      expect(Math.abs(pos.getZ(i))).toBeLessThanOrEqual(5);
      expect(graine.getX(i)).toBeGreaterThanOrEqual(0);
      expect(graine.getX(i)).toBeLessThan(1);
    }
    const encore = creerPoussiere(torche, { nombre: 300 });
    expect(Array.from(encore.geometry.getAttribute('position').array)).toEqual(Array.from(pos.array));
  });

  it('partage les uniformes de la lampe et garde les siens', () => {
    const torche = creerTorche();
    const p = creerPoussiere(torche, { nombre: 10, taille: 5 });
    const u = p.material.uniforms;
    expect(u.uTorche).toBe(torche.uniforms.uTorche);
    expect(u.uTemps).toBe(torche.uniforms.uTemps);
    expect(u.uTaille.value).toBe(5);
    expect(u.uCentre.value).toBeInstanceOf(THREE.Vector3);
    expect(p.material.blending).toBe(THREE.AdditiveBlending);
  });

  it('accepte une source de hasard injectée', () => {
    const p = creerPoussiere(creerTorche(), { nombre: 4, alea: () => 0.5 });
    const pos = p.geometry.getAttribute('position');
    for (let i = 0; i < 4; i++) {
      expect(pos.getX(i)).toBe(0);
      expect(pos.getY(i)).toBeCloseTo(1.9);
      expect(pos.getZ(i)).toBe(0);
    }
    expect(Array.from(p.geometry.getAttribute('graine').array)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });

  it('compte 1 400 grains par défaut', () => {
    expect(creerPoussiere(creerTorche()).geometry.getAttribute('position').count).toBe(1400);
  });
});

describe('hachage', () => {
  it('est déterministe', () => {
    for (const n of [0, 1, 7, 42.5, -3, 1e6]) expect(hachage(n)).toBe(hachage(n));
  });

  it('reste dans [0, 1[ et se répartit sur tout l’intervalle', () => {
    const valeurs = [];
    for (let n = -500; n < 1500; n++) valeurs.push(hachage(n));
    for (const v of valeurs) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const moyenne = valeurs.reduce((a, b) => a + b, 0) / valeurs.length;
    expect(moyenne).toBeGreaterThan(0.4);
    expect(moyenne).toBeLessThan(0.6);
    // chaque dixième de l’intervalle est visité
    const cases = new Set(valeurs.map((v) => Math.floor(v * 10)));
    expect(cases.size).toBe(10);
  });

  it('donne des valeurs différentes pour des entiers voisins', () => {
    expect(new Set([1, 2, 3, 4, 5].map(hachage)).size).toBe(5);
  });
});
