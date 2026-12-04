// @vitest-environment happy-dom
// Tests de cartel-terre.js, de la flaque de soleil (mobilier.js) et du ciel tourné vers la vitre (ciel.js).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { amenagerBaie, BAIE_DEFAUT } from '../../www/musee/monde/baie.js';
import { CARTEL_TERRE, creerCartelTerre, dessinerCartelTerre, geometrieCartel, ligneGuerison, TOILE_CARTEL } from '../../www/musee/monde/cartel-terre.js';
import { creerCiel } from '../../www/musee/monde/ciel.js';
import { creerFlaqueDeSoleil, creerMurSouvenirs } from '../../www/musee/monde/mobilier.js';
import { creerOrbite, RAYON_TERRE } from '../../www/musee/monde/orbite.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

const DEG = Math.PI / 180;

class Papier {
  constructor() {
    this.traces = [];
    this.font = '10px sans-serif';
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
    this.traces.push({ quoi: 'fillText', t, x, y, couleur: this.fillStyle });
  }
}

describe('le cartel de la Terre', () => {
  it('dit où en est la guérison, bornée entre 0 et le total', () => {
    expect(ligneGuerison(12, 40)).toBe('Guérison : 12 souvenirs réveillés sur 40');
    expect(ligneGuerison(55, 40)).toBe('Guérison : 40 souvenirs réveillés sur 40');
    expect(ligneGuerison(-1, 40)).toBe('Guérison : 0 souvenirs réveillés sur 40');
  });
  it('dessine titre, date, texte, guérison en lampe et mentions, avec la bande de laiton', () => {
    const p = new Papier();
    const [l, h] = TOILE_CARTEL;
    dessinerCartelTerre(p, l, h, { trouvees: 3, total: 40 });
    const textes = p.traces.filter((t) => t.quoi === 'fillText');
    expect(textes[0].t).toBe(CARTEL_TERRE.titre);
    expect(textes.map((t) => t.t)).toContain(CARTEL_TERRE.date);
    expect(textes.find((t) => t.t.startsWith('Guérison')).couleur).toBe('#FFD49A');
    expect(textes.at(-1).t).toBe(CARTEL_TERRE.mentions);
    expect(p.traces[1]).toMatchObject({ quoi: 'fillRect', couleur: '#8C7040' });
    // le texte dit au visiteur que la Terre guérit avec ses réveils
    expect(CARTEL_TERRE.texte).toContain('Chaque souvenir que tu réveilles');
  });
  it('tient en une géométrie : la plaque inclinée en haut, le pied en laiton', () => {
    const g = geometrieCartel();
    g.computeBoundingBox();
    expect(g.boundingBox.max.y).toBeGreaterThan(1.1);
    expect(g.boundingBox.max.y).toBeLessThan(1.25);
    expect(g.boundingBox.min.y).toBeCloseTo(0);
    // tout le pied lit la bande de laiton (bas de la toile)
    const uv = g.attributes.uv;
    const vs = new Set();
    for (let i = 0; i < uv.count; i++) vs.add(+uv.getY(i).toFixed(4));
    expect(Math.min(...vs)).toBeCloseTo(16 / TOILE_CARTEL[1], 3);
  });
  it('se pose devant la vitre et se met à jour seulement quand le nombre change', () => {
    const place = amenagerBaie().cartel;
    const c = creerCartelTerre(place, creerTorche(), { doc: document });
    expect(c.objet.position.z).toBeCloseTo(-90.8);
    expect(c.objet.position.x).toBeCloseTo(-3);
    expect(c.maj(0)).toBe(false);
    // sans canvas 2D ici : l'état suit, rien n'est redessiné
    expect(c.maj(5)).toBe(false);
    expect(c.etat.trouvees).toBe(5);
  });
});

describe('la flaque de soleil', () => {
  it('apparaît au lever, longue et orangée, puis raccourcit et blanchit', () => {
    const f = creerFlaqueDeSoleil(BAIE_DEFAUT);
    const o = creerOrbite({ theta: 0 });
    expect(f.maj(o.etat)).toBe(false);
    expect(f.objet.visible).toBe(false);
    o.etat.theta = RAYON_TERRE + 3 * DEG;
    o.maj(0);
    expect(f.maj(o.etat)).toBe(true);
    const longueAube = f.objet.scale.z;
    expect(f.objet.material.uniforms.uChaud.value).toBeLessThan(0.3);
    expect(f.objet.position.z).toBeGreaterThan(-93);
    expect(f.objet.position.z).toBeLessThan(-73);
    expect(f.objet.scale.x).toBe(19);
    o.etat.theta = RAYON_TERRE + 15 * DEG;
    o.maj(0);
    f.maj(o.etat);
    expect(f.objet.scale.z).toBeLessThan(longueAube);
    expect(f.objet.material.uniforms.uChaud.value).toBeGreaterThan(0.5);
    // très haut : le Soleil a quitté la vitre
    o.etat.theta = Math.PI;
    o.maj(0);
    expect(f.maj(o.etat)).toBe(false);
  });
});

describe('le ciel tourné vers la vitre', () => {
  it('avec une vitre à l’est, la Terre et le Soleil sont à l’est', () => {
    const ciel = creerCiel({ etoiles: 10, cap: -Math.PI / 2 });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(18, 1.6, -67);
    const o = creerOrbite({ theta: RAYON_TERRE + 0.05 }).etat;
    ciel.maj(o, camera);
    const centre = ciel.atmosphere.material.uniforms.uCentre.value;
    expect(centre.x - camera.position.x).toBeGreaterThan(40);
    expect(Math.abs(centre.z - camera.position.z)).toBeLessThan(1e-6);
    expect(ciel.terre.material.uniforms.uSoleil.value.x).toBeGreaterThan(0.5);
    // le pôle et le Soleil restent comparés dans le même repère
    expect(typeof ciel.poleVisibleDeNuit()).toBe('boolean');
    ciel.maj(o, camera, { nom: 'vaisseau', progres: 0.5 });
    ciel.groupe.updateMatrixWorld();
    const p = ciel.cargo.getWorldPosition(new THREE.Vector3()).sub(camera.position);
    expect(p.x).toBeGreaterThan(30);
  });
});

// un document dont les toiles ont un contexte 2D de papier : les chemins « avec toile » sont exercés
function docAvecToile() {
  const toiles = [];
  const doc = {
    createElement: () => {
      const papier = new Papier();
      const toile = { width: 0, height: 0, getContext: () => papier, papier };
      toiles.push(toile);
      return toile;
    },
    fonts: { load: async () => [] },
  };
  return { doc, toiles };
}

describe('avec une vraie toile', () => {
  it('le cartel de la Terre se dessine, se redessine quand le compte change, et après le chargement des polices', async () => {
    const { doc, toiles } = docAvecToile();
    const c = creerCartelTerre(amenagerBaie().cartel, creerTorche(), { doc, total: 40 });
    const papier = toiles[0].papier;
    const textes = () => papier.traces.filter((x) => x.quoi === 'fillText').map((x) => x.t);
    expect(textes()).toContain('Guérison : 0 souvenirs réveillés sur 40');
    await new Promise((r) => setTimeout(r, 0));
    const tex = c.objet.material.map;
    expect(tex).toBeTruthy();
    expect(c.maj(7)).toBe(true);
    expect(textes()).toContain('Guérison : 7 souvenirs réveillés sur 40');
    expect(tex.version).toBeGreaterThan(0);
    expect(c.maj(7)).toBe(false);
  });

  it('le mur redessine sa toile avec le compte des dépôts', () => {
    const { doc, toiles } = docAvecToile();
    const mur = creerMurSouvenirs({ x: -10.8, y: 2.35, z: -82, orientation: Math.PI / 2, largeur: 11 }, creerTorche(), { doc });
    const papier = toiles[0].papier;
    expect(mur.afficher([{ id: 'a', titre: 'La forêt revenue', qui: 'Une classe', annee: 2038, texte: 'Ils ont planté.' }], { depots: 2 })).toBe(true);
    const textes = papier.traces.filter((x) => x.quoi === 'fillText').map((x) => x.t);
    expect(textes).toContain('Exposition éphémère : 2 souvenirs rapportés par les visiteurs');
    expect(textes).toContain('La forêt revenue');
  });
});
