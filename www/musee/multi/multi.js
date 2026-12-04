// Le musée partagé : les autres visiteurs, leurs lampes, leurs signes et le réveil commun.
// Branché par le moteur (www/musee/moteur/jeu.js) avec ?multi=1 ; ?multi=12 simule 11 visiteurs
// sans réseau, pour mesurer la fluidité. Seul, ou si le serveur ne répond pas, rien ne change.
import { HAUTEUR_LAMPE, aEnvoyer, direction, oeuvreVisee, pointAuBord, reserveTorches, torchesProchesDans } from './calcul.js';
import { monterCalque } from './calque.js';
import { creerEtincelles } from './etincelles.js';
import { creerTampon } from './lissage.js';
import { EMOTES, lirePosition } from './protocole.js';
import { creerRepere, pointVise } from './repere.js';
import { ouvrirReseau } from './reseau.js';
import { MAX_AUTRES, creerSilhouettes } from './silhouettes.js';
import { creerVeilleurs, foyerDuVeilleur, piecesDuVeilleur } from './veilleur.js';

const VISEE_MS = 200;
const DUREE_SIGNE = 2500;
export const ARRIERE_PLAN_MS = 60_000;
const DUREE_SUIVRE = 10000; // « Suis-moi » reste affiché le temps de se retrouver
const PORTEE_REPERES = 30; // au-delà, pas de repère au bord de l'écran

const couleurCss = (doc, nom, defaut) => {
  const v = doc.defaultView?.getComputedStyle?.(doc.documentElement).getPropertyValue(nom).trim();
  return v || defaut;
};

// Le nom d'une luciole s'estompe avec la distance : net jusqu'à 4 m, effacé à 16 m.
export const netteteNom = (distance, pres = 4, loin = 16) => Math.max(0, Math.min(1, (loin - distance) / (loin - pres)));

// Qui fait un signe s'illumine : 2,2 fois plus brillant, puis retour en 1 s.
export const eclatSigne = (signe, t) => (signe ? 1 + 1.2 * Math.max(0, 1 - (t - signe.depuis) / 1000) : 1);

// Visiteurs simulés pour ?multi=N : ils marchent en rond autour du départ, lampe allumée, et chacun fait son
// signe 2,5 s toutes les 9 s, en décalé (on voit ainsi les gestes des Veilleurs sans être plusieurs).
export const CYCLE_SIGNE_SIMULE = 9;
export const DUREE_SIGNE_SIMULE = 2.5;
const CENTRE_SIMULATION = { x: 0, z: 2 };
const NOMS_SIMULES = Array.from({ length: 12 }, (_, k) => `Simulée ${k + 2}`);
/** Écrit n visiteurs simulés dans vues (réutilisées), rend leur nombre. */
export function simulerDans(vues, n, t, centre = CENTRE_SIMULATION) {
  const m = Math.min(n, vues.length);
  for (let k = 0; k < m; k++) {
    const a = t * 0.25 + (k * 2 * Math.PI) / n;
    const r = 3 + (k % 3);
    const vue = vues[k];
    vue.i = k + 2;
    vue.nom = NOMS_SIMULES[k];
    vue.signe = (t + k * 0.83) % CYCLE_SIGNE_SIMULE < DUREE_SIGNE_SIMULE ? EMOTES[k % EMOTES.length] : null;
    vue.eclat = 1;
    const v = vue.v;
    v[0] = centre.x + Math.cos(a) * r;
    v[1] = 1.62;
    v[2] = centre.z + Math.sin(a) * r;
    v[3] = -a;
    v[4] = -0.1;
    v[5] = 1;
  }
  return m;
}
export function simulerAutres(n, t, centre = CENTRE_SIMULATION) {
  const vues = Array.from({ length: n }, () => ({ v: new Array(6) }));
  simulerDans(vues, n, t, centre);
  return vues.map(({ i, nom, v }) => ({ i, nom, v }));
}

export function brancherMulti(
  jeu,
  {
    reseau = ouvrirReseau,
    horloge = () => globalThis.performance.now(),
    ajouterJeton = ajouterJetonCaisse,
    debloquerSucces = debloquerSuccesCarnet,
    minuterie = globalThis.setTimeout?.bind(globalThis),
    annuler = globalThis.clearTimeout?.bind(globalThis),
  } = {},
) {
  const { THREE, scene, camera, doc = globalThis.document, fenetre = globalThis.window, etat, torche, oeuvres = [], reveil, surImage, torchesAutres, tactile = false, calme = false, veilleur, eclairer } = jeu;
  // ?multi=12 : 11 visiteurs simulés, sans réseau
  const demandes = Number(new URLSearchParams(fenetre?.location?.search ?? '').get('multi')) || 1;
  const simulation = Math.min(demandes, 12) - 1;
  const lien = doc.createElement('link');
  lien.rel = 'stylesheet';
  lien.href = '/musee/multi/multi.css';
  doc.head?.append(lien);

  // les œuvres : un tableau, ou une fonction qui rend la liste vivante (salles chargées au fil de la visite)
  const listeOeuvres = typeof oeuvres === 'function' ? () => oeuvres() ?? [] : () => oeuvres;
  const titreDe = (id) => listeOeuvres().find((o) => o.oeuvre.id === id)?.oeuvre.titre;
  const autres = new Map(); // i → { nom, tampon, signe: { e, jusqua } }
  const moi = { i: 0, nom: '', n: 1, hz: tactile ? 5 : 10, envoi: -Infinity, precedent: null, vise: null, visee: -Infinity, communs: new Set() };
  const teintes = {
    luciole: new THREE.Color(couleurCss(doc, '--luciole', '#d3f06a')).getHex(),
    lampe: new THREE.Color(couleurCss(doc, '--lampe', '#ffd49a')).getHex(),
  };
  // les silhouettes de luciole d'abord ; le Veilleur de l'atelier les remplace dès que son modèle est chargé
  let avatars = creerSilhouettes(THREE, teintes);
  scene.add(avatars.groupe);
  let arrete = false;
  if (typeof veilleur === 'function') {
    Promise.resolve()
      .then(veilleur)
      .then((modele) => {
        const pieces = modele && !arrete ? piecesDuVeilleur(THREE, modele) : [];
        if (!pieces.length) return;
        const veilleurs = creerVeilleurs(THREE, pieces, { ...teintes, eclairer, foyer: foyerDuVeilleur(THREE, modele) });
        avatars.liberer();
        avatars = veilleurs;
        scene.add(avatars.groupe);
      })
      .catch(() => null); // pas de modèle : les silhouettes restent
  }
  // « Regarde ici » : l'anneau se pose là où vise la lampe de celui qui fait le signe
  const repere = creerRepere(THREE, { couleur: new THREE.Color(couleurCss(doc, '--luciole', '#d3f06a')).getHex(), calme });
  scene.add(repere.objet);
  // « Bravo ! » et réveil commun : une gerbe d'étincelles
  const etincelles = creerEtincelles(THREE, { couleur: new THREE.Color(couleurCss(doc, '--luciole', '#d3f06a')).getHex(), calme });
  scene.add(etincelles.objet);
  const gerbeSur = (oeuvre) => {
    const centre = listeOeuvres().find((o) => o.oeuvre.id === oeuvre)?.centre;
    if (centre) etincelles.eclater({ x: centre.x, y: centre.y + 0.6, z: centre.z }, horloge() / 1000);
  };
  const rayon = new THREE.Raycaster();
  const montrerRegard = (v, t) => {
    const d = direction(v[3], v[4]);
    const origine = new THREE.Vector3(v[0], v[1] + HAUTEUR_LAMPE, v[2]);
    const cibles = scene.children.filter((o) => o !== avatars.groupe && o !== repere.objet);
    repere.montrer(pointVise(THREE, rayon, origine, new THREE.Vector3(d.x, d.y, d.z), cibles), t);
  };
  const faireSigne = (e) => {
    if (!liaison?.envoyer({ t: 'e', e }) || e !== 'regarde') return;
    montrerRegard([camera.position.x, camera.position.y, camera.position.z, etat?.yaw ?? 0, etat?.pitch ?? 0], horloge());
  };
  const calque = monterCalque(doc, { fenetre, surEmote: faireSigne });

  const nomDe = (i) => (i === moi.i ? moi.nom : (autres.get(i)?.nom ?? 'une luciole'));
  const ajouter = (i, nom, v, t) => {
    const a = autres.get(i) ?? { nom, tampon: creerTampon(), signe: null };
    a.nom = nom ?? a.nom;
    if (v) a.tampon.ajouter(t, v);
    autres.set(i, a);
  };

  function reveilCommun(m) {
    const avec = m.i.filter((i) => i !== moi.i).map(nomDe);
    const titre = titreDe(m.o);
    if (!titre) return;
    gerbeSur(m.o);
    if (!m.i.includes(moi.i)) {
      calque.annoncer(`${m.i.map(nomDe).join(' et ')} ont réveillé « ${titre} » ensemble.`);
      return;
    }
    reveil?.maj(m.o, 1, 1);
    const nouveau = !moi.communs.has(m.o);
    moi.communs.add(m.o);
    if (nouveau) {
      void ajouterJeton(1);
      void debloquerSucces(SUCCES_COMMUN);
    }
    calque.annoncer(`Réveil commun avec ${avec.join(' et ')} : « ${titre} »${nouveau ? ' · +1 jeton' : ''}`);
    doc.dispatchEvent(new CustomEvent('reveil-commun', { detail: { id: m.o, avec }, bubbles: true }));
  }

  function surMessage(m) {
    const t = horloge();
    if (m.t === 'bienvenue') {
      Object.assign(moi, { i: m.i, nom: m.nom, hz: Math.min(m.hz ?? 10, moi.hz), precedent: null, vise: null });
      autres.clear();
      for (const a of m.autres ?? []) ajouter(a.i, a.nom, a.v ? lirePosition(a.v) : null, t);
    } else if (m.t === 'arrive') {
      ajouter(m.i, m.nom, null, t);
      calque.dire(`${m.nom} entre dans le musée.`);
    } else if (m.t === 'part') {
      const nom = autres.get(m.i)?.nom;
      autres.delete(m.i);
      if (nom) calque.dire(`${nom} quitte le musée.`);
    }
    else if (m.t === 'n') {
      moi.n = m.n;
      calque.presence(m.n, moi.nom);
    } else if (m.t === 'p') {
      const v = lirePosition(m.v);
      if (v) ajouter(m.i, undefined, v, t);
    } else if (m.t === 'e' && autres.has(m.i)) {
      const a = autres.get(m.i);
      a.signe = { e: m.e, depuis: t, jusqua: t + (m.e === 'suivre' ? DUREE_SUIVRE : DUREE_SIGNE) };
      const v = a.tampon.dernier;
      if (m.e === 'regarde' && v) montrerRegard(v, t);
      if (m.e === 'bravo' && v) etincelles.eclater({ x: v[0], y: v[1] + 0.3, z: v[2] }, t / 1000);
    }
    else if (m.t === 'hz') moi.hz = Math.min(m.hz, moi.hz);
    else if (m.t === 'commun' && Array.isArray(m.i)) reveilCommun(m);
  }

  const liaison = simulation
    ? null
    : reseau({
        surMessage,
        surEtat: (e) => {
          if (e !== 'ferme') return;
          autres.clear();
          moi.n = 1;
          calque.presence(1, moi.nom);
        },
      });
  if (simulation) calque.presence(simulation + 1, 'la luciole qui mesure');

  // ---- à chaque image, sans rien allouer : tout ce qui sert est préparé ici une fois
  const ecran = new THREE.Vector3();
  const vues = Array.from({ length: MAX_AUTRES }, () => ({
    i: 0,
    nom: '',
    v: new Array(6).fill(0),
    signe: null,
    eclat: 1,
    ecran: { x: 0, y: 0, visible: false, nettete: 1, bord: null },
    bordCalcule: { x: 0, y: 0, angle: 0 },
  }));
  const torches = reserveTorches();
  const torchesVue = [];
  let nVues = 0;
  let tImage = 0;
  const remplir = (a, i) => {
    if (nVues >= vues.length) return;
    const vue = vues[nVues];
    if (!a.tampon.echantillon(tImage, vue.v)) return;
    vue.i = i;
    vue.nom = a.nom;
    vue.signe = a.signe && a.signe.jusqua > tImage ? a.signe.e : null;
    vue.eclat = eclatSigne(a.signe, tImage);
    nVues += 1;
  };
  function image() {
    const t = horloge();
    tImage = t;
    nVues = 0;
    if (simulation) nVues = simulerDans(vues, simulation, t / 1000);
    else autres.forEach(remplir);
    avatars.maj(vues, nVues, t);
    // vrai s'il y a quelque chose à animer : le moteur, qui rend à la demande, redessine alors l'image
    let anime = nVues > 0;
    if (repere.maj(t, camera)) anime = true;
    if (etincelles.maj(t / 1000)) anime = true;
    const largeur = fenetre?.innerWidth ?? 0;
    const hauteur = fenetre?.innerHeight ?? 0;
    for (let k = 0; k < nVues; k++) {
      const a = vues[k];
      ecran.set(a.v[0], a.v[1] + 0.35, a.v[2]);
      const distance = ecran.distanceTo(camera.position);
      const nettete = netteteNom(distance);
      ecran.project(camera);
      const dansChamp = ecran.z < 1 && Math.abs(ecran.x) < 1.1 && Math.abs(ecran.y) < 1.1;
      const e = a.ecran;
      e.x = ((ecran.x + 1) / 2) * largeur;
      e.y = ((1 - ecran.y) / 2) * hauteur;
      e.visible = nettete > 0 && dansChamp;
      e.nettete = nettete;
      // hors champ mais pas trop loin : un repère au bord de l'écran, dans sa direction
      e.bord = !dansChamp && distance <= PORTEE_REPERES ? pointAuBord(ecran.x, ecran.y, ecran.z > 1, largeur, hauteur, 28, a.bordCalcule) : null;
    }
    calque.placer(vues, nVues);
    if (torchesAutres) {
      const n = torchesProchesDans(camera.position, vues, nVues, torches);
      torchesVue.length = n;
      for (let k = 0; k < n; k++) torchesVue[k] = torches[k];
      torchesAutres.definir(torchesVue);
    }
    if (!liaison) return anime;
    // ma position, au rythme demandé, seulement si je ne suis pas seul (calculée seulement quand elle part)
    if (moi.n >= 2 && t - moi.envoi >= 1000 / moi.hz) {
      const v = lirePosition([camera.position.x, camera.position.y, camera.position.z, etat?.yaw ?? 0, etat?.pitch ?? 0, torche?.allumee ? 1 : 0]);
      if (aEnvoyer({ v, precedent: moi.precedent, depuis: t - moi.envoi, hz: moi.hz, seuls: false }) && liaison.envoyer({ t: 'p', v })) {
        moi.envoi = t;
        moi.precedent = v;
      }
    }
    // l'œuvre que vise ma lampe, pour le réveil commun
    if (t - moi.visee >= VISEE_MS) {
      moi.visee = t;
      const o = moi.n < 2 ? null : oeuvreVisee(torche, listeOeuvres());
      if (o !== moi.vise && liaison.envoyer({ t: 'vise', o })) moi.vise = o;
    }
    return anime;
  }

  // Onglet caché plus d'une minute : la place dans l'instance est rendue ; on revient au retour.
  let veille = null;
  const surVisibilite = () => {
    if (!liaison) return;
    if (doc.visibilityState === 'hidden') {
      veille ??= minuterie(() => {
        veille = null;
        liaison.suspendre();
      }, ARRIERE_PLAN_MS);
      return;
    }
    annuler?.(veille);
    veille = null;
    liaison.reprendre();
  };
  doc.addEventListener('visibilitychange', surVisibilite);

  let rafId = null;
  if (typeof surImage === 'function') surImage(image);
  else {
    const boucle = () => {
      image();
      rafId = fenetre.requestAnimationFrame(boucle);
    };
    rafId = fenetre?.requestAnimationFrame?.(boucle) ?? null;
  }

  return {
    image,
    surMessage,
    /** Un signe fait depuis ailleurs que les boutons (manette, touches du moteur). */
    signe: faireSigne,
    get visiteurs() {
      return autres.size;
    },
    moi: () => ({ ...moi, communs: [...moi.communs] }),
    arreter() {
      if (rafId !== null) fenetre.cancelAnimationFrame?.(rafId);
      liaison?.fermer();
      doc.removeEventListener('visibilitychange', surVisibilite);
      annuler?.(veille);
      arrete = true;
      avatars.liberer();
      repere.liberer();
      etincelles.liberer();
      calque.retirer();
      lien.remove();
      torchesAutres?.definir([]);
    },
  };
}

// Le succès « À deux lampes » du carnet de visite : le carnet ne le compte qu'une fois.
export const SUCCES_COMMUN = 'reveil-commun';
const URL_SUCCES = '/succes.js';
export function debloquerSuccesCarnet(id, importer = () => import(/* @vite-ignore */ URL_SUCCES)) {
  return Promise.resolve()
    .then(importer)
    .then((m) => m.succes.debloquer(id))
    .catch(() => null);
}

// Bonus du réveil commun : un jeton de plus dans la caisse de la machine à souvenirs.
const URL_JETONS = '/jetons.js';
export function ajouterJetonCaisse(n = 1, importer = () => import(/* @vite-ignore */ URL_JETONS)) {
  return Promise.resolve()
    .then(importer)
    .then((m) => m.creerCaisse().ajouter(n))
    .catch(() => null);
}
