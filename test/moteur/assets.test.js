import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  chargerMaillage,
  chargerSalle,
  convertirSalle,
  creerChargeurs,
  lireManifeste,
  MANIFESTE,
  masquerProcedural,
  poserObjet,
} from '../../www/musee/moteur/assets.js';
import { construireMusee, creerOeuvre, HAUTEUR_SOCLE, OEUVRES } from '../../www/musee/moteur/hall.js';
import { creerTorche, installerTorche } from '../../www/musee/moteur/torche.js';

const fauxShader = () => ({
  uniforms: {},
  vertexShader: '#include <common>\n#include <project_vertex>',
  fragmentShader: '#include <common>\n#include <map_fragment>\n#include <opaque_fragment>',
});

describe('la lumière cuite dans la lampe', () => {
  it('mêle « oubli » et « révélé » par le cône, sans laisser three ajouter la lightmap', () => {
    const oubli = new THREE.Texture();
    const revele = new THREE.Texture();
    const m = installerTorche(new THREE.MeshLambertMaterial(), creerTorche(), { cuite: { oubli, revele, echOubli: 0.3, echRevele: 1.2 } });
    expect(m.lightMap).toBe(revele);
    expect(m.lightMapIntensity).toBe(0);
    expect('LUMIERE_CUITE' in m.defines).toBe(true);
    const s = fauxShader();
    m.onBeforeCompile(s);
    expect(s.uniforms.uOubli.value).toBe(oubli);
    expect(s.uniforms.uEchRevele.value).toBe(1.2);
    expect(s.fragmentShader).toContain('mix( texture2D( uOubli, vLightMapUv )');
    // sans lumière cuite : la lune ambiante, rien de plus
    const sans = installerTorche(new THREE.MeshLambertMaterial(), creerTorche());
    expect(sans.lightMap).toBeNull();
    expect(sans.defines?.LUMIERE_CUITE).toBeUndefined();
  });
});

describe('le manifeste et les chargeurs de l’atelier', () => {
  it('lit le manifeste, et rend null si le serveur ne répond pas ou si ce n’en est pas un', async () => {
    const m = { salles: { hall: {} }, oeuvres: {} };
    const envoyer = vi.fn(async () => ({ ok: true, json: async () => m }));
    await expect(lireManifeste('x', envoyer)).resolves.toBe(m);
    expect(envoyer).toHaveBeenCalledWith('x');
    await expect(lireManifeste(MANIFESTE, async () => ({ ok: false }))).resolves.toBeNull();
    await expect(lireManifeste(MANIFESTE, async () => ({ ok: true, json: async () => ({ autre: 1 }) }))).resolves.toBeNull();
    await expect(lireManifeste(MANIFESTE, async () => { throw new Error('hors ligne'); })).resolves.toBeNull();
    await expect(lireManifeste(MANIFESTE, null)).resolves.toBeNull();
  });

  it('crée les chargeurs GLTF, KTX2 et meshopt', async () => {
    class GLTFLoader {
      setKTX2Loader(k) {
        this.k = k;
        return this;
      }
      setMeshoptDecoder(d) {
        this.d = d;
        return this;
      }
    }
    class KTX2Loader {
      setTranscoderPath(p) {
        this.p = p;
        return this;
      }
      setWorkerLimit() {
        return this;
      }
      detectSupport(r) {
        this.r = r;
        return this;
      }
    }
    const MeshoptDecoder = { pret: true };
    const importer = vi.fn(async (s) => (s.includes('GLTF') ? { GLTFLoader } : s.includes('KTX2') ? { KTX2Loader } : { MeshoptDecoder }));
    const renderer = {};
    const { gltf, ktx2 } = await creerChargeurs(renderer, importer);
    expect(ktx2.p).toBe('/vendor/three/addons/libs/basis/');
    expect(ktx2.r).toBe(renderer);
    expect(gltf.k).toBe(ktx2);
    expect(gltf.d).toBe(MeshoptDecoder);
  });
});

const salleFactice = () => {
  const scene = new THREE.Group();
  const mur = new THREE.MeshStandardMaterial({ name: 'mur', color: 0x887766 });
  const verre = new THREE.MeshStandardMaterial({ name: 'verre', transparent: true, opacity: 0.18 });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), mur), new THREE.Mesh(new THREE.BoxGeometry(), mur), new THREE.Mesh(new THREE.PlaneGeometry(), verre));
  return scene;
};

describe('les salles cuites', () => {
  it('passent leurs matières en Lambert éclairé par la lampe, une matière par matière d’origine', () => {
    const scene = convertirSalle(salleFactice(), creerTorche(), { oubli: new THREE.Texture(), revele: new THREE.Texture(), echOubli: 0.3, echRevele: 1.2 });
    const [a, b, v] = scene.children;
    expect(a.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(a.material).toBe(b.material);
    expect(a.material.name).toBe('mur');
    expect('LUMIERE_CUITE' in a.material.defines).toBe(true);
    // le verre reste transparent, sans lumière cuite
    expect(v.material.transparent).toBe(true);
    expect(v.material.depthWrite).toBe(false);
    expect(v.material.lightMap).toBeNull();
  });

  it('se chargent avec leurs deux lightmaps sur uv1', async () => {
    const oubli = new THREE.Texture();
    const revele = new THREE.Texture();
    const chargeurs = {
      gltf: { loadAsync: vi.fn(async () => ({ scene: salleFactice() })) },
      ktx2: { loadAsync: vi.fn(async (u) => (u === 'o.ktx2' ? oubli : revele)) },
    };
    const scene = await chargerSalle(chargeurs, { glb: 's.glb', oubli: 'o.ktx2', revele: 'r.ktx2', echelle_oubli: 0.3, echelle_revele: 1.2 }, creerTorche());
    expect(scene.name).toBe('salle-cuite');
    expect(oubli.channel).toBe(1);
    expect(revele.channel).toBe(1);
    expect(revele.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(scene.children[0].material.lightMap).toBe(revele);
    // échelles absentes : 1
    const s2 = await chargerSalle(chargeurs, { glb: 's.glb', oubli: 'o.ktx2', revele: 'r.ktx2' }, creerTorche());
    expect(s2.children[0].material).toBeInstanceOf(THREE.MeshLambertMaterial);
  });

  it('cachent les pièces procédurales qu’elles remplacent, et les socles si on le demande', () => {
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const cuite = Object.assign(new THREE.Group(), { name: 'salle-cuite' });
    monde.racine.add(cuite);
    const n = masquerProcedural(monde.racine);
    expect(n).toBeGreaterThan(5);
    expect(monde.racine.getObjectByName('sol:hall').visible).toBe(false);
    expect(cuite.visible).toBe(true);
    // les œuvres et leurs socles restent
    const socles = [];
    monde.racine.traverse((o) => o.userData.socle && socles.push(o));
    expect(socles.every((s) => s.visible)).toBe(true);
    masquerProcedural(monde.racine, { socles: true });
    expect(socles.every((s) => !s.visible)).toBe(true);
  });
});

describe('les œuvres en volume de l’atelier', () => {
  it('prennent le premier maillage du GLB', async () => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    g.add(new THREE.Group().add(m));
    const chargeurs = { gltf: { loadAsync: async () => ({ scene: g }) } };
    await expect(chargerMaillage(chargeurs, 'x.glb')).resolves.toBe(m);
    await expect(chargerMaillage({ gltf: { loadAsync: async () => ({ scene: new THREE.Group() }) } }, 'x.glb')).resolves.toBeNull();
  });

  it('remplacent la forme dessinée, sur le socle ou au sol, avec le même éveil', () => {
    const torche = creerTorche();
    const oe = creerOeuvre({ ...OEUVRES[1] }, torche);
    const map = new THREE.Texture();
    const maillage = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map }));
    poserObjet(oe, maillage, torche, { pose: 'socle', dimensions_m: [0.4, 0.5, 0.3] });
    const forme = oe.groupe.children[0];
    expect(forme.children).toEqual([maillage]);
    expect(forme.position.y).toBe(HAUTEUR_SOCLE);
    expect(maillage.material.map).toBe(map);
    expect(oe.materiau).toBe(maillage.material);
    expect(oe.centre.y).toBeCloseTo(HAUTEUR_SOCLE + 0.25, 6);
    // l'éveil allume l'objet de l'atelier
    oe.maj({ eveil: 1, progres: 1 }, 0.1, 1);
    expect(maillage.material.emissiveIntensity).toBeGreaterThan(0.3);
    // un grand objet posé au sol
    const grand = creerOeuvre({ ...OEUVRES[0] }, torche);
    poserObjet(grand, new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), torche, { pose: 'sol', dimensions_m: [1, 2, 1] });
    expect(grand.groupe.children[0].position.y).toBe(0);
    expect(grand.centre.y).toBeCloseTo(1, 6);
    expect(grand.rayon).toBe(1);
  });
});
