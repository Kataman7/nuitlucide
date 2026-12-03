// @vitest-environment happy-dom
// Tests de www/musee/moteur/lucioles3d.js : un seul appel de dessin, la lueur (scintillement lent,
// plus vive sous la lampe, stable une fois trouvée), la découverte après 0,5 s dans le faisceau,
// la progression partagée avec la visite sans 3D et l'événement « luciole-trouvee ».
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { CLE, TOTAL, creerLucioles3D, lueur } from '../../www/musee/moteur/lucioles3d.js';
import { creerTorche } from '../../www/musee/moteur/torche.js';

// stockage en mémoire, au contrat de localStorage
function fauxStockage(depart = null) {
  const m = new Map(depart === null ? [] : [[CLE, depart]]);
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    lu: () => JSON.parse(m.get(CLE) ?? 'null'),
  };
}

// une rangée de lucioles devant le visiteur, à 3 m, espacées de 2 m
const placements = (n = 5) => Array.from({ length: n }, (_, i) => ({ annee: 2007 + i, position: [(i - (n - 1) / 2) * 2, 1.4, -3] }));

// lampe à l'origine, pointée droit sur une position
function viser(torche, [x, y, z]) {
  const pos = new THREE.Vector3(0, 1.4, 0);
  torche.suivre(pos, new THREE.Vector3(x, y, z).sub(pos).normalize(), 0, 0);
}

function evenements(doc = document) {
  const vus = [];
  const ecoute = (e) => vus.push(e);
  doc.addEventListener('luciole-trouvee', ecoute);
  vus.fin = () => doc.removeEventListener('luciole-trouvee', ecoute);
  return vus;
}

afterEach(() => {
  localStorage.clear();
});

describe('lueur', () => {
  const l = { phase: 0.7, periode: 2.4 };

  it('scintille lentement dans le noir, sans jamais de flash', () => {
    const valeurs = [];
    for (let t = 0; t < 6; t += 1 / 60) valeurs.push(lueur(l, t));
    expect(Math.min(...valeurs)).toBeGreaterThan(0.1);
    expect(Math.max(...valeurs)).toBeLessThan(0.3);
    // discrète mais variée
    expect(Math.max(...valeurs) - Math.min(...valeurs)).toBeGreaterThan(0.08);
    // d'une image à l'autre, la lueur ne bouge presque pas
    for (let i = 1; i < valeurs.length; i++) expect(Math.abs(valeurs[i] - valeurs[i - 1])).toBeLessThan(0.01);
    // périodique
    expect(lueur(l, 1.3 + l.periode)).toBeCloseTo(lueur(l, 1.3), 9);
  });

  it('brille davantage sous la lampe, puis reste stable et plus forte une fois allumée', () => {
    expect(lueur({ ...l, eclat: 1 }, 0.5)).toBeGreaterThan(lueur(l, 0.5) + 0.4);
    const allumee = [0, 0.3, 1.1, 2.9].map((t) => lueur({ ...l, eclat: 0.4, allumage: 1 }, t));
    expect(new Set(allumee).size).toBe(1);
    expect(allumee[0]).toBeGreaterThan(lueur({ ...l, eclat: 1 }, 0.5));
    expect(allumee[0]).toBeLessThanOrEqual(1);
    // à mi-allumage, entre les deux
    const mi = lueur({ ...l, allumage: 0.5 }, 0.5);
    expect(mi).toBeGreaterThan(lueur(l, 0.5));
    expect(mi).toBeLessThan(allumee[0]);
  });
});

describe('creerLucioles3D', () => {
  it('dessine toutes les lucioles en un seul objet de points additifs, couleur luciole', () => {
    const torche = creerTorche();
    const p = placements(5);
    const l = creerLucioles3D(p, torche, { stockage: fauxStockage() });
    expect(l.objet).toBeInstanceOf(THREE.Points);
    expect(l.objet.name).toBe('lucioles');
    expect(l.objet.children).toHaveLength(0);
    const mat = l.objet.material;
    expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(mat.blending).toBe(THREE.AdditiveBlending);
    expect(mat.depthWrite).toBe(false);
    expect(mat.transparent).toBe(true);
    expect(mat.uniforms.uCouleur.value.getHex()).toBe(0xd3f06a);
    expect(mat.uniforms.uTaille.value).toBeGreaterThan(0);
    const pos = l.objet.geometry.getAttribute('position');
    expect(pos.count).toBe(5);
    [pos.getX(4), pos.getY(4), pos.getZ(4)].forEach((v, k) => expect(v).toBeCloseTo(p[4].position[k], 6));
    const int = l.objet.geometry.getAttribute('intensite');
    expect(int.count).toBe(5);
    expect(int.usage).toBe(THREE.DynamicDrawUsage);
    expect(l.total).toBe(TOTAL);
    expect(l.trouvees).toBe(0);
  });

  it('garde 20 lucioles au plus, chacune avec sa phase', () => {
    const torche = creerTorche();
    const p = Array.from({ length: 24 }, (_, i) => ({ annee: 2007 + i, position: [i, 30, 0] }));
    const l = creerLucioles3D(p, torche, { stockage: fauxStockage() });
    const int = l.objet.geometry.getAttribute('intensite');
    expect(int.count).toBe(20);
    l.maj(0.016, 1.234);
    // à un même instant, les lucioles ne scintillent pas à l'unisson
    expect(new Set(Array.from(int.array).map((v) => v.toFixed(4))).size).toBeGreaterThan(10);
    for (const v of int.array) {
      expect(v).toBeGreaterThan(0.1);
      expect(v).toBeLessThan(0.3);
    }
    expect(creerLucioles3D(null, torche, { stockage: fauxStockage() }).objet.geometry.getAttribute('position').count).toBe(0);
  });

  it('trouve une luciole tenue 0,5 s cumulée dans le faisceau : progression enregistrée et événement', () => {
    const torche = creerTorche();
    const p = placements(5);
    const stockage = fauxStockage('["1999"]');
    const vus = evenements();
    const l = creerLucioles3D(p, torche, { stockage });
    const int = l.objet.geometry.getAttribute('intensite');
    const version = int.version;
    // dans le noir (lampe vers le haut) : rien ne se passe
    torche.suivre(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 1, 0), 0, 0);
    for (let i = 0; i < 60; i++) l.maj(0.05, i * 0.05);
    expect(int.version).toBeGreaterThan(version);
    expect(vus).toHaveLength(0);
    const sombre = int.array[2];
    // sous la lampe : la luciole visée brille davantage, avant même d'être trouvée
    viser(torche, p[2].position);
    l.maj(0.2, 3);
    l.maj(0.2, 3.2);
    expect(int.array[2]).toBeGreaterThan(sombre + 0.2);
    expect(vus).toHaveLength(0);
    // la lampe s'écarte, puis revient : le temps se cumule
    torche.suivre(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 1, 0), 0, 0);
    l.maj(1, 4);
    expect(vus).toHaveLength(0);
    viser(torche, p[2].position);
    l.maj(0.11, 4.2);
    expect(vus).toHaveLength(1);
    const [e] = vus;
    expect(e).toBeInstanceOf(CustomEvent);
    expect(e.bubbles).toBe(true);
    expect(e.detail).toEqual({ annee: 2009, trouvees: 2, total: 20 });
    expect(l.trouvees).toBe(2);
    // même format que la visite sans 3D : un tableau d'années en texte
    expect(stockage.lu()).toEqual(['1999', '2009']);
    // ses voisines n'ont pas été trouvées
    expect(int.array[1]).toBeLessThan(0.5);
    // elle s'allume en fondu, puis reste stable et plus forte, même hors du faisceau
    const debut = int.array[2];
    torche.suivre(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 1, 0), 0, 0);
    const suite = [];
    for (let i = 0; i < 40; i++) {
      l.maj(1 / 30, 5 + i / 30);
      suite.push(int.array[2]);
    }
    for (let i = 1; i < suite.length; i++) expect(Math.abs(suite[i] - suite[i - 1])).toBeLessThan(0.05);
    expect(suite.at(-1)).toBeGreaterThan(debut);
    expect(suite.at(-1)).toBeGreaterThan(0.9);
    l.maj(0.5, 9.7);
    expect(int.array[2]).toBe(suite.at(-1));
    // trouvée une fois pour toutes
    viser(torche, p[2].position);
    l.maj(2, 10);
    expect(vus).toHaveLength(1);
    vus.fin();
  });

  it('ne trouve rien quand la lampe est éteinte', () => {
    const torche = creerTorche();
    const p = placements(1);
    const vus = evenements();
    const l = creerLucioles3D(p, torche, { stockage: fauxStockage() });
    viser(torche, p[0].position);
    torche.basculer(false);
    torche.suivre(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 0, -1), 1, 0);
    for (let i = 0; i < 20; i++) l.maj(0.1, i * 0.1);
    expect(vus).toHaveLength(0);
    expect(l.trouvees).toBe(0);
    vus.fin();
  });

  it('affiche comme trouvées, sans événement, les années déjà dans la progression', () => {
    const torche = creerTorche();
    const p = placements(3);
    const vus = evenements();
    const l = creerLucioles3D(p, torche, { stockage: fauxStockage('["2008", 2007]') });
    expect(l.trouvees).toBe(2);
    const int = l.objet.geometry.getAttribute('intensite');
    // stables et fortes dès la création
    expect(int.array[0]).toBeGreaterThan(0.9);
    expect(int.array[1]).toBeGreaterThan(0.9);
    expect(int.array[2]).toBeLessThan(0.3);
    viser(torche, p[1].position);
    for (let i = 0; i < 20; i++) l.maj(0.1, i * 0.1);
    expect(vus).toHaveLength(0);
    expect(int.array[1]).toBeCloseTo(0.95, 5);
    vus.fin();
  });

  it('relit la progression avant d’écrire : une année trouvée ailleurs entre-temps est gardée', () => {
    const torche = creerTorche();
    const p = placements(1);
    const stockage = fauxStockage('[]');
    const l = creerLucioles3D(p, torche, { stockage });
    stockage.setItem(CLE, '["2020"]');
    viser(torche, p[0].position);
    l.maj(0.6, 1);
    expect(stockage.lu()).toEqual(['2020', '2007']);
    expect(l.trouvees).toBe(2);
  });

  it('survit à un stockage illisible, bloqué ou absent', () => {
    const torche = creerTorche();
    const p = placements(1);
    const bloque = {
      getItem() {
        throw new Error('bloqué');
      },
      setItem() {
        throw new Error('bloqué');
      },
    };
    for (const stockage of [bloque, fauxStockage('pas du json'), fauxStockage('{"a":1}'), null]) {
      const vus = evenements();
      const l = creerLucioles3D(p, torche, { stockage });
      expect(l.trouvees).toBe(0);
      viser(torche, p[0].position);
      expect(() => l.maj(0.6, 1)).not.toThrow();
      expect(vus).toHaveLength(1);
      expect(l.trouvees).toBe(1);
      vus.fin();
    }
  });

  it('prend par défaut le document et le localStorage de la page, et le temps de la lampe', () => {
    const torche = creerTorche();
    torche.uniforms.uTemps.value = 12.5;
    const p = placements(1);
    localStorage.setItem(CLE, '["2030"]');
    const vus = evenements();
    const l = creerLucioles3D(p, torche);
    expect(l.trouvees).toBe(1);
    viser(torche, p[0].position);
    l.maj(0.6);
    expect(vus).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(CLE))).toEqual(['2030', '2007']);
    vus.fin();
  });

  it('se passe de document ou d’un document sans événements', () => {
    const torche = creerTorche();
    const p = placements(1);
    for (const doc of [null, {}]) {
      const l = creerLucioles3D(p, torche, { doc, stockage: fauxStockage() });
      viser(torche, p[0].position);
      expect(() => l.maj(0.6, 1)).not.toThrow();
      expect(l.trouvees).toBe(1);
    }
  });
});
