// Le jeu : assemble le moteur, le musée, la lampe, les contrôles et le réveil des œuvres.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { monterCartel, monterCompteur } from './cartel.js';
import { aVue, deplacer } from './collisions.js';
import {
  actionBouton,
  activerGyroscope,
  avancer,
  balancement,
  brancherClavier,
  brancherTactile,
  champDeVision,
  creerEtat,
  lireCamera,
  orienterCamera,
  REGARD_MANETTE,
  regarderManette,
} from './controles.js';
import { auPlusTard, brancherAssets, envoyerTextures, idsAvecObjet, lireManifeste, texturesDe } from './assets.js';
import { borneVisee, creerBorne } from './bornes.js';
import { creerCarteEdition } from './editions3d.js';
import { construireMusee, OEUVRES } from './hall.js';
import { agirBorne, attribuerPhares, brancherJetons, chargerMusee, fusionnerFiches, oeuvreDeAncre } from './liens.js';
import { creerLucioles3D } from './lucioles3d.js';
import { creerFinal, HEURE_FINALE, monterPanneauFinal } from './final.js';
import { chargerVisite, codeVisite, creerGuidage, entreeDeSalle, monterBandeau, parcoursDepuis } from './guidage.js';
import { creerReglages } from '../interface/reglages.js';
import { creerModules } from './modules.js';
import { chargerVoix, creerDeclencheurs, creerSon } from './son.js';
import { creerMoteur } from './moteur.js';
import { devant, pharesDu } from './plan.js';
import { chargeurDiffere, construireSalles, ouvertureApparente, zonesVisibles } from './salles3d.js';
import { creerReveil, emettreReveil, signalerReveil } from './reveil.js';
import { allumage, creerFaisceau, creerPoussiere, creerTorche } from './torche.js';

export const HAUTEUR_YEUX = 1.62;
// le carnet de visite du site (succès communs à la 3D et à la visite sans 3D)
const URL_SUCCES = '/succes.js';

// ce que propose la manette du téléphone selon la situation (mêmes ids de boutons que la manette v2)
export function contexteManette({ guidage, final, module = null, assis = false, actionsAssis = [], borne = null, invite = null }) {
  if (guidage?.ouverte) return { mode: 'question', titre: 'Le guide propose', actions: [{ id: 'a', libelle: 'Y aller', style: 'principal' }, { id: 'menu', libelle: 'Non merci' }] };
  if (final?.etape === 'plaque' || final?.etape === 'retour') return { mode: 'final', titre: '16:39', actions: [{ id: 'a', libelle: 'Continuer', style: 'principal' }] };
  // la manette d'un module (casino, banc, borne) passe avant celle du moteur
  if (module) return module;
  if (assis) return { mode: 'assis', titre: '', actions: [...actionsAssis.slice(0, 7), { id: 'menu', libelle: 'Se lever' }] };
  const cible = borne?.titre ?? invite?.libelle ?? null;
  if (cible) return { mode: 'libre', titre: String(cible).slice(0, 40), actions: [{ id: 'a', libelle: borne ? 'Ouvrir' : 'Y aller', style: 'principal' }] };
  return { mode: 'libre', titre: '', actions: [] };
}
export const RAYON = 0.32;
// fond et brouillard : --nuit-800 de la direction artistique
const NUIT = 0x0b0f18;

// la lampe est tenue dans la main droite, un peu sous le regard
const MAIN = new THREE.Vector3(0.16, -0.2, -0.05);
// si /api/musee ne répond pas : la salle de l'Espace et ses œuvres connues, pour rester jouable
const SALLES_REPLI = [{ id: 'espace', nom: 'Espace', ordre: 1 }];

export function lancerJeu({
  canvas,
  doc = globalThis.document,
  fenetre = globalThis.window,
  params = new URLSearchParams(fenetre.location?.search ?? ''),
  importerJetons = undefined,
  importerGuide = undefined,
  importerModule = (url) => import(/* @vite-ignore */ url),
  audio = null,
  importerSucces = () => import(/* @vite-ignore */ URL_SUCCES),
} = {}) {
  const moteur = creerMoteur({ canvas, params, fenetre });
  const { scene, camera } = moteur;
  const FOV_BASE = camera.fov;
  const { tactile } = moteur;
  const calme = Boolean(fenetre.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  scene.background = new THREE.Color(NUIT);
  scene.fog = new THREE.FogExp2(NUIT, 0.028);

  const torche = creerTorche();
  // images des œuvres : chargées hors de la boucle, envoyées au GPU une par image par la file
  const charger = moteur.renderer.initTexture ? chargeurDiffere(moteur.renderer, moteur.file) : null;
  const monde = construireMusee({ torche, doc, ...(charger ? { charger } : {}) });
  scene.add(monde.racine);
  const faisceau = creerFaisceau(torche);
  const poussiere = creerPoussiere(torche, { nombre: tactile ? 600 : 1400 });
  scene.add(faisceau, poussiere);

  const etat = creerEtat({ yaw: monde.depart.yaw });
  const pos = { x: monde.depart.x, z: monde.depart.z };
  // un regard imposé par le jeu (téléport, lien, guide, assise) passe tout de suite à la caméra : la souris
  // verrouillée relit la caméra à chaque image et l'écraserait sinon
  const imposerRegard = () => orienterCamera(camera, etat);
  camera.position.set(pos.x, HAUTEUR_YEUX, pos.z);
  orienterCamera(camera, etat);

  // ---- réveil des œuvres (celles des salles s'ajoutent à mesure qu'elles sont construites)
  const parId = new Map(monde.oeuvres.map((o) => [o.oeuvre.id, o.oeuvre]));
  let salles = null;
  let totalOeuvres = 40;
  // les succès du carnet de visite (/succes.js, commun au site) : absent, rien ne se passe
  const debloquer = (id) =>
    void Promise.resolve()
      .then(importerSucces)
      .then((m) => m?.succes?.debloquer?.(id))
      .catch(() => {});
  // les œuvres encore endormies à moins de 8 m : elles chuchotent (une fois par seconde, pas à chaque image)
  const endormiesProches = () => {
    const proches = [];
    for (const oe of [...monde.oeuvres, ...(salles?.oeuvres ?? [])]) {
      if (reveil.etat(oe.oeuvre.id).eveillee) continue;
      const distance = Math.hypot(oe.centre.x - pos.x, oe.centre.z - pos.z);
      if (distance <= 8) proches.push({ id: oe.oeuvre.id, centre: oe.centre, distance });
    }
    return proches;
  };
  let lucioles = null;
  let assets = null;
  // la borne visée (guide, machine, labo) : E ou clic pour l'ouvrir, bouton sur téléphone
  let visee = null;
  let invite = null;
  let derniereManette = null;
  let vues = new Set(['hall']);
  const boutonBorne = doc.querySelector('#borne');
  const ouvrirVisee = () => (visee ? agirBorne(visee, { fenetre, doc, importer: importerGuide }) : false);
  boutonBorne?.addEventListener('click', () => ouvrirVisee() || modules.interagir());
  const reveil = creerReveil({
    surReveil: (id) => {
      emettreReveil(doc, parId.get(id), reveil.trouvees);
      const oe = [...monde.oeuvres, ...(salles?.oeuvres ?? [])].find((o) => o.oeuvre.id === id);
      declencheurs?.reveil(id, oe?.centre ?? null, reveil.trouvees, totalOeuvres);
      // le carnet de visite : premier réveil, salle entière, tout le musée (un succès débloqué deux fois ne paie qu'une fois)
      debloquer('premier-reveil');
      const salle = salles?.plan.exposition.find((e) => e.oeuvres.some((o) => o.id === id));
      if (salle && salle.oeuvres.every((o) => reveil.etat(o.id).eveillee)) debloquer('salle-entiere');
      if (reveil.trouvees >= totalOeuvres) debloquer('tout-le-musee');
      void signalerReveil(id, fenetre.fetch?.bind(fenetre));
      if (tactile && fenetre.navigator?.userActivation?.hasBeenActive) fenetre.navigator.vibrate?.(60);
    },
  });
  const cartel = doc.querySelector('#cartel');
  if (cartel) monterCartel(cartel, { cible: doc });
  const nombre = doc.querySelector('#compteur-nombre');
  const libelle = doc.querySelector('#compteur');
  if (nombre && libelle) monterCompteur(nombre, libelle, monde.oeuvres.length, { cible: doc });
  // les jetons de la machine à souvenirs
  void brancherJetons(doc, importerJetons);
  // lien entrant /musee/#oeuvre-<id> : le visiteur arrive face à l'œuvre (hall, ou place prévue par le plan)
  const exposees = monde.oeuvres.map((o) => o.oeuvre);
  const allerA = (ancre) => {
    // /musee/#salle-<id> : à l'entrée de la salle, tourné vers son centre
    const salle = /^#salle-([a-z0-9-]{1,40})$/.exec(String(ancre ?? ''));
    if (salle) {
      const e = entreeDeSalle(salles?.plan.places.find((s) => s.id === salle[1]));
      if (!e) return false;
      Object.assign(pos, { x: e.x, z: e.z });
      Object.assign(etat, { yaw: e.yaw, pitch: -0.1, vx: 0, vz: 0 });
      imposerRegard();
      return true;
    }
    const places = salles ? salles.plan.exposition.flatMap((e) => e.oeuvres) : [];
    const o = oeuvreDeAncre(ancre, [...exposees, ...places]);
    if (!o) return false;
    const p = devant(o);
    Object.assign(pos, { x: p.x, z: p.z });
    Object.assign(etat, { yaw: p.yaw, pitch: p.pitch, vx: 0, vz: 0 });
    imposerRegard();
    return true;
  };
  allerA(fenetre.location?.hash);
  fenetre.addEventListener('hashchange', () => allerA(fenetre.location?.hash));
  // le final de 16 h 39 : les vingt lucioles retrouvées (ou ?final=1), tout le musée s'allume
  const final = creerFinal({ element: monterPanneauFinal(doc), torche, calme, doc });
  doc.addEventListener('luciole-trouvee', (e) => {
    debloquer('premiere-luciole');
    if (e.detail?.trouvees >= e.detail?.total) final.lancer();
  });
  doc.addEventListener('final-1639', () => debloquer('vingt-nuits'));
  // le guide (outil MCP, par la manette) et les visites composées proposent ; le visiteur accepte ou refuse
  const ficheParId = new Map();
  const guidage = creerGuidage({
    element: monterBandeau(doc, tactile),
    aller: (id) => {
      modules.assise.rendre();
      return allerA(`#oeuvre-${id}`);
    },
    titreDe: (id) => ficheParId.get(id)?.titre ?? exposees.find((o) => o.id === id)?.titre ?? null,
    // une étape de salle : à l'entrée, tourné vers son centre
    allerSalle: (id) => {
      modules.assise.rendre();
      const p = entreeDeSalle(salles?.plan.places.find((s) => s.id === id));
      if (!p) return false;
      Object.assign(pos, { x: p.x, z: p.z });
      Object.assign(etat, { yaw: p.yaw, pitch: 0, vx: 0, vz: 0 });
      imposerRegard();
      return true;
    },
    nomSalle: (id) => salles?.plan.places.find((s) => s.id === id)?.nom ?? id,
  });
  // le musée complet : fiches à jour, salles depuis salles.json, construites par la file (les plus proches d'abord)
  // envoi d'une texture au GPU par la file (au plus un envoi lourd par image)
  if (moteur.renderer.initTexture) monde.kit.envoyer = (tex) => void moteur.file.ajouter('texture', () => moteur.renderer.initTexture(tex));
  // le manifeste de l'atelier (sur ordinateur) est lu en même temps : une œuvre qui a un objet en volume va sur un socle
  const avecAssets = !tactile && params.get('assets') !== '0' && Boolean(moteur.renderer.initTexture);
  const manifeste = avecAssets ? lireManifeste(params.get('manifeste') || undefined, fenetre.fetch?.bind(fenetre)) : Promise.resolve(null);
  const fiches = Promise.all([chargerMusee(fenetre.fetch?.bind(fenetre)), auPlusTard(manifeste, 2000)]).then(([m, mf]) => {
    // les œuvres du hall suivent les phares des données (mêmes places, id à jour après la bascule)
    if (m.oeuvres.length) attribuerPhares(exposees, pharesDu(m.oeuvres));
    const n = fusionnerFiches(exposees, m.oeuvres);
    for (const f of m.oeuvres) ficheParId.set(f.id, f);
    salles = construireSalles({
      salles: m.salles.length ? m.salles : SALLES_REPLI,
      fiches: m.oeuvres.length ? m.oeuvres : OEUVRES,
      kit: monde.kit,
      hall: monde.racine,
      boites: monde.boites,
      murs: monde.murs,
      editions: () => m.editions,
      objets: idsAvecObjet(mf),
      fabriques: {
        borne: (b) => creerBorne(b, torche, { doc }),
        carte: (e) => creerCarteEdition(e, torche, { doc }),
      },
    });
    // les 20 lucioles, une par édition (un seul appel de dessin)
    lucioles = creerLucioles3D(salles.plan.lucioles, torche, { doc });
    scene.add(lucioles.objet);
    for (const z of salles.zones.values()) {
      if (z.id === 'hall') continue;
      scene.add(z.groupe);
      const d = Math.hypot(z.rect.x0 / 2 + z.rect.x1 / 2 - pos.x, z.rect.z0 / 2 + z.rect.z1 / 2 - pos.z);
      void moteur.file.ajouter('structure', () => salles.construire(z), { prio: d });
    }
    const total = monde.oeuvres.length + salles.plan.exposition.reduce((s, e) => s + e.oeuvres.length, 0);
    totalOeuvres = total;
    if (libelle) libelle.textContent = `/ ${total} souvenirs réveillés`;
    allerA(fenetre.location?.hash);
    // /musee/?visite=CODE : la visite composée commence par sa première étape (proposée, pas imposée)
    const code = codeVisite(params);
    if (code) void chargerVisite(code, fenetre.fetch?.bind(fenetre)).then((v) => v && guidage.demarrerVisite(v));
    // /musee/?parcours=<id> : une visite thématique du musée, la phrase du gardien avant chaque œuvre
    else if (params.get('parcours')) {
      const parcours = parcoursDepuis(m.visites, params.get('parcours'));
      if (parcours) guidage.demarrerVisite(parcours);
    }
    return n;
  });

  // ---- réglages communs (sensibilités, inversion, voix, volume, vue), tenus par l'interface (nl-reglages)
  const reglages = creerReglages({ stockage: fenetre.localStorage, fenetre });

  // ---- modules (jeu.brancher) : un calque DOM pour leur interface ; le ciel et la baie du monde montent dès le hall
  const calqueModules = doc.createElement('div');
  calqueModules.className = 'calque-modules';
  doc.body?.append(calqueModules);
  const erreursModules = [];
  const modules = creerModules({
    scene,
    camera,
    renderer: moteur.renderer,
    torche,
    doc,
    fenetre,
    calme,
    ui: calqueModules,
    pos,
    etat,
    plan: () => salles?.plan ?? null,
    zones: () => salles?.zones ?? null,
    boites: monde.boites,
    manifeste,
    signalerMouvement: () => moteur.signalerMouvement?.(),
    orienter: imposerRegard,
    envoyer: monde.kit.envoyer ?? null,
    compiler: (o) => moteur.garde.compiler(o),
    // le ciel d'un module : textures envoyées une par image, programmes compilés hors rendu, puis ajouté
    ajouterCiel: (o) => {
      if (!moteur.renderer.initTexture) return scene.add(o);
      return envoyerTextures(moteur, texturesDe(o))
        .then(() => moteur.garde.compiler(o))
        .catch(() => {})
        .then(() => scene.add(o));
    },
    oeuvres: () => [...monde.oeuvres, ...(salles?.oeuvres ?? [])],
    reveiller: (id) => reveil.maj(id, 1, 1),
    reglages,
    dire: (arg, options) => son?.direExterne(arg, options) ?? null,
    aller: (p) => {
      modules.assise.rendre();
      teleporter(p.x, p.z, Number.isFinite(p.yaw) ? p.yaw : etat.yaw, 0);
      moteur.signalerMouvement?.();
      return true;
    },
    planActuel: () => salles?.plan ?? null,
    reveil: {
      etat: (id) => reveil.etat(id),
      get trouvees() {
        return reveil.trouvees;
      },
      restaurer: (ids) => reveil.restaurer(ids),
    },
    surErreur: (nom, e) => erreursModules.push({ nom, message: String(e?.message ?? e) }),
  });
  if (params.get('modules') !== '0') {
    modules.brancher({ nom: 'monde', zones: ['hall', 'galerie', 'baie'], charger: () => importerModule('/musee/monde/monde.js') });
    // la salle de jeu se prépare dès qu'on voit la salle de la machine qui y mène : elle est prête à l'entrée
    modules.brancher({ nom: 'casino', zones: ['casino', 'machine'], charger: () => importerModule('/musee/casino/casino.js') });
    // l'interface du jeu (bouton manette, réglages, plan) : montée dès la première image
    modules.brancher({ nom: 'interface', charger: () => importerModule('/musee/interface/interface.js') });
    // le musée partagé (?multi=1, ou ?multi=12 pour 11 visiteurs simulés) : monté dès que le musée est jouable
    if (params.get('multi')) modules.brancher({ nom: 'multi', charger: () => importerModule('/musee/multi/module.js') });
  }
  // Entrée : oui au guide ; Échap : non au guide, ou l'on se relève
  fenetre.addEventListener('keydown', (e) => {
    if (e.code === 'Enter') guidage.accepter() || final.suivant();
    // Échap qui a servi (guide refusé, visiteur relevé) n'ouvre pas les réglages de l'interface
    else if (e.code === 'Escape' && (guidage.refuser() || modules.assise.rendre())) e.preventDefault?.();
  });

  // ---- le son : rien avant le choix « Entrer avec le son » ; le bouton reste visible pour couper ou activer
  const boutonSon = doc.querySelector('#son');
  const sousTitre = doc.querySelector('#sous-titre');
  let son = null;
  let declencheurs = null;
  let zoneSon = null;
  const majBoutonSon = () => {
    if (!boutonSon) return;
    const actif = Boolean(son && !son.coupe);
    boutonSon.textContent = actif ? 'Couper le son' : 'Activer le son';
    boutonSon.setAttribute('aria-pressed', String(actif));
  };
  const demarrerSon = (contexte) =>
    chargerVoix(fenetre.fetch?.bind(fenetre)).then((mf) => {
      if (!mf || son) return;
      son = creerSon({ contexte, manifeste: mf, sousTitre, envoyer: fenetre.fetch?.bind(fenetre) });
      // un contexte encore suspendu (le navigateur n'a pas compté le clic) repart au premier geste
      const reprendre = () => void contexte.resume?.()?.catch?.(() => {});
      for (const type of ['pointerdown', 'keydown']) fenetre.addEventListener(type, reprendre, { once: true });
      declencheurs = creerDeclencheurs(son);
      son.volume(reglages.valeurs.volume);
      son.niveau(reglages.valeurs.voix);
      son.direCle('evenement:entree-avec-son');
      majBoutonSon();
    });
  const basculerSon = () => {
    if (son) son.basculer();
    else {
      // activer après une entrée sans le son : ce clic est le geste qui autorise l'audio
      const Contexte = fenetre.AudioContext ?? fenetre.webkitAudioContext;
      if (Contexte) void demarrerSon(new Contexte());
    }
    modules.sons.couper(son ? son.coupe : false);
    majBoutonSon();
  };
  modules.sons.couper(!audio);
  if (audio) void demarrerSon(audio);
  boutonSon?.addEventListener('click', basculerSon);
  majBoutonSon();
  doc.addEventListener('luciole-trouvee', () => declencheurs?.luciole());
  const basculerLampe = () => {
    const allumee = torche.basculer();
    declencheurs?.lampe(allumee);
    return allumee;
  };
  doc.addEventListener('final-1639', () => declencheurs?.final());

  // ---- contrôles
  const action = (a) => {
    if (a === 'lampe') basculerLampe();
    else if (a === 'interagir') guidage.accepter() || final.suivant() || ouvrirVisee() || modules.interagir();
  };
  brancherClavier(etat, fenetre, { surAction: action });
  let souris = null;
  if (!tactile) {
    souris = new PointerLockControls(camera, canvas);
    souris.pointerSpeed = 0.8 * reglages.valeurs['regard.souris'];
    // le verrou a pu être demandé au clic « Entrer », avant la création des contrôles
    if (doc.pointerLockElement === canvas) souris.isLocked = true;
    canvas.addEventListener('click', () => {
      if (!souris.isLocked) void souris.lock();
    });
    const aide = doc.querySelector('#aide');
    // PointerLockControls émet lock et unlock avant de changer isLocked : on suit l'événement, pas l'état
    souris.addEventListener('lock', () => aide?.classList.remove('visible'));
    souris.addEventListener('unlock', () => aide?.classList.add('visible'));
    aide?.classList.toggle('visible', !souris.isLocked);
  } else {
    const joy = doc.querySelector('#joystick');
    const bouton = joy?.querySelector('span');
    brancherTactile(etat, canvas, {
      sensibilite: () => 0.0045 * reglages.valeurs['regard.tactile'],
      inverser: () => reglages.valeurs['regard.inverser'],
      largeur: () => fenetre.innerWidth,
      surJoystick: (o, p) => {
        if (!joy) return;
        joy.classList.toggle('actif', Boolean(o));
        if (!o) return;
        joy.style.transform = `translate(${o.x - 60}px, ${o.y - 60}px)`;
        const dx = Math.max(-44, Math.min(44, p.x - o.x));
        const dy = Math.max(-44, Math.min(44, p.y - o.y));
        bouton.style.transform = `translate(${dx}px, ${dy}px)`;
      },
    });
    // bouton « Courir » : tenu, il fait courir (en plus du joystick poussé au bord)
    const courir = doc.querySelector('#courir');
    if (courir) {
      courir.hidden = false;
      const tenir = (v) => (e) => {
        etat.courirTactile = v;
        courir.setAttribute('aria-pressed', String(v));
        e.preventDefault?.();
      };
      courir.addEventListener('pointerdown', tenir(true));
      for (const fin of ['pointerup', 'pointercancel', 'pointerleave']) courir.addEventListener(fin, tenir(false));
    }
    const gyro = doc.querySelector('#gyro');
    if (gyro && fenetre.DeviceOrientationEvent) {
      gyro.hidden = false;
      // une vraie bascule : un second clic détache l'écoute au lieu d'en ajouter une
      let detacher = null;
      gyro.addEventListener('click', async () => {
        if (detacher) {
          detacher();
          detacher = null;
        } else {
          const r = await activerGyroscope(etat, fenetre);
          detacher = typeof r === 'function' ? r : null;
        }
        gyro.setAttribute('aria-pressed', String(Boolean(detacher)));
      });
    }
  }
  // téléphone-manette (v2) : stick gauche = marche, stick droit = regard, boutons (lampe, A, courir, signes, son, menu)
  const stick = { x: 0, y: 0 };
  const stickLisse = { x: 0, y: 0 };
  // les réglages du regard : sensibilité de la manette (et du curseur du téléphone), inversion, souris ; volume du son
  const reglesManette = (v) => ({ ...REGARD_MANETTE, lacet: REGARD_MANETTE.lacet * v['regard.manette'], tangage: REGARD_MANETTE.tangage * v['regard.manette'] * (v['regard.inverser'] ? -1 : 1) });
  let reglesRegard = reglesManette(reglages.valeurs);
  reglages.surChangement((v) => {
    reglesRegard = reglesManette(v);
    if (souris) souris.pointerSpeed = 0.8 * v['regard.souris'];
    son?.volume?.(v.volume);
    son?.niveau?.(v.voix);
  });
  const agirManette = (a, appui) => {
    if (a === 'courir') etat.courirTactile = Boolean(appui);
    if (!appui) return;
    // assis : les boutons vont d'abord au module (machine à sous, table…), « menu » relève toujours
    if (modules.assise.assis && a !== 'menu' && modules.assise.action(a === 'interagir' ? 'a' : a)) return;
    if (a === 'lampe') basculerLampe();
    else if (a === 'interagir') guidage.accepter() || final.suivant() || ouvrirVisee() || modules.interagir();
    else if (a === 'son') basculerSon();
    // menu : non au guide, ou l'on se relève, ou l'on revient au hall
    else if (a === 'menu' && !guidage.refuser() && !modules.assise.rendre()) teleporter(monde.depart.x, monde.depart.z, monde.depart.yaw);
    else if (a?.startsWith('signe-')) modules.signe(Number(a.slice(6)));
  };
  fenetre.addEventListener('manette', (e) => {
    const d = e.detail;
    if (d.type === 'inclinaison') Object.assign(stick, { x: d.x, y: d.y });
    else if (d.type === 'joystick') etat.joystick = { x: d.x, y: d.y };
    // un bouton de la manette d'un module lui revient (appui et relâché) ; sinon, le jeu
    else if (d.type === 'bouton' && !modules.actionManette(d.id, d.appui)) agirManette(actionBouton(d.id) ?? (modules.assise.assis ? d.id : null), d.appui);
    else if (d.type === 'aller') guidage.proposer(d.oeuvre);
    else if (d.type === 'sensibilite' && Number.isFinite(d.sens)) reglages.definir('regard.manette', d.sens);
  });

  // ---- boucle
  const regard = new THREE.Vector3();
  const main = new THREE.Vector3();
  const avantLocal = new THREE.Vector3(0, 0, -1);
  const voile = doc.querySelector('#voile');
  let images = 0;
  let pret = false;
  let tAllume = null;
  torche.facteur = 0;
  let seconde = -1;
  let zoneCourante = 'hall';
  const dernierePose = { yaw: NaN, pitch: NaN };
  const cadre = new THREE.Frustum();
  const vueProj = new THREE.Matrix4();
  const voit = (b) => cadre.intersectsBox(b);
  const distanceA = (b) => b.distanceToPoint(camera.position);
  moteur.demarrer((dt, t) => {
    if (tAllume !== null) torche.facteur = allumage(t - tAllume, calme);
    if (Math.floor(t) !== seconde) {
      // l'horloge du hall donne l'heure du visiteur
      seconde = Math.floor(t);
      // une seconde de plus pour le son : relance, radio, et les œuvres endormies proches qui chuchotent
      if (declencheurs) declencheurs.attendre(1, endormiesProches());
      const d = new Date();
      if (final.actif) monde.horloge?.maj(HEURE_FINALE.h, HEURE_FINALE.m);
      else monde.horloge?.maj(d.getHours(), d.getMinutes());
    }
    if (souris?.isLocked) lireCamera(camera, etat);
    if (regarderManette(etat, stick, stickLisse, dt, reglesRegard)) moteur.signalerMouvement?.();
    // assis (banc, machine, borne d'un module) : la caméra est posée, on ne marche pas
    const { dx, dz } = modules.assise.assis ? { dx: 0, dz: 0 } : avancer(etat, dt);
    // champ de vision un peu plus large à la course (sauf mouvement réduit)
    const fov = champDeVision(FOV_BASE, etat, calme);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    deplacer(pos, dx, dz, RAYON, monde.boites);
    declencheurs?.marcher(Math.hypot(dx, dz), Math.hypot(etat.vx, etat.vz) > 3.9, dt);
    // rendu à la demande : on signale tout ce qui bouge à l'écran (déplacement, regard, allumage de la lampe)
    if (dx || dz || etat.yaw !== dernierePose.yaw || etat.pitch !== dernierePose.pitch || torche.facteur < 1) {
      moteur.signalerMouvement?.();
      dernierePose.yaw = etat.yaw;
      dernierePose.pitch = etat.pitch;
    }
    camera.position.set(pos.x, modules.assise.hauteur ?? HAUTEUR_YEUX + (calme ? 0 : balancement(etat)), pos.z);
    orienterCamera(camera, etat);
    camera.updateMatrixWorld();
    camera.getWorldDirection(regard);
    main.copy(MAIN).applyMatrix4(camera.matrixWorld);
    torche.suivre(main, regard, dt, calme ? 0 : undefined);
    torche.uniforms.uTemps.value = t;
    // l'oreille suit la caméra ; la file des voix avance (une à la fois, avec son sous-titre)
    son?.maj(camera);
    faisceau.position.copy(main);
    faisceau.quaternion.setFromUnitVectors(avantLocal, torche.dir);
    poussiere.visible = !moteur.palierActif('sansPoussiere');
    poussiere.material.uniforms.uCentre.value.copy(camera.position);
    if (salles) {
      // portails : la zone où l'on est, et celles qu'on voit par une porte ; le reste n'est pas dessiné
      zoneCourante = salles.zoneDe(pos.x, pos.z) ?? zoneCourante;
      if (declencheurs && zoneCourante !== zoneSon) {
        zoneSon = zoneCourante;
        declencheurs.zone(zoneCourante);
      }
      vueProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      cadre.setFromProjectionMatrix(vueProj);
      const vis = zonesVisibles(salles.zones, zoneCourante, voit, distanceA, undefined, (b) => ouvertureApparente(b, camera.position));
      vues = vis;
      for (const z of salles.zones.values()) {
        z.groupe.visible = vis.has(z.id);
        // une salle vue pour la première fois : ses assets cuits arrivent (s'il y en a)
        if (assets && vis.has(z.id)) void assets.approcher(z);
      }
    }
    for (const liste of [monde.oeuvres, salles?.oeuvres ?? []]) {
      for (const oe of liste) {
        if (!oe.groupe.parent?.visible && liste !== monde.oeuvres) continue;
        if (!parId.has(oe.oeuvre.id)) parId.set(oe.oeuvre.id, oe.oeuvre);
        const e = torche.eclairage(oe.centre, oe.rayon);
        const vu = e > 0 && aVue(main, oe.centre, monde.murs);
        const r = reveil.maj(oe.oeuvre.id, vu ? e : 0, dt);
        // un réveil ou un endormissement en cours se joue à pleine cadence
        if ((r.eveil > 0 && r.eveil < 1) || (r.progres > 0 && !r.eveillee)) moteur.signalerMouvement?.();
        // au final, toutes les œuvres s'allument avec le musée
        oe.maj(final.actif ? { ...r, eveil: Math.max(r.eveil, final.niveau) } : r, dt, calme ? 0 : t);
      }
    }
    lucioles?.maj(dt, t);
    if (final.maj(dt)) moteur.signalerMouvement?.();
    // les modules (ciel et baie, salle de jeu…) : montés quand leur zone est vue, dès le chargement (derrière le
    // rideau, leur montage ne se voit pas)
    modules.maj(dt, vues);
    // borne visée, sinon l'invite d'un module à portée : l'aide « E : … » (ou le bouton sur téléphone)
    const b = salles ? borneVisee(salles.bornes, camera.position, regard) : null;
    const inv = b ? null : modules.invite();
    if (b !== visee || inv !== invite) {
      visee = b;
      invite = inv;
      if (boutonBorne) {
        boutonBorne.hidden = !b && !inv;
        boutonBorne.textContent = b ? `${tactile ? 'Ouvrir' : 'E'} : ${b.titre}` : inv ? `${tactile ? '' : 'E : '}${inv.libelle ?? 'interagir'}` : '';
      }
    }
    // la manette du téléphone suit le contexte (question du guide, final, assis, invite à portée, marche)
    const cleManette = `${guidage.ouverte}|${final.etape}|${modules.versionManette}|${modules.assise.assis}|${modules.assise.actions.map((a) => a.id).join(',')}|${visee?.titre ?? ''}|${invite?.libelle ?? ''}`;
    if (cleManette !== derniereManette) {
      derniereManette = cleManette;
      doc.dispatchEvent(new CustomEvent('manette-contexte', { detail: contexteManette({ guidage, final, module: modules.manetteModule, assis: modules.assise.assis, actionsAssis: modules.assise.actions, borne: visee, invite }) }));
    }
    images++;
    if (!pret && images > 3 && !moteur.garde.occupe() && moteur.file.longueur === 0) {
      pret = true;
      tAllume = t + 0.4;
      moteur.pret();
      voile?.classList.add('leve');
      if (params.get('final') === '1') final.lancer();
      // les assets de l'atelier (salles cuites, œuvres en volume), une fois le musée jouable ; pas sur téléphone
      if (avecAssets) {
        manifeste
          .then((mf) => (mf ? brancherAssets({ moteur, torche, monde, salles: () => salles, manifeste: mf }) : null))
          .then((a) => {
            assets = a;
          })
          .catch(() => {});
      }
    }
  });
  // pour la mise au point et les captures : placer le visiteur
  const teleporter = (x, z, yaw = etat.yaw, pitch = 0) => {
    Object.assign(pos, { x, z });
    Object.assign(etat, { yaw, pitch, vx: 0, vz: 0 });
    imposerRegard();
  };
  return {
    moteur,
    monde,
    etat,
    torche,
    reveil,
    teleporter,
    allerA,
    fiches,
    get salles() {
      return salles;
    },
    get assets() {
      return assets;
    },
    // l'API des modules : jeu.brancher(module) ou jeu.brancher({ nom, zones, charger })
    brancher: (m) => modules.brancher(m),
    modules,
    guidage,
    final,
    reglages,
    erreursModules,
  };
}
