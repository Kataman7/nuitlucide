// Tests de www/musee/monde/ciel.js : le ciel dessiné au fond, la Terre orientée, les événements rares.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CICATRICES, creerCiel, DISTANCE_TERRE, graine, orientationTerre, ORDRE, RAYON_TERRE_M, tirerEtoiles, versSphere } from '../../www/musee/monde/ciel.js';
import { creerOrbite, directionTerre, RAYON_TERRE } from '../../www/musee/monde/orbite.js';

const DEG = Math.PI / 180;
const camera = () => {
  const c = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 90);
  c.position.set(0, 1.62, -85);
  c.updateMatrixWorld();
  return c;
};
const latLon = (v) => [Math.asin(v.y) / DEG, Math.atan2(-v.z, v.x) / DEG];

describe('graine et étoiles', () => {
  it('donne toujours la même suite, dans [0, 1[', () => {
    const a = graine(3);
    const b = graine(3);
    const x = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(x);
    for (const v of x) expect(v >= 0 && v < 1).toBe(true);
  });
  it('tire des étoiles sur la sphère, avec des tailles et des couleurs', () => {
    const { positions, tailles, couleurs } = tirerEtoiles(500);
    expect(positions.length).toBe(1500);
    expect(Math.hypot(positions[0], positions[1], positions[2])).toBeCloseTo(60, 3);
    expect(Math.min(...tailles)).toBeGreaterThanOrEqual(1.1);
    expect(Math.max(...tailles)).toBeLessThanOrEqual(4.5);
    expect(couleurs.every((c) => c >= 0)).toBe(true);
  });
});

describe('versSphere et orientationTerre', () => {
  it('suit le repère de la sphère three : longitude 0 vers +x, 90° E vers −z, nord vers +y', () => {
    expect(versSphere(0, 0).distanceTo(new THREE.Vector3(1, 0, 0))).toBeCloseTo(0);
    expect(versSphere(0, 90).z).toBeCloseTo(-1);
    expect(versSphere(90, 0).y).toBeCloseTo(1);
  });
  it('colle aux coordonnées de texture de la sphère three (équirectangulaire)', () => {
    const g = new THREE.SphereGeometry(1, 8, 4);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (v <= 0.01 || v >= 0.99) continue;
      const lon = (u - 0.5) * 360;
      const lat = (v - 0.5) * 180;
      const attendu = versSphere(lat, lon);
      expect(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).distanceTo(attendu)).toBeLessThan(1e-6);
    }
  });
  it('à la phase 0, la station survole le Pacifique nord de nuit et file vers le pôle', () => {
    const q = orientationTerre(30, -165);
    const face = new THREE.Vector3(...directionTerre()).negate();
    const local = face.clone().applyQuaternion(q.clone().invert());
    const [lat, lon] = latLon(local);
    expect(lat).toBeCloseTo(30, 4);
    expect(lon).toBeCloseTo(-165, 4);
    // 60° plus loin sur l'orbite : le pôle Nord est sous la station
    const pivot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 60 * DEG);
    const auPole = face.clone().applyQuaternion(pivot.multiply(q).invert());
    expect(auPole.y).toBeCloseTo(1, 5);
  });
  it('en plein jour, la station passe au-dessus du Sahel', () => {
    const q = orientationTerre();
    const face = new THREE.Vector3(...directionTerre()).negate();
    const pivot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 135 * DEG);
    const [lat, lon] = latLon(face.applyQuaternion(pivot.multiply(q).invert()));
    expect(lat).toBeCloseTo(15, 3);
    expect(lon).toBeCloseTo(15, 3);
  });
});

describe('creerCiel', () => {
  it('dessine tout au fond, sans écrire la profondeur ni recevoir le brouillard, dans l’ordre prévu', () => {
    const ciel = creerCiel({ etoiles: 300 });
    const vus = [];
    ciel.groupe.traverse((o) => {
      if (!o.material) return;
      vus.push(o.name);
      expect(o.material.depthWrite).toBe(false);
      expect(o.material.depthTest).toBe(true);
      expect(o.material.fog).toBe(false);
      expect(o.frustumCulled).toBe(false);
      expect(o.material.vertexShader).toContain('gl_Position.z = gl_Position.w;');
    });
    expect(vus.sort()).toEqual(['monde:atmosphere', 'monde:cargo', 'monde:dome', 'monde:etoiles', 'monde:soleil', 'monde:terre', 'monde:voisine']);
    expect(ciel.dome.renderOrder).toBe(ORDRE.dome);
    expect(ciel.terre.renderOrder).toBeGreaterThan(ciel.soleil.renderOrder);
    expect(ciel.atmosphere.renderOrder).toBeGreaterThan(ciel.terre.renderOrder);
    expect(ciel.terre.material.fragmentShader).toContain(`uCicatrices[${CICATRICES.length}]`);
  });

  it('reste sous les budgets du module (≤ 12 appels de dessin, ≤ 25 000 triangles)', () => {
    const ciel = creerCiel();
    let appels = 0;
    let triangles = 0;
    ciel.groupe.traverse((o) => {
      if (!o.isMesh) {
        if (o.isPoints) appels++;
        return;
      }
      appels++;
      const g = o.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    expect(appels).toBeLessThanOrEqual(12);
    expect(triangles).toBeLessThanOrEqual(25000);
  });

  it('suit la caméra, place le Soleil et la Terre, et n’alloue rien à chaque image', () => {
    const ciel = creerCiel({ etoiles: 100 });
    const cam = camera();
    const orbite = creerOrbite({ theta: RAYON_TERRE + 0.1 });
    const pos = ciel.groupe.position;
    const u = ciel.terre.material.uniforms.uSoleil.value;
    ciel.maj(orbite.etat, cam, null, 3);
    expect(pos.toArray()).toEqual(cam.position.toArray());
    expect(ciel.groupe.position).toBe(pos);
    expect(ciel.terre.material.uniforms.uSoleil.value).toBe(u);
    expect(u.toArray()).toEqual(orbite.etat.soleil);
    expect(ciel.soleil.position.length()).toBeCloseTo(56);
    // le centre de l'atmosphère est celui de la Terre, en coordonnées du monde
    const centre = ciel.atmosphere.material.uniforms.uCentre.value;
    expect(centre.distanceTo(cam.position)).toBeCloseTo(DISTANCE_TERRE);
    expect(ciel.atmosphere.material.uniforms.uRayon.value).toBeCloseTo(RAYON_TERRE_M);
    expect(ciel.atmosphere.material.uniforms.uLueur.value).toBeCloseTo(orbite.etat.lueur);
  });

  it('trace tout pendant quelques images de chauffe, même la Terre cachée, sans rien montrer', () => {
    const ciel = creerCiel({ etoiles: 10 });
    ciel.etat.terreVisible = false;
    ciel.etat.chauffe = 2;
    const o = creerOrbite().etat;
    for (let i = 0; i < 2; i++) {
      ciel.maj(o, camera());
      expect(ciel.terre.parent.parent.visible).toBe(true);
      expect(ciel.cargo.visible).toBe(true);
      expect(ciel.cargo.material.uniforms.uForce.value).toBe(0);
      expect(ciel.terre.material.uniforms.uAurore.value).toBe(0);
    }
    ciel.maj(o, camera());
    expect(ciel.etat.chauffe).toBe(0);
    expect(ciel.terre.parent.parent.visible).toBe(false);
    expect(ciel.cargo.visible).toBe(false);
  });

  it('compile la Terre réelle par défaut, et passe une fois à la variante procédurale si les cartes manquent', () => {
    const ciel = creerCiel({ etoiles: 10 });
    expect(ciel.terre.material.defines?.TERRE_PROCEDURALE).toBeUndefined();
    expect(ciel.terre.material.fragmentShader).toContain('#ifndef TERRE_PROCEDURALE');
    const version = ciel.terre.material.version;
    expect(ciel.procedural()).toBe(true);
    expect(ciel.terre.material.defines.TERRE_PROCEDURALE).toBe('');
    expect(ciel.terre.material.version).toBeGreaterThan(version);
    expect(ciel.procedural()).toBe(false);
  });

  it('cache la Terre quand la baie n’est pas en vue', () => {
    const ciel = creerCiel({ etoiles: 10 });
    ciel.etat.terreVisible = false;
    ciel.maj(creerOrbite().etat, camera());
    expect(ciel.atmosphere.visible).toBe(false);
    expect(ciel.terre.parent.parent.visible).toBe(false);
  });

  it('montre l’aurore et le cargo seulement pendant leur événement, avec une enveloppe douce', () => {
    const ciel = creerCiel({ etoiles: 10 });
    const cam = camera();
    const o = creerOrbite().etat;
    ciel.maj(o, cam, null);
    expect(ciel.terre.material.uniforms.uAurore.value).toBe(0);
    expect(ciel.cargo.visible).toBe(false);
    ciel.maj(o, cam, { nom: 'aurore', progres: 0.5 }, 10);
    // l'aurore est peinte sur la Terre elle-même, côté nuit
    expect(ciel.terre.material.uniforms.uAurore.value).toBe(1);
    expect(ciel.terre.material.fragmentShader).toContain('uAurore');
    ciel.maj(o, cam, { nom: 'vaisseau', progres: 0.02 }, 10);
    expect(ciel.cargo.visible).toBe(true);
    expect(ciel.terre.material.uniforms.uAurore.value).toBe(0);
    const debut = ciel.cargo.position.clone();
    ciel.maj(o, cam, { nom: 'vaisseau', progres: 0.98 }, 11);
    // il traverse d'ouest en est, au-dessus du limbe
    expect(debut.x).toBeLessThan(0);
    expect(ciel.cargo.position.x).toBeGreaterThan(0);
    expect(ciel.cargo.position.y).toBeGreaterThan(0);
  });

  it('dit si un pôle est tourné vers la station et dans la nuit', () => {
    const ciel = creerCiel({ etoiles: 10 });
    const cam = camera();
    // phase 60° : le pôle Nord est sous la station ; le Soleil est-il derrière la Terre ?
    const o = creerOrbite({ theta: 60 * DEG }).etat;
    ciel.maj(o, cam);
    expect(typeof ciel.poleVisibleDeNuit()).toBe('boolean');
    // à minuit sous la station (phase 0), le pôle Nord est à 60° du point survolé, côté nuit
    ciel.maj(creerOrbite({ theta: 0 }).etat, cam);
    expect(ciel.poleVisibleDeNuit()).toBe(true);
    // en plein jour (phase 180°), aucun pôle n'est à la fois tourné vers nous et dans la nuit
    ciel.maj(creerOrbite({ theta: Math.PI }).etat, cam);
    expect(ciel.poleVisibleDeNuit()).toBe(false);
  });

  it('prend les textures de l’atelier quand elles arrivent', () => {
    const ciel = creerCiel({ etoiles: 10 });
    const jour = new THREE.Texture();
    const masques = new THREE.Texture();
    const panorama = new THREE.Texture();
    ciel.textures({ jour, masques, ciel: panorama, retourne: true, cicatrices: true });
    const u = ciel.terre.material.uniforms;
    expect(u.uJour.value).toBe(jour);
    expect(u.uAvecTextures.value).toBe(1);
    expect(u.uRetourne.value).toBe(1);
    expect(u.uCicatricesTexture.value).toBe(1);
    expect(ciel.dome.material.uniforms.uAvecCarte.value).toBe(1);
    // le panorama du ciel peut être retourné indépendamment de la Terre (KTX2 à côté d'images ordinaires)
    ciel.textures({ jour, masques, ciel: panorama, retourne: false, retourneCiel: true });
    expect(ciel.dome.material.uniforms.uRetourne.value).toBe(1);
    expect(u.uRetourne.value).toBe(0);
    ciel.textures({ jour });
    expect(u.uJour.value).toBe(jour);
    // la Terre KTX2 de l'atelier : l'alpha est l'eau, et ses lumières sont déjà nettoyées
    ciel.textures({ jour, masques, alphaEau: true, seuilLumieres: [0.04, 0.6] });
    expect(u.uAlphaEau.value).toBe(1);
    expect(u.uSeuilLumieres.value.toArray()).toEqual([0.04, 0.6]);
    expect(ciel.terre.material.fragmentShader).toContain('mix(mq.a, 1.0 - mq.a, uAlphaEau)');
    // les lumières des villes ne s'allument que sur la terre ferme
    expect(ciel.terre.material.fragmentShader).toMatch(/lumieres = smoothstep\(uSeuilLumieres\.x, uSeuilLumieres\.y, mq\.r\) \* terre/);
    ciel.pixels(1.5);
    expect(ciel.etoiles.material.uniforms.uPixel.value).toBe(1.5);
    ciel.jeter();
  });
});
