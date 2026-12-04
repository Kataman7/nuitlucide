import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  auPlusTard,
  brancherAssets,
  chargerMaillage,
  chargerSalle,
  convertirSalle,
  creerChargeurs,
  entreeOeuvre,
  habillerObjet,
  idsAvecObjet,
  instancierSocles,
  lireManifeste,
  MANIFESTE,
  masquerProcedural,
  poserObjet,
  texturesDe,
} from '../../www/musee/moteur/assets.js';
import { construireMusee, creerOeuvre, HAUTEUR_SOCLE, HAUTEUR_SUSPENDU, OEUVRES } from '../../www/musee/moteur/hall.js';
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

  it('reçoivent la matière de la lampe une seule fois', () => {
    const torche = creerTorche();
    const oe = creerOeuvre({ ...OEUVRES[1] }, torche);
    const maillage = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const m = habillerObjet(oe, maillage, torche);
    expect(m.isMeshLambertMaterial).toBe(true);
    expect(habillerObjet(oe, maillage, torche)).toBe(m);
    poserObjet(oe, maillage, torche, { pose: 'socle' });
    expect(maillage.material).toBe(m);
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
    // une œuvre suspendue reste sous le plafond, même modelée pour le sol
    const haut = creerOeuvre({ ...OEUVRES[0], support: 'suspendu' }, torche);
    poserObjet(haut, new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), torche, { pose: 'sol', dimensions_m: [1, 0.8, 1] });
    expect(haut.groupe.children[0].position.y).toBe(HAUTEUR_SUSPENDU);
  });
});

describe('le branchement des assets de l’atelier', () => {
  const fauxMoteur = () => {
    const envois = [];
    return {
      envois,
      renderer: { initTexture: (t) => envois.push(t) },
      file: { ajouter: (_type, fn) => Promise.resolve(fn()) },
      garde: { compiler: vi.fn(async () => {}) },
    };
  };
  const fauxImporteur = (salle, objet) => async (s) => {
    if (s.includes('GLTF')) {
      return {
        GLTFLoader: class {
          setKTX2Loader() {
            return this;
          }
          setMeshoptDecoder() {
            return this;
          }
          async loadAsync(url) {
            if (url.includes('panne')) throw new Error('404');
            return { scene: url.includes('salle') ? salle() : new THREE.Group().add(objet()) };
          }
        },
      };
    }
    if (s.includes('KTX2')) {
      return {
        KTX2Loader: class {
          setTranscoderPath() {
            return this;
          }
          setWorkerLimit() {
            return this;
          }
          detectSupport() {
            return this;
          }
          async loadAsync() {
            return new THREE.Texture();
          }
        },
      };
    }
    return { MeshoptDecoder: {} };
  };
  const manifeste = {
    version: 'v-essai',
    salles: { hall: { glb: 'salle-hall.glb', oubli: 'o', revele: 'r' }, espace: { glb: 'salle-espace.glb', oubli: 'o', revele: 'r' }, sante: { glb: 'panne.glb', oubli: 'o', revele: 'r' } },
    oeuvres: { [OEUVRES[1].id]: { glb: 'objet.glb', pose: 'socle', dimensions_m: [0.3, 0.4, 0.3] } },
  };
  const envoyer = async () => ({ ok: true, json: async () => manifeste });
  const objet = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));

  it('pose le hall cuit et ses œuvres en volume, textures envoyées avant l’échange', async () => {
    const moteur = fauxMoteur();
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const a = await brancherAssets({ moteur, torche: creerTorche(), monde, envoyer, importer: fauxImporteur(salleFactice, objet) });
    expect(a.etat.version).toBe('v-essai');
    expect(a.etat.salles).toEqual(['hall']);
    expect(a.etat.oeuvres).toEqual([OEUVRES[1].id]);
    expect(monde.racine.getObjectByName('salle-cuite')).toBeDefined();
    expect(monde.racine.getObjectByName('sol:hall').visible).toBe(false);
    // les textures sont parties au GPU (albedo et lightmaps), la compilation a eu lieu hors rendu
    expect(moteur.envois.length).toBeGreaterThan(1);
    expect(moteur.garde.compiler).toHaveBeenCalled();
    // l'objet est compilé avec sa matière finale (celle de la lampe), pas celle du GLB
    const compilesObjets = moteur.garde.compiler.mock.calls.map(([o]) => o).filter((o) => o.isMesh);
    expect(compilesObjets.length).toBeGreaterThan(0);
    for (const o of compilesObjets) expect(o.material.userData.lampe).toBe(true);
    expect(a.etat.mesures[0].salle).toBe('hall');
  });

  it('charge une salle la première fois qu’on la voit, une seule fois, et compte les pannes', async () => {
    const moteur = fauxMoteur();
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const espace = { id: 'espace', groupe: new THREE.Group() };
    const sante = { id: 'sante', groupe: new THREE.Group() };
    const sansAsset = { id: 'labo', groupe: new THREE.Group() };
    const a = await brancherAssets({ moteur, torche: creerTorche(), monde, envoyer, importer: fauxImporteur(salleFactice, objet), salles: () => ({ oeuvres: [] }) });
    await a.approcher(espace);
    await a.approcher(espace);
    await a.approcher(sante);
    await a.approcher(sansAsset);
    await a.approcher(null);
    expect(a.etat.salles).toEqual(['hall', 'espace']);
    expect(espace.groupe.getObjectByName('salle-cuite')).toBeDefined();
    expect(a.etat.echecs).toBe(1);
    // une porte ajoutée au plan après la cuisson (vers la baie) : la salle reste procédurale tant qu'elle n'est pas recuite
    const percee = { id: 'espace', groupe: new THREE.Group(), rect: { portesFond: [{ vers: 'baie' }] } };
    const b = await brancherAssets({ moteur, torche: creerTorche(), monde, envoyer, importer: fauxImporteur(salleFactice, objet), salles: () => ({ oeuvres: [] }) });
    await b.approcher(percee);
    expect(b.etat.ajournees).toEqual(['espace']);
    expect(percee.groupe.getObjectByName('salle-cuite')).toBeUndefined();
    const recuit = { ...manifeste, salles: { ...manifeste.salles, espace: { ...manifeste.salles.espace, portes: ['baie'] } } };
    const c = await brancherAssets({ moteur, torche: creerTorche(), monde, importer: fauxImporteur(salleFactice, objet), manifeste: recuit, salles: () => ({ oeuvres: [] }) });
    const percee2 = { id: 'espace', groupe: new THREE.Group(), rect: { portesFond: [{ vers: 'baie' }] } };
    await c.approcher(percee2);
    expect(percee2.groupe.getObjectByName('salle-cuite')).toBeDefined();
    // une salle pas encore construite est revue plus tard
    const pasPrete = { id: 'savoir', groupe: new THREE.Group(), construite: false };
    await c.approcher(pasPrete);
    pasPrete.construite = true;
    await c.approcher(pasPrete);
    expect(c.etat.ajournees).not.toContain('savoir');
    // sans manifeste : rien
    await expect(brancherAssets({ moteur, torche: creerTorche(), monde, envoyer: async () => ({ ok: false }) })).resolves.toBeNull();
  });

  it('prend un manifeste déjà lu, et suit la table de la bascule pour une œuvre renommée', async () => {
    const moteur = fauxMoteur();
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    monde.oeuvres[1].oeuvre.id = 'nouvel-id-2031';
    const lu = { ...manifeste, bascule: { remplace: { [OEUVRES[1].id]: 'nouvel-id-2031' } } };
    const envoyerJamais = vi.fn();
    const a = await brancherAssets({ moteur, torche: creerTorche(), monde, envoyer: envoyerJamais, importer: fauxImporteur(salleFactice, objet), manifeste: lu });
    expect(envoyerJamais).not.toHaveBeenCalled();
    expect(a.etat.oeuvres).toEqual(['nouvel-id-2031']);
  });

  it('n’attend pas un manifeste trop lent', async () => {
    const immediate = (fn) => fn();
    await expect(auPlusTard(new Promise(() => {}), 2000, immediate)).resolves.toBeNull();
    await expect(auPlusTard(Promise.resolve(manifeste), 2000, () => {})).resolves.toBe(manifeste);
  });

  it('retrouve l’objet d’une œuvre sous son ancien ou son nouveau nom', () => {
    const objetA = { glb: 'a.glb' };
    const objetB = { glb: 'b.glb' };
    const m = { oeuvres: { ancien: objetA, neuve: objetB }, bascule: { remplace: { ancien: 'nouveau', vieille: 'neuve', perdu: 'introuvable' } } };
    expect(entreeOeuvre(m, 'ancien')).toBe(objetA);
    expect(entreeOeuvre(m, 'nouveau')).toBe(objetA);
    expect(entreeOeuvre(m, 'vieille')).toBe(objetB);
    expect(entreeOeuvre(m, 'introuvable')).toBeNull();
    expect(entreeOeuvre(m, 'inconnu')).toBeNull();
    expect(entreeOeuvre(null, 'ancien')).toBeNull();
    expect([...idsAvecObjet(m)].sort()).toEqual(['ancien', 'neuve', 'nouveau', 'vieille']);
    expect(idsAvecObjet(null).size).toBe(0);
    expect([...idsAvecObjet({ oeuvres: { x: objetA } })]).toEqual(['x']);
  });

  it('instancie les socles d’une salle à leurs places, avec la transformation du nœud du GLB', () => {
    const groupe = new THREE.Group();
    groupe.position.set(10, 0, 0);
    const geo = new THREE.BoxGeometry();
    for (const [x, z, r] of [[1, 2, 0], [3, 4, Math.PI / 2]]) {
      const pied = new THREE.Group();
      pied.position.set(x, 0, z);
      pied.rotation.y = r;
      const socle = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      socle.userData.socle = true;
      pied.add(socle);
      groupe.add(pied);
    }
    const cache = new THREE.Mesh(geo);
    cache.userData.socle = true;
    cache.visible = false;
    groupe.add(cache);
    const base = new THREE.Matrix4().makeScale(2, 2, 2);
    const r = instancierSocles(groupe, geo, new THREE.MeshBasicMaterial(), base);
    expect(r.socles).toHaveLength(2);
    expect(r.inst.count).toBe(2);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Vector3();
    r.inst.getMatrixAt(1, m);
    m.decompose(p, q, e);
    expect(p.toArray()).toEqual([3, 0, 4]);
    expect(e.x).toBeCloseTo(2, 6);
    expect(instancierSocles(new THREE.Group(), geo, new THREE.MeshBasicMaterial())).toBeNull();
  });

  it('trouve aussi les textures des matières de shader, des points et des multi-matières', () => {
    const t1 = new THREE.Texture();
    const t2 = new THREE.Texture();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({ uniforms: { uCarte: { value: t1 }, uNombre: { value: 3 } } })));
    g.add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: t2 })));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshBasicMaterial({ map: t1 }), null]));
    expect(texturesDe(g)).toEqual([t1, t2]);
  });

  it('pose le socle mouluré de l’atelier en instances dans une salle, et cache les boîtes', async () => {
    const moteur = fauxMoteur();
    const monde = construireMusee({ torche: creerTorche(), doc: null });
    const avecSocle = { ...manifeste, socle: { glb: 'objet-socle.glb' } };
    const a = await brancherAssets({ moteur, torche: creerTorche(), monde, importer: fauxImporteur(salleFactice, objet), manifeste: avecSocle, salles: () => ({ oeuvres: [] }) });
    const zone = { id: 'labo', groupe: new THREE.Group(), construite: true };
    const boite = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    boite.userData.socle = true;
    zone.groupe.add(boite);
    await a.approcher(zone);
    expect(zone.groupe.getObjectByName('socles-atelier').count).toBe(1);
    expect(boite.visible).toBe(false);
    expect(a.etat.socles).toBe(1);
    // une salle sans socle : rien
    const vide = { id: 'guide', groupe: new THREE.Group(), construite: true };
    await a.approcher(vide);
    expect(vide.groupe.getObjectByName('socles-atelier')).toBeUndefined();
  });

  it('trouve les textures d’un objet, une fois chacune', () => {
    const t = new THREE.Texture();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map: t, lightMap: t })));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()));
    expect(texturesDe(g)).toEqual([t]);
  });
});