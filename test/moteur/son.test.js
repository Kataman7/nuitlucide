// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BAISSE_VOIX, chargerVoix, choisirParId, creerDeclencheurs, creerFileVoix, creerSon, creerTirage, indexerSons, prioriteDe, REGLES, voixPermise } from '../../www/musee/moteur/son.js';

const son = (id, type, cle, extra = {}) => ({ id, declencheur: cle ? { type, cle } : { type }, url: `/a/${id}.mp3`, duree: 2, volume: 0.8, spatial: false, texte: null, ...extra });
const MANIFESTE = {
  version: 1,
  sons: [
    son('accueil', 'evenement', 'entree-avec-son', { texte: 'Approche.' }),
    son('salle-sante', 'salle', 'sante', { texte: 'La salle de la santé.' }),
    son('amb-hall', 'ambiance', 'hall', { boucle: true, volume: 0.25 }),
    son('amb-sante', 'ambiance', 'sante', { boucle: true, volume: 0.25 }),
    son('pas-1', 'effet', 'pas'),
    son('pas-2', 'effet', 'pas'),
    son('chuchotement-1', 'endormie', null, { spatial: true, texte: 'Par ici…' }),
    son('chuchotement-2', 'endormie', null, { spatial: true }),
  ],
};

// un faux AudioContext : il enregistre ce qui est joué et branché
function fauxContexte() {
  const param = (v = 0) => ({ value: v, setTargetAtTime(x) {
    this.value = x;
  } });
  const noeud = () => ({ connect: vi.fn(), gain: param(1) });
  const ctx = {
    currentTime: 0,
    destination: {},
    joues: [],
    listener: { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(), upX: param(), upY: param(), upZ: param() },
    createGain: () => noeud(),
    createPanner: () => ({ connect: vi.fn(), positionX: param(), positionY: param(), positionZ: param() }),
    createBufferSource() {
      const s = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), loop: false, buffer: null };
      ctx.joues.push(s);
      return s;
    },
    decodeAudioData: async (b) => ({ tampon: b }),
  };
  return ctx;
}
const envoyerFaux = vi.fn(async (url) => ({ arrayBuffer: async () => url }));
const attendre = () => new Promise((r) => setTimeout(r, 0));

describe('le manifeste des sons', () => {
  it('se charge depuis /api/voix, et rien sans réseau', async () => {
    await expect(chargerVoix(async () => ({ ok: true, json: async () => MANIFESTE }))).resolves.toBe(MANIFESTE);
    await expect(chargerVoix(async () => ({ ok: true, json: async () => ({}) }))).resolves.toBeNull();
    await expect(chargerVoix(async () => ({ ok: false }))).resolves.toBeNull();
    await expect(chargerVoix(async () => Promise.reject(new Error('x')))).resolves.toBeNull();
    await expect(chargerVoix(null)).resolves.toBeNull();
  });

  it('range les sons par déclencheur', () => {
    const index = indexerSons(MANIFESTE);
    expect(index.get('evenement:entree-avec-son')[0].id).toBe('accueil');
    expect(index.get('effet:pas')).toHaveLength(2);
    expect(index.get('endormie')).toHaveLength(2);
    expect(indexerSons(null).size).toBe(0);
  });

  it('donne toujours le même chuchotement à une œuvre, et tire la radio sans répétition', () => {
    expect(choisirParId('tuile-mer-2034', 10)).toBe(choisirParId('tuile-mer-2034', 10));
    expect(choisirParId('x', 0)).toBe(0);
    const tirer = creerTirage(4, () => 0);
    const vus = [tirer(), tirer(), tirer(), tirer()];
    expect([...vus].sort()).toEqual([0, 1, 2, 3]);
    expect(tirer()).toBeGreaterThanOrEqual(0);
    expect(creerTirage(0)()).toBe(-1);
    expect(creerTirage(3)()).toBeLessThan(3);
  });
});

describe('la file des voix', () => {
  it('une voix à la fois, la suivante quand la précédente est finie', () => {
    const f = creerFileVoix();
    expect(f.suivante(0)).toBeNull();
    f.ajouter({ son: { duree: 2 } });
    f.ajouter({ son: {} });
    expect(f.suivante(0).fin).toBe(2);
    expect(f.suivante(1)).toBeNull();
    expect(f.occupee).toBe(true);
    expect(f.suivante(2.1).fin).toBeCloseTo(5.1, 12);
    expect(f.suivante(6)).toBeNull();
    expect(f.occupee).toBe(false);
    expect(f.courante).toBeNull();
  });
});

describe('le lecteur', () => {
  it('dit une voix avec son sous-titre, baisse l’ambiance pendant qu’elle parle, puis la remonte', async () => {
    const contexte = fauxContexte();
    const sousTitre = document.createElement('p');
    let t = 0;
    const s = creerSon({ contexte, manifeste: MANIFESTE, sousTitre, envoyer: envoyerFaux, horloge: () => t });
    expect(s.ambiance('hall')).toBe(true);
    expect(s.ambiance('hall')).toBe(false);
    expect(s.direCle('evenement:entree-avec-son')).toBe(true);
    expect(s.direCle('evenement:inconnu')).toBe(false);
    expect(s.dire(null)).toBe(false);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 1.6, 2);
    camera.updateMatrixWorld();
    expect(s.maj(camera).son.id).toBe('accueil');
    expect(sousTitre.textContent).toBe('Approche.');
    expect(sousTitre.hidden).toBe(false);
    expect(contexte.listener.positionX.value).toBe(1);
    expect(s.parle).toBe(true);
    await attendre();
    // l'ambiance du hall et la voix jouent ; la première est en boucle
    expect(contexte.joues.some((j) => j.loop)).toBe(true);
    t = 3;
    expect(s.maj(camera)).toBeNull();
    expect(sousTitre.hidden).toBe(true);
    expect(s.parle).toBe(false);
    expect(BAISSE_VOIX).toBe(0.5);
  });

  it('change d’ambiance en fondu croisé, joue les effets et place les sons spatiaux', async () => {
    const contexte = fauxContexte();
    const s = creerSon({ contexte, manifeste: MANIFESTE, envoyer: envoyerFaux });
    s.ambiance('hall');
    await attendre();
    s.ambiance('sante');
    await attendre();
    await attendre();
    expect(contexte.joues[0].stop).toHaveBeenCalled();
    expect(s.ambiance('labo')).toBe(false);
    await expect(s.effet('pas', 3)).resolves.toBeTruthy();
    expect(s.effet('inconnu')).toBeNull();
    const panneau = vi.spyOn(contexte, 'createPanner');
    s.dire(s.index.get('endormie')[0], { position: { x: 3, y: 1.5, z: -2 } });
    s.maj(null);
    await attendre();
    expect(panneau).toHaveBeenCalled();
    // le volume des réglages, borné ; couper puis rendre le son retrouve ce volume
    expect(s.volume(2)).toBe(1);
    expect(s.volume(0.4)).toBe(0.4);
    expect(s.volume('x')).toBe(0);
    s.volume(0.4);
    // couper : plus d'effets ; basculer rend le son
    s.couper();
    expect(s.coupe).toBe(true);
    expect(s.effet('pas')).toBeNull();
    expect(s.basculer()).toBe(true);
    expect(s.coupe).toBe(false);
  });

  it('la radio passe par un filtre de haut-parleur (300 à 3 000 Hz)', async () => {
    const contexte = fauxContexte();
    const filtres = [];
    contexte.createBiquadFilter = () => {
      const f = { connect: vi.fn(), frequency: { value: 0 }, Q: { value: 0 } };
      filtres.push(f);
      return f;
    };
    const s = creerSon({ contexte, manifeste: MANIFESTE, envoyer: envoyerFaux });
    s.dire(son('radio-1', 'radio', null, { personnage: 'radio', texte: 'Le musée fermera…' }));
    s.maj(null);
    await attendre();
    expect(filtres).toHaveLength(1);
    expect(filtres[0].type).toBe('bandpass');
    expect(filtres[0].frequency.value).toBeCloseTo(948.7, 1);
    expect(filtres[0].Q.value).toBeCloseTo(0.351, 3);
  });

  it('les sous-titres avancent à l’horloge de la page, même avec un contexte audio suspendu', () => {
    const contexte = fauxContexte();
    let t = 0;
    const sousTitre = document.createElement('p');
    const s = creerSon({ contexte, manifeste: MANIFESTE, sousTitre, envoyer: envoyerFaux, horloge: () => t });
    s.direCle('evenement:entree-avec-son');
    s.maj(null);
    expect(sousTitre.hidden).toBe(false);
    t = 5;
    s.maj(null);
    expect(sousTitre.hidden).toBe(true);
    expect(contexte.currentTime).toBe(0);
  });

  it('un fichier introuvable est ignoré, et chargé une seule fois', async () => {
    const contexte = fauxContexte();
    const envoyer = vi.fn(async () => Promise.reject(new Error('404')));
    const s = creerSon({ contexte, manifeste: MANIFESTE, envoyer });
    await expect(s.effet('pas')).resolves.toBeNull();
    await expect(s.effet('pas')).resolves.toBeNull();
    expect(envoyer).toHaveBeenCalledOnce();
  });
});

describe('quand jouer quoi', () => {
  const fauxLecteur = (manifeste = MANIFESTE) => ({
    index: indexerSons({ sons: [...manifeste.sons, son('radio-1', 'radio', null, { texte: 'Le musée fermera…' }), son('radio-2', 'radio', null)] }),
    parle: false,
    ambiance: vi.fn(),
    direCle: vi.fn(),
    dire: vi.fn(),
    effet: vi.fn(),
  });

  it('une salle : son ambiance à chaque entrée, sa voix la première fois seulement', () => {
    const l = fauxLecteur();
    const d = creerDeclencheurs(l, { alea: () => 0 });
    d.zone(null);
    d.zone('sante');
    d.zone('galerie');
    d.zone('sante');
    expect(l.ambiance.mock.calls.map(([c]) => c)).toEqual(['sante', 'galerie', 'sante']);
    expect(l.direCle.mock.calls.map(([c]) => c)).toEqual(['salle:sante', 'salle:galerie']);
  });

  it('un réveil : carillon et voix placée ; dix réveils, puis tous ; lucioles en alternance ; final ; lampe', () => {
    const l = fauxLecteur();
    const d = creerDeclencheurs(l, { alea: () => 0 });
    d.reveil('tuile-mer-2034', { x: 1, y: 1, z: 1 }, 1, 40);
    expect(l.effet).toHaveBeenCalledWith('reveil');
    expect(l.direCle).toHaveBeenCalledWith('oeuvre:tuile-mer-2034', { position: { x: 1, y: 1, z: 1 } });
    d.reveil('x', null, 10, 40);
    expect(l.direCle).toHaveBeenCalledWith('evenement:dix-reveils');
    d.reveil('y', null, 40, 40);
    expect(l.direCle).toHaveBeenCalledWith('evenement:tous-reveilles');
    d.luciole();
    d.luciole();
    expect(l.direCle.mock.calls.filter(([c]) => c === 'secret:luciole').map(([, o]) => o.variante)).toEqual([0, 1]);
    d.final();
    expect(l.direCle).toHaveBeenCalledWith('evenement:final-1639');
    d.lampe(true);
    d.lampe(false);
    expect(l.effet).toHaveBeenCalledWith('lampe-allumer');
    expect(l.effet).toHaveBeenCalledWith('lampe-eteindre');
  });

  it('les pas tous les 0,55 m (0,9 m en courant), puis « premiers pas » après 3 s de marche', () => {
    const l = fauxLecteur();
    const d = creerDeclencheurs(l, { alea: () => 2 });
    d.marcher(0);
    d.marcher(0.3, false, 1);
    expect(l.effet).not.toHaveBeenCalled();
    d.marcher(0.3, false, 1);
    expect(l.effet).toHaveBeenCalledWith('pas', 2);
    d.marcher(0.6, true, 0.5);
    expect(l.effet).toHaveBeenCalledTimes(1);
    d.marcher(0.4, true, 1);
    expect(l.effet).toHaveBeenCalledTimes(2);
    expect(l.direCle.mock.calls.filter(([c]) => c === 'evenement:premiers-pas')).toHaveLength(1);
    d.marcher(1, false, 5);
    expect(l.direCle.mock.calls.filter(([c]) => c === 'evenement:premiers-pas')).toHaveLength(1);
  });

  it('relance après un long moment sans réveil, radio toutes les 5 à 8 minutes, chuchotements rares des œuvres proches', () => {
    const l = fauxLecteur();
    const d = creerDeclencheurs(l, { alea: () => 0 });
    for (let i = 0; i < REGLES.relance; i++) d.attendre(1);
    expect(l.direCle).toHaveBeenCalledWith('evenement:relance');
    for (let i = 0; i < REGLES.radio[0]; i++) d.attendre(1);
    expect(l.dire.mock.calls.some(([s]) => s.id.startsWith('radio'))).toBe(true);
    // jamais par-dessus une voix
    l.parle = true;
    l.dire.mockClear();
    for (let i = 0; i < 400; i++) d.attendre(1);
    expect(l.dire).not.toHaveBeenCalled();
    l.parle = false;
    // une œuvre endormie proche chuchote, toujours le même, puis attend 20 s ; trop loin, rien
    const proche = { id: 'tuile-mer-2034', centre: { x: 0, y: 1, z: 0 }, distance: 3 };
    const chuchotes = () => l.dire.mock.calls.filter(([s]) => s.id.startsWith('chuchotement'));
    d.attendre(1, [proche, { ...proche, id: 'loin', distance: 12 }]);
    expect(chuchotes()).toHaveLength(1);
    expect(chuchotes()[0][1]).toEqual({ position: proche.centre });
    d.attendre(1, [proche]);
    expect(chuchotes()).toHaveLength(1);
    for (let i = 0; i < REGLES.chuchote[0]; i++) d.attendre(1, [proche]);
    expect(chuchotes()).toHaveLength(2);
    expect(chuchotes()[1][0]).toBe(chuchotes()[0][0]);
  });

  it('sans radio ni chuchotement dans le manifeste, le temps passe sans rien jouer', () => {
    const l = { index: new Map(), parle: false, ambiance: vi.fn(), direCle: vi.fn(), dire: vi.fn(), effet: vi.fn() };
    const d = creerDeclencheurs(l);
    for (let i = 0; i < 400; i++) d.attendre(1, [{ id: 'a', centre: {}, distance: 1 }]);
    expect(l.dire).not.toHaveBeenCalled();
  });
});

describe('une voix à la fois, par priorité', () => {
  const voix = (priorite, duree = 2) => ({ son: { duree, texte: priorite }, priorite });

  it('la plus prioritaire d’abord, trois en attente au plus, pas de chuchotement en file', () => {
    const f = creerFileVoix();
    const radio = voix('radio');
    expect(f.ajouter(radio)).toBe(true);
    expect(f.ajouter(voix('chuchotement'))).toBe(false);
    f.ajouter(voix('conservateur'));
    f.ajouter(voix('reveil'));
    expect(f.ajouter(voix('croupier'))).toBe(true);
    // la radio, la moins prioritaire, est tombée
    expect(f.retirer(radio)).toBe(false);
    expect(f.suivante(0).priorite).toBe('reveil');
    expect(f.suivante(1)).toBeNull();
    f.finir();
    expect(f.suivante(1).priorite).toBe('conservateur');
    expect(f.ajouter({ son: {}, priorite: 'inconnue' })).toBe(true);
  });

  it('range les voix de voix.json et suit le réglage « Voix »', () => {
    expect(prioriteDe({ declencheur: { type: 'oeuvre', cle: 'x' } })).toBe('reveil');
    expect(prioriteDe({ declencheur: { type: 'evenement', cle: 'final-1639' } })).toBe('evenement');
    expect(prioriteDe({ declencheur: { type: 'evenement', cle: 'relance' } })).toBe('conservateur');
    expect(prioriteDe({ declencheur: { type: 'radio' } })).toBe('radio');
    expect(prioriteDe({ declencheur: { type: 'endormie' } })).toBe('chuchotement');
    expect(prioriteDe({ declencheur: { type: 'croupier' } })).toBe('croupier');
    expect(prioriteDe(null)).toBe('conservateur');
    expect(voixPermise('radio', 'toutes')).toBe(true);
    expect(voixPermise('radio', 'essentielles')).toBe(false);
    expect(voixPermise('reveil', 'essentielles')).toBe(true);
    expect(voixPermise('reveil', 'aucune')).toBe(false);
  });

  it('le lecteur filtre selon le niveau, et les modules passent par la même file', async () => {
    const contexte = fauxContexte();
    let t = 0;
    const sousTitre = document.createElement('p');
    const s = creerSon({ contexte, manifeste: MANIFESTE, sousTitre, envoyer: envoyerFaux, horloge: () => t });
    expect(s.niveau('essentielles')).toBe('essentielles');
    expect(s.niveau('nimporte')).toBe('essentielles');
    expect(s.direCle('salle:sante')).toBe(false);
    const nul = s.direExterne('/croupier.mp3', { priorite: 'croupier' });
    await expect(nul).resolves.toBeNull();
    nul.pause();
    s.niveau('toutes');
    const croupier = s.direExterne({ url: '/croupier.mp3', texte: 'Faites vos jeux.' }, { priorite: 'croupier' });
    s.direCle('salle:sante');
    // la salle (conservateur) passe avant le croupier
    s.maj(null);
    expect(sousTitre.textContent).toBe('La salle de la santé.');
    t = 3;
    s.maj(null);
    expect(sousTitre.textContent).toBe('Faites vos jeux.');
    const lecture = await croupier;
    expect(lecture).toBeTruthy();
    // pause : la voix s'arrête et la file se libère
    croupier.pause();
    expect(s.parle).toBe(false);
    // une voix arrêtée tout de suite ne joue pas, et une voix en attente se retire de la file
    const premiere = s.direExterne('/b.mp3');
    const seconde = s.direExterne('/c.mp3');
    s.maj(null);
    premiere.pause();
    await expect(premiere).resolves.toBeNull();
    seconde.pause();
    await expect(seconde).resolves.toBeNull();
    expect(s.parle).toBe(false);
    expect(s.direExterne({})).toBeInstanceOf(Promise);
  });
});
