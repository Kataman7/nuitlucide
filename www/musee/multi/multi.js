// Le musée partagé : les autres visiteurs, leurs lampes, leurs signes et le réveil commun.
// Branché par le moteur (www/musee/moteur/jeu.js) avec ?multi=1 ; ?multi=12 simule 11 visiteurs
// sans réseau, pour mesurer la fluidité. Seul, ou si le serveur ne répond pas, rien ne change.
import { HAUTEUR_LAMPE, aEnvoyer, direction, oeuvreVisee, pointAuBord, torchesProches } from './calcul.js';
import { monterCalque } from './calque.js';
import { creerEtincelles } from './etincelles.js';
import { creerTampon } from './lissage.js';
import { lirePosition } from './protocole.js';
import { creerRepere, pointVise } from './repere.js';
import { ouvrirReseau } from './reseau.js';
import { creerSilhouettes } from './silhouettes.js';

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

// Visiteurs simulés pour ?multi=N : ils marchent en rond autour du départ, lampe allumée.
const CENTRE_SIMULATION = { x: 0, z: 2 };
export function simulerAutres(n, t, centre = CENTRE_SIMULATION) {
  return Array.from({ length: n }, (_, k) => {
    const a = t * 0.25 + (k * 2 * Math.PI) / n;
    const r = 3 + (k % 3);
    const x = centre.x + Math.cos(a) * r;
    const z = centre.z + Math.sin(a) * r;
    return { i: k + 2, nom: `Simulée ${k + 2}`, v: [x, 1.62, z, -a, -0.1, 1] };
  });
}

export function brancherMulti(
  jeu,
  {
    reseau = ouvrirReseau,
    horloge = () => globalThis.performance.now(),
    ajouterJeton = ajouterJetonCaisse,
    minuterie = globalThis.setTimeout?.bind(globalThis),
    annuler = globalThis.clearTimeout?.bind(globalThis),
  } = {},
) {
  const { THREE, scene, camera, doc = globalThis.document, fenetre = globalThis.window, etat, torche, oeuvres = [], reveil, surImage, torchesAutres, tactile = false, calme = false } = jeu;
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
  const silhouettes = creerSilhouettes(THREE, {
    luciole: new THREE.Color(couleurCss(doc, '--luciole', '#d3f06a')).getHex(),
    lampe: new THREE.Color(couleurCss(doc, '--lampe', '#ffd49a')).getHex(),
  });
  scene.add(silhouettes.groupe);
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
    const cibles = scene.children.filter((o) => o !== silhouettes.groupe && o !== repere.objet);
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
    if (nouveau) void ajouterJeton(1);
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

  // ---- à chaque image
  const ecran = new THREE.Vector3();
  function image() {
    const t = horloge();
    const liste = simulation
      ? simulerAutres(simulation, t / 1000)
      : [...autres].map(([i, a]) => ({ i, nom: a.nom, v: a.tampon.echantillon(t), signe: a.signe && a.signe.jusqua > t ? a.signe.e : null, eclat: eclatSigne(a.signe, t) })).filter((a) => a.v);
    silhouettes.maj(liste);
    // vrai s'il y a quelque chose à animer : le moteur, qui rend à la demande, redessine alors l'image
    const anime = [liste.length > 0, repere.maj(t, camera), etincelles.maj(t / 1000)].some(Boolean);
    const largeur = fenetre?.innerWidth ?? 0;
    const hauteur = fenetre?.innerHeight ?? 0;
    calque.placer(
      liste.map((a) => {
        ecran.set(a.v[0], a.v[1] + 0.35, a.v[2]);
        const distance = ecran.distanceTo(camera.position);
        const nettete = netteteNom(distance);
        ecran.project(camera);
        const dansChamp = ecran.z < 1 && Math.abs(ecran.x) < 1.1 && Math.abs(ecran.y) < 1.1;
        const visible = nettete > 0 && dansChamp;
        // hors champ mais pas trop loin : un repère au bord de l'écran, dans sa direction
        const bord = !dansChamp && distance <= PORTEE_REPERES ? pointAuBord(ecran.x, ecran.y, ecran.z > 1, largeur, hauteur) : null;
        return { i: a.i, nom: a.nom, signe: a.signe, ecran: { x: ((ecran.x + 1) / 2) * largeur, y: ((1 - ecran.y) / 2) * hauteur, visible, nettete, bord } };
      }),
    );
    torchesAutres?.definir(torchesProches(camera.position, liste));
    if (!liaison) return anime;
    // ma position, au rythme demandé, seulement si je ne suis pas seul
    const v = lirePosition([camera.position.x, camera.position.y, camera.position.z, etat?.yaw ?? 0, etat?.pitch ?? 0, torche?.allumee ? 1 : 0]);
    if (aEnvoyer({ v, precedent: moi.precedent, depuis: t - moi.envoi, hz: moi.hz, seuls: moi.n < 2 }) && liaison.envoyer({ t: 'p', v })) {
      moi.envoi = t;
      moi.precedent = v;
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
      silhouettes.liberer();
      repere.liberer();
      etincelles.liberer();
      calque.retirer();
      lien.remove();
      torchesAutres?.definir([]);
    },
  };
}

// Bonus du réveil commun : un jeton de plus dans la caisse de la machine à souvenirs.
const URL_JETONS = '/jetons.js';
export function ajouterJetonCaisse(n = 1, importer = () => import(/* @vite-ignore */ URL_JETONS)) {
  return Promise.resolve()
    .then(importer)
    .then((m) => m.creerCaisse().ajouter(n))
    .catch(() => null);
}
