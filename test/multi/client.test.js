// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { monterCalque } from '../../www/musee/multi/calque.js';
import { ARRIERE_PLAN_MS, SUCCES_COMMUN, ajouterJetonCaisse, brancherMulti, debloquerSuccesCarnet, eclatSigne, netteteNom, simulerAutres, simulerDans } from '../../www/musee/multi/multi.js';
import { PROFIL, creerSilhouettes, geometrieLuciole, materiauLueur } from '../../www/musee/multi/silhouettes.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('avatar de luciole', () => {
  it('a la taille d’un visiteur, du sol au sommet de la tête', () => {
    const g = geometrieLuciole(THREE);
    g.computeBoundingBox();
    expect(g.boundingBox.min.y).toBeCloseTo(0);
    expect(g.boundingBox.max.y).toBeCloseTo(1.72);
    expect(g.boundingBox.max.x).toBeCloseTo(0.24, 2);
    expect(PROFIL.every(([r, y], k) => r >= 0 && (k === 0 || y > PROFIL[k - 1][1]))).toBe(true);
  });

  it('brille par les bords, en additif, sans écrire la profondeur', () => {
    const m = materiauLueur(THREE, 0xd3f06a, 0.5);
    expect(m.uniforms.uCouleur.value.getHex()).toBe(0xd3f06a);
    expect(m.uniforms.uForce.value).toBe(0.5);
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.depthWrite).toBe(false);
    expect(m.vertexShader).toContain('instanceMatrix');
    expect(m.fragmentShader).toContain('bord');
    expect(m.uniforms.uCoeur.value).toBe(0);
  });

  it('la lampe tenue est un halo qui brille au centre', () => {
    expect(materiauLueur(THREE, 0xffd49a, 1.4, 'coeur').uniforms.uCoeur.value).toBe(1);
    const [, lampes] = creerSilhouettes(THREE).groupe.children;
    expect(lampes.material.uniforms.uCoeur.value).toBe(1);
    lampes.geometry.computeBoundingSphere();
    expect(lampes.geometry.boundingSphere.radius).toBeCloseTo(0.13);
  });
});

describe('silhouettes en InstancedMesh', () => {
  it('place corps, lampes et faisceaux ; un faisceau éteint est réduit à rien', () => {
    const s = creerSilhouettes(THREE, { max: 3 });
    expect(s.groupe.children).toHaveLength(3);
    expect(s.maj([{ v: [1, 1.62, 2, 0, 0, 1] }, { v: [3, 1.62, 4, Math.PI / 2, 0.2, 0] }])).toBe(2);
    const [corps, , faisceaux] = s.groupe.children;
    expect(corps.count).toBe(2);
    const m = new THREE.Matrix4();
    corps.getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.x).toBeCloseTo(1);
    expect(p.y).toBeCloseTo(0);
    faisceaux.getMatrixAt(1, m);
    expect(new THREE.Vector3().setFromMatrixScale(m).length()).toBe(0);
    // intensité par visiteur : 1 par défaut, plus forte pour qui fait un signe
    const c = new THREE.Color();
    corps.getColorAt(0, c);
    expect(c.r).toBe(1);
    s.maj([{ v: [1, 1.62, 2, 0, 0, 1], eclat: 2.2 }]);
    corps.getColorAt(0, c);
    expect(c.r).toBeCloseTo(2.2);
    expect(corps.material.fragmentShader).toContain('vEclat');
    expect(s.maj(new Array(5).fill({ v: [0, 1.6, 0, 0, 0, 1] }))).toBe(3);
    const scene = new THREE.Scene();
    scene.add(s.groupe);
    s.liberer();
    expect(scene.children).toHaveLength(0);
  });
});

describe('calque des lucioles', () => {
  it('place les noms, montre les signes, cache ce qui est hors champ et retire les absents', () => {
    const c = monterCalque(document, { fenetre: window });
    c.placer([
      { i: 2, nom: 'Luciole d’ambre', ecran: { x: 100, y: 50, visible: true }, signe: 'salut' },
      { i: 3, nom: 'Luciole de jade', ecran: { x: 0, y: 0, visible: false } },
    ]);
    const noms = document.querySelectorAll('.multi-nom');
    expect(noms).toHaveLength(2);
    expect(noms[0].textContent).toContain('Salut !');
    expect(noms[0].style.transform).toContain('translate(100.0px, 50.0px)');
    expect(noms[1].hidden).toBe(true);
    expect(noms[0].style.opacity).toBe('1');
    c.placer([{ i: 2, nom: 'Luciole d’ambre', ecran: { x: 1, y: 1, visible: true, nettete: 0.25 } }]);
    expect(document.querySelectorAll('.multi-nom')).toHaveLength(1);
    expect(document.querySelector('.multi-nom').style.opacity).toBe('0.25');
    // hors champ : repère au bord, centré, opaque
    c.placer([{ i: 2, nom: 'Luciole d’ambre', ecran: { x: 0, y: 0, visible: false, bord: { x: 772, y: 300, angle: 0 } }, signe: 'suivre' }]);
    const repere = document.querySelector('.multi-nom');
    expect(repere.hidden).toBe(false);
    expect(repere.classList.contains('hors-champ')).toBe(true);
    expect(repere.style.transform).toBe('translate(772.0px, 300.0px) translate(-50%, -50%)');
    expect(repere.textContent).toContain('Suis-moi');
    c.placer([{ i: 2, nom: 'Luciole d’ambre', ecran: { x: 0, y: 0, visible: false, bord: null } }]);
    expect(document.querySelector('.multi-nom').hidden).toBe(true);
    c.retirer();
    expect(document.querySelector('.multi')).toBeNull();
  });

  it('montre les 4 signes seulement à plusieurs, par bouton ou par les touches 1 à 4', () => {
    const signes = [];
    const c = monterCalque(document, { fenetre: window, surEmote: (e) => signes.push(e) });
    const barre = document.querySelector('.multi-emotes');
    expect(barre.hidden).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }));
    expect(signes).toEqual([]);
    c.presence(3, 'Luciole de miel');
    expect(barre.hidden).toBe(false);
    expect(document.querySelector('.multi-presence').textContent).toBe('3 lucioles dans le musée. Tu es Luciole de miel.');
    document.querySelector('[data-emote="bravo"]').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(signes).toEqual(['bravo', 'suivre']);
    c.presence(1, 'Luciole de miel');
    expect(document.querySelector('.multi-presence').textContent).toBe('');
  });

  it('annonce, puis efface l’annonce', () => {
    const c = monterCalque(document, { fenetre: window });
    const plus = [];
    c.annoncer('Réveil commun', 10, (f) => plus.push(f));
    const annonce = document.querySelector('.multi-annonce');
    expect(annonce.textContent).toBe('Réveil commun');
    c.annoncer('Deuxième', 10, (f) => plus.push(f));
    plus[0]();
    expect(annonce.textContent).toBe('Deuxième');
    plus[1]();
    expect(annonce.textContent).toBe('');
  });
});

function jeuFactice({ recherche = '?multi=1', avecSurImage = true } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
  camera.position.set(0, 1.62, 5);
  camera.updateMatrixWorld();
  const reveils = [];
  const rappels = [];
  const torches = [];
  const fenetre = { location: { search: recherche }, innerWidth: 800, innerHeight: 600, addEventListener: () => {}, removeEventListener: () => {}, requestAnimationFrame: vi.fn(() => 7), cancelAnimationFrame: vi.fn() };
  const jeu = {
    THREE,
    scene,
    camera,
    doc: document,
    fenetre,
    etat: { yaw: 0, pitch: 0 },
    torche: { allumee: true, eclairage: (centre) => (centre === 'trou' ? 0.9 : 0) },
    oeuvres: [{ oeuvre: { id: 'trou-noir', titre: 'La première image d’un trou noir' }, centre: 'trou', rayon: 0.5 }],
    reveil: { maj: (...a) => reveils.push(a) },
    surImage: avecSurImage ? (f) => rappels.push(f) : undefined,
    torchesAutres: { definir: (l) => torches.push(l) },
  };
  return { jeu, scene, camera, reveils, rappels, torches, fenetre };
}

function reseauFactice() {
  const r = { envoyes: [], ouvert: true };
  r.creer = ({ surMessage, surEtat }) => {
    Object.assign(r, { surMessage, surEtat });
    return { envoyer: (m) => (r.ouvert ? r.envoyes.push(m) && true : false), fermer: () => (r.ferme = true), suspendre: () => {}, reprendre: () => {} };
  };
  return r;
}

describe('brancherMulti', () => {
  it('suit l’instance : arrivées, positions lissées, signes, départs, torches et noms', () => {
    let t = 1000;
    const r = reseauFactice();
    const { jeu, scene, rappels, torches } = jeuFactice();
    const multi = brancherMulti(jeu, { reseau: r.creer, horloge: () => t, ajouterJeton: () => {} });
    expect(document.querySelector('link[href="/musee/multi/multi.css"]')).not.toBeNull();
    expect(scene.getObjectByName('visiteurs')).toBeDefined();
    r.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', hz: 10, autres: [{ i: 2, nom: 'Luciole d’ambre', v: [0, 1.62, 0, 0, 0, 1] }] });
    r.surMessage({ t: 'n', n: 3 });
    r.surMessage({ t: 'arrive', i: 3, nom: 'Luciole de jade' });
    r.surMessage({ t: 'p', i: 3, v: [1, 1.62, 1, 0, 0, 1] });
    r.surMessage({ t: 'p', i: 3, v: [9999, 1, 1, 0, 0, 1] });
    r.surMessage({ t: 'e', i: 2, e: 'salut' });
    r.surMessage({ t: 'e', i: 42, e: 'salut' });
    expect(multi.visiteurs).toBe(2);
    t += 150;
    rappels[0](0.016, t / 1000);
    expect(torches.at(-1)).toHaveLength(2);
    const premiere = torches.at(-1)[0];
    rappels[0](0.016, t / 1000);
    expect(torches.at(-1)).toBe(torches.at(-2)); // le même tableau, réutilisé d'une image à l'autre
    expect(torches.at(-1)[0]).toBe(premiere);
    expect(document.querySelectorAll('.multi-nom')).toHaveLength(2);
    expect(document.body.textContent).toContain('Salut !');
    // je bouge : ma position part, puis l'œuvre que vise ma lampe
    expect(r.envoyes.find((m) => m.t === 'p').v).toEqual([0, 1.62, 5, 0, 0, 1]);
    expect(r.envoyes.find((m) => m.t === 'vise')).toEqual({ t: 'vise', o: 'trou-noir' });
    expect(document.querySelector('.multi-lecteur').textContent).toBe('Luciole de jade entre dans le musée.');
    r.surMessage({ t: 'part', i: 3 });
    expect(document.querySelector('.multi-lecteur').textContent).toBe('Luciole de jade quitte le musée.');
    r.surMessage({ t: 'part', i: 99 });
    expect(document.querySelector('.multi-lecteur').textContent).toBe('Luciole de jade quitte le musée.');
    r.surMessage({ t: 'hz', hz: 2 });
    expect(multi.moi().hz).toBe(2);
    expect(multi.visiteurs).toBe(1);
    r.surEtat('ouvert');
    r.surEtat('ferme');
    expect(multi.visiteurs).toBe(0);
    multi.arreter();
    expect(r.ferme).toBe(true);
    expect(document.querySelector('.multi')).toBeNull();
    expect(torches.at(-1)).toEqual([]);
  });

  it('réveil commun : réveille l’œuvre, ajoute un jeton et le succès une seule fois, annonce et prévient la page', () => {
    const r = reseauFactice();
    const { jeu, reveils } = jeuFactice();
    const jetons = [];
    const evenements = [];
    document.addEventListener('reveil-commun', (e) => evenements.push(e.detail));
    const succes = [];
    const multi = brancherMulti(jeu, { reseau: r.creer, horloge: () => 0, ajouterJeton: (n) => jetons.push(n), debloquerSucces: (id) => succes.push(id) });
    r.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [{ i: 2, nom: 'Luciole d’ambre' }] });
    r.surMessage({ t: 'commun', o: 'trou-noir', i: [1, 2] });
    expect(reveils).toEqual([['trou-noir', 1, 1]]);
    expect(jetons).toEqual([1]);
    expect(evenements).toEqual([{ id: 'trou-noir', avec: ['Luciole d’ambre'] }]);
    expect(document.querySelector('.multi-annonce').textContent).toBe('Réveil commun avec Luciole d’ambre : « La première image d’un trou noir » · +1 jeton');
    r.surMessage({ t: 'commun', o: 'trou-noir', i: [1, 2] });
    expect(jetons).toEqual([1]);
    expect(succes).toEqual(['reveil-commun']);
    // témoin d'un réveil commun des autres, et œuvre inconnue ici
    r.surMessage({ t: 'arrive', i: 3, nom: 'Luciole de jade' });
    r.surMessage({ t: 'commun', o: 'trou-noir', i: [2, 3] });
    expect(document.querySelector('.multi-annonce').textContent).toBe('Luciole d’ambre et Luciole de jade ont réveillé « La première image d’un trou noir » ensemble.');
    r.surMessage({ t: 'commun', o: 'inconnue', i: [1, 2] });
    expect(reveils).toHaveLength(2);
    multi.arreter();
  });

  it('?multi=12 : 11 visiteurs simulés sans réseau, et sa propre boucle sans surImage', () => {
    const r = reseauFactice();
    const { jeu, fenetre } = jeuFactice({ recherche: '?multi=12', avecSurImage: false });
    const multi = brancherMulti(jeu, { reseau: r.creer, horloge: () => 500 });
    expect(r.surMessage).toBeUndefined();
    expect(fenetre.requestAnimationFrame).toHaveBeenCalled();
    fenetre.requestAnimationFrame.mock.calls[0][0]();
    expect(jeu.scene.getObjectByName('visiteurs').children[0].count).toBe(11);
    expect(document.querySelector('.multi-presence').textContent).toContain('12 lucioles');
    multi.arreter();
    expect(fenetre.cancelAnimationFrame).toHaveBeenCalled();
    expect(simulerAutres(3, 0)).toHaveLength(3);
    // chacun son signe, 2,5 s toutes les 9 s, en décalé
    const vues = Array.from({ length: 4 }, () => ({ v: new Array(6) }));
    simulerDans(vues, 4, 0);
    expect(vues.map((x) => x.signe)).toEqual(['salut', 'regarde', 'bravo', 'suivre']);
    simulerDans(vues, 4, 8);
    expect(vues.map((x) => x.signe)).toEqual([null, null, 'bravo', 'suivre']);
    expect([2, 4, 10, 16, 30].map((d) => netteteNom(d))).toEqual([1, 1, 0.5, 0, 0]);
    expect([eclatSigne(null, 0), eclatSigne({ depuis: 0 }, 0), eclatSigne({ depuis: 0 }, 500), eclatSigne({ depuis: 0 }, 2000)]).toEqual([1, 2.2, 1.6, 1]);
  });

  it('un visiteur dans le dos devient un repère au bord ; « Suis-moi » y reste 10 s', () => {
    let t = 1000;
    const r = reseauFactice();
    const { jeu, rappels } = jeuFactice();
    brancherMulti(jeu, { reseau: r.creer, horloge: () => t });
    r.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [{ i: 2, nom: 'Luciole d’ambre', v: [0, 1.62, 9, 0, 0, 1] }] });
    r.surMessage({ t: 'e', i: 2, e: 'suivre' });
    t += 5000;
    rappels[0]();
    const repere = document.querySelector('.multi-nom');
    expect(repere.classList.contains('hors-champ')).toBe(true);
    expect(repere.textContent).toContain('Suis-moi');
    t += 6000;
    rappels[0]();
    expect(document.querySelector('.multi-nom').textContent).not.toContain('Suis-moi');
    // trop loin : plus de repère
    r.surMessage({ t: 'p', i: 2, v: [0, 1.62, 60, 0, 0, 1] });
    t += 300;
    rappels[0]();
    expect(document.querySelector('.multi-nom').hidden).toBe(true);
  });

  it('onglet caché plus d’une minute : la place est rendue ; au retour, on revient', () => {
    const appels = [];
    const minuteries = [];
    const { jeu } = jeuFactice();
    const multi = brancherMulti(jeu, {
      reseau: () => ({ envoyer: () => true, fermer: () => appels.push('fermer'), suspendre: () => appels.push('suspendre'), reprendre: () => appels.push('reprendre') }),
      minuterie: (f, ms) => minuteries.push({ f, ms }),
      annuler: () => appels.push('annuler'),
    });
    const visibilite = (etat) => {
      Object.defineProperty(document, 'visibilityState', { value: etat, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    visibilite('hidden');
    visibilite('hidden'); // une seule attente à la fois
    expect(minuteries).toHaveLength(1);
    expect(minuteries[0].ms).toBe(ARRIERE_PLAN_MS);
    minuteries[0].f();
    expect(appels).toEqual(['suspendre']);
    visibilite('visible');
    expect(appels).toEqual(['suspendre', 'annuler', 'reprendre']);
    multi.arreter();
    visibilite('hidden');
    expect(minuteries).toHaveLength(1); // plus écouté après arreter
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('seul dans l’instance : rien n’est envoyé', () => {
    const r = reseauFactice();
    const { jeu, rappels } = jeuFactice();
    brancherMulti(jeu, { reseau: r.creer, horloge: () => 5000 });
    r.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [] });
    r.surMessage({ t: 'n', n: 1 });
    rappels[0]();
    expect(r.envoyes).toEqual([]);
  });

  it('le bonus passe par la caisse de la machine, sans jamais casser le jeu', async () => {
    const ajouts = [];
    expect(await ajouterJetonCaisse(1, async () => ({ creerCaisse: () => ({ ajouter: (n) => ajouts.push(n) && 4 }) }))).toBe(4);
    expect(ajouts).toEqual([1]);
    expect(await ajouterJetonCaisse(1, async () => { throw new Error('absente'); })).toBeNull();
  });

  it('le succès « À deux lampes » passe par le carnet de visite, et son absence ne casse rien', async () => {
    const debloques = [];
    const carnet = async () => ({ succes: { debloquer: (id) => (debloques.push(id), debloques.length === 1) } });
    expect(await debloquerSuccesCarnet(SUCCES_COMMUN, carnet)).toBe(true);
    expect(await debloquerSuccesCarnet(SUCCES_COMMUN, carnet)).toBe(false); // le carnet ne le compte qu'une fois
    expect(debloques).toEqual(['reveil-commun', 'reveil-commun']);
    expect(await debloquerSuccesCarnet(SUCCES_COMMUN, async () => { throw new Error('absent'); })).toBeNull();
    expect(await debloquerSuccesCarnet(SUCCES_COMMUN, async () => ({}))).toBeNull();
  });
});
