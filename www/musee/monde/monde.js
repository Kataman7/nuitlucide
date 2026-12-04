// Le module « monde » : le musée est une station en orbite, en 2046. Il se branche par l'API des modules du moteur
// (jeu.brancher) : le ciel par la verrière du hall et la vitre de la baie, la Terre de 2046 qui guérit à mesure que
// l'on réveille des souvenirs, les bancs où l'on s'assoit pour écouter le conservateur, la borne et le mur de
// l'exposition éphémère « Ton souvenir du futur », et des événements rares (aurore, cargo).
// Rien n'est alloué dans surImage. ?monde=aurore | vaisseau | lever | guerie : pour les essais et les captures.
import * as THREE from 'three';
import { amenagerBaie, bancsDeGalerie, boiteBanc, capVers, dansLaBaie, placeAssise, procheDeLaBaie, trouverBaie } from './baie.js';
import { creerCartelTerre } from './cartel-terre.js';
import { creerCiel } from './ciel.js';
import { creerBancs, creerBorneSouvenir, creerFlaqueDeSoleil, creerMurSouvenirs } from './mobilier.js';
import { aleaCrypto, creerEvenements, creerOrbite, guerison, rapprocher } from './orbite.js';
import { chargerRepliques, creerSousTitre, creerSuite, creerVoix, indexerRepliques } from './repliques.js';
import { chargerChoix, chargerExposition, monterBorne } from './souvenir.js';

export const HAUTEUR_YEUX = 1.62;
// la borne sur la manette du téléphone : quatre gros boutons (ids de 20 caractères au plus, libellés de 24)
export const ACTIONS_BORNE = [
  { id: 'choix-precedent', libelle: 'Choix précédent' },
  { id: 'choix-suivant', libelle: 'Choix suivant' },
  { id: 'choisir', libelle: 'Choisir', style: 'principal' },
  { id: 'retour', libelle: 'Retour' },
];
// le bouton A de la manette (et E au clavier) choisit aussi
const ACTION_BORNE = { 'choix-precedent': 'precedent', 'choix-suivant': 'suivant', choisir: 'valider', a: 'valider', retour: 'retour' };
export const TOTAL_SOUVENIRS = 40;
export const INTERVALLE_MUR = 60;
// ?monde=… : plusieurs essais séparés par des virgules (baie, jour, nuit, lever, aurore, vaisseau, guerie)
export const lireEssais = (texte) => new Set(String(texte ?? '').split(',').map((x) => x.trim()).filter(Boolean));
// phases (radians) et rotation de la Terre pour les vues imposées
export const PHASES = {
  // midi au-dessus du Sahara, le Sahel et sa muraille verte vers le haut de la vitre
  jour: { theta: (120 * Math.PI) / 180, rotation: 0 },
  // minuit au-dessus de l'Italie : les lumières de l'Europe
  nuit: { theta: (10 * Math.PI) / 180, rotation: (185 * Math.PI) / 180 },
};
const FERMEE = { id: 'monde-borne-fermee', texte: 'L’exposition ouvre dans un instant. Le conservateur range encore les cartels.' };
const TRANSCODEUR = '/vendor/three/addons/libs/basis/';

// les textures de l'atelier pour le monde (clé `monde` du manifeste) : chargées une fois, à l'approche de la baie
// la Terre réelle (NASA, domaine public) : Blue Marble NG de jour, lumières des villes en R, terre ferme en A ;
// servie depuis le module, en attendant (ou à la place de) la clé `monde` du manifeste de l'atelier
export const TEXTURES_TERRE = {
  jour: new URL('./textures/terre-jour.webp', import.meta.url).href,
  masques: new URL('./textures/terre-masques.webp', import.meta.url).href,
};

// images ordinaires (WebP) : décodées hors du fil principal (ImageBitmap), dans le sens des textures de three
export async function chargerImagesTerre(entree, Chargeur = THREE.ImageBitmapLoader) {
  const charger = (url, srgb) =>
    new Chargeur()
      .setOptions?.({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })
      .loadAsync(url)
      .then((image) => {
        const t = new THREE.Texture(image);
        t.flipY = false;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 4;
        t.needsUpdate = true;
        return t;
      });
  const [jour, masques] = await Promise.all([charger(entree.jour, true), charger(entree.masques, false)]);
  return { jour, masques, ciel: null, retourne: false, cicatrices: false };
}

// la Voie lactée de l'atelier (ESO/S. Brunier, CC BY 4.0, assombrie) : 4096 × 2048 en KTX2, sur ordinateur
export const CIEL_ATELIER = 'https://medias.nuitlucide.fr/3d/monde/ciel-2046.22a6641e55.ktx2';

async function chargeurKTX2(renderer, importer) {
  const { KTX2Loader } = await importer('three/addons/loaders/KTX2Loader.js');
  return new KTX2Loader().setTranscoderPath(TRANSCODEUR).setWorkerLimit(1).detectSupport(renderer);
}

// le panorama du ciel seul (KTX2, première ligne au nord) ; null s'il manque ou s'il échoue
export async function chargerCiel(renderer, url, importer = (s) => import(/* @vite-ignore */ s)) {
  if (!renderer || !url) return null;
  try {
    const t = await (await chargeurKTX2(renderer, importer)).loadAsync(url);
    t.colorSpace = 'srgb';
    return t;
  } catch {
    return null;
  }
}

export async function chargerTexturesMonde(renderer, entree, importer = (s) => import(/* @vite-ignore */ s)) {
  if (!renderer || !entree?.jour || !entree?.masques) return null;
  if (!/\.ktx2$/i.test(entree.jour)) {
    // la Terre en images ordinaires, et le ciel de l'atelier à côté s'il est demandé
    const [images, ciel] = await Promise.all([chargerImagesTerre(entree), chargerCiel(renderer, entree.ciel, importer)]);
    return { ...images, ciel, retourneCiel: true };
  }
  const ktx2 = await chargeurKTX2(renderer, importer);
  const [jour, masques, ciel] = await Promise.all([entree.jour, entree.masques, entree.ciel].map((u) => (u ? ktx2.loadAsync(u) : null)));
  jour.colorSpace = 'srgb';
  if (ciel) ciel.colorSpace = 'srgb';
  // KTX2 : la première ligne est le nord, sans retournement
  // convention de l'atelier : A = eau (sauf alpha: 'terre'), G = nuages, R = lumières déjà nettoyées
  return { jour, masques, ciel, retourne: true, cicatrices: Boolean(entree.cicatrices), nuages: entree.nuages !== false, alphaEau: entree.alpha !== 'terre', seuilLumieres: [0.04, 0.6] };
}

// envoie au GPU (par la file du moteur) les textures d'un objet, une seule fois chacune
export function envoyerTextures(ctx, objet, vus = new Set()) {
  if (!ctx.envoyer) return 0;
  objet.traverse((o) => {
    for (const m of [o.material].flat()) {
      for (const t of [m?.map, m?.emissiveMap]) {
        if (!t || vus.has(t)) continue;
        vus.add(t);
        ctx.envoyer(t);
      }
    }
  });
  return vus.size;
}

// pose un objet une fois ses programmes compilés (si le moteur sait compiler hors rendu), sinon tout de suite
// trace des objets une fois, hors champ (ciseaux d'un pixel sur l'image en cours, même brouillard que la scène) :
// le pilote compile ses variantes de shaders maintenant, et non quand la baie apparaît. À appeler avant le rendu.
export function chaufferHorsChamp(renderer, scene, camera, objets) {
  if (!renderer?.render || !renderer.setScissor || !objets.length) return false;
  const temp = new THREE.Scene();
  temp.fog = scene?.fog ?? null;
  const coupes = [];
  for (const o of objets) {
    temp.add(o);
    o.traverse((x) => {
      if (!x.frustumCulled) return;
      x.frustumCulled = false;
      coupes.push(x);
    });
  }
  const ciseaux = renderer.getScissorTest?.() ?? false;
  const rect = new THREE.Vector4();
  renderer.getScissor?.(rect);
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 1, 1);
  try {
    renderer.render(temp, camera);
  } finally {
    renderer.setScissor(rect);
    renderer.setScissorTest(ciseaux);
    for (const x of coupes) x.frustumCulled = true;
    for (const o of objets) temp.remove(o);
  }
  return true;
}

export function poser(ctx, objet, ajouter) {
  if (!ctx.compiler) {
    ajouter();
    return Promise.resolve(true);
  }
  let compilation;
  try {
    compilation = Promise.resolve(ctx.compiler(objet));
  } catch (e) {
    compilation = Promise.reject(e);
  }
  return compilation
    .catch(() => {})
    .then(() => {
      if (objet.userData.retire) return false;
      ajouter();
      return true;
    });
}

export function creerModuleMonde({
  envoyer = globalThis.fetch?.bind(globalThis),
  fenetre = globalThis.window,
  doc = globalThis.document,
  alea = null,
  importer,
  feuille = new URL('./monde.css', import.meta.url).href,
} = {}) {
  let st = null;
  // pret : promesse tenue quand le ciel et le mobilier sont en scène et déjà tracés une fois (le moteur peut
  // l'attendre avant de lever le rideau : aucune image figée ensuite)
  let tenir;
  const pret = new Promise((ok) => {
    tenir = ok;
  });
  let estPret = false;
  function verifierPret() {
    if (estPret || st.ciel.etat.chauffe > 0 || !st.ciel.groupe.parent || st.aChauffer.length || st.aConstruire.length) return;
    for (let i = 0; i < st.objets.length; i++) if (!st.objets[i][1].parent) return;
    estPret = true;
    tenir(true);
  }

  // une réplique : la file de voix du moteur l'affiche elle-même ; sinon (son coupé, voix refusée) notre sous-titre
  function dire(r) {
    if (!r || !st) return;
    const montrer = () => st?.sousTitre.montrer(r);
    if (st.voix.jouer(r, { surRefus: montrer }) !== 'file') montrer();
  }

  function asseoir(ctx, banc) {
    if (!ctx.assise?.prendre || st.assis) return false;
    st.assis = banc;
    ctx.assise.prendre({
      position: placeAssise(banc),
      regard: banc.regard,
      surQuitter: () => {
        if (!st) return;
        st.assis = null;
        st.sousTitre.cacher();
        st.voix.arreter();
      },
    });
    // assis, la manette du téléphone n'offre que « Se lever » : le moteur l'ajoute de lui-même
    // le conservateur ne parle qu'une fois par banc et par visite
    if (!st.bancsDits.has(banc.id)) {
      st.bancsDits.add(banc.id);
      dire(st.suite.suivante(banc.zone === 'baie' ? 'baie' : 'galerie'));
    }
    return true;
  }

  // une texture de la Terre au GPU par image ; toutes envoyées : la Terre les prend
  function envoyerUneTexture(ctx) {
    const t = st.aEnvoyer.shift();
    if (t) {
      if (ctx.renderer?.initTexture) ctx.renderer.initTexture(t);
      return;
    }
    st.ciel.textures(st.texturesPretes);
    st.texturesPretes = null;
  }

  // un objet du mobilier par image : fabriqué, ses textures envoyées, compilé, puis posé
  function construireSuivant() {
    const [zone, fabriquer, cle] = st.aConstruire.shift();
    const r = fabriquer();
    const objet = r.isObject3D ? r : (r.objet ?? r.groupe);
    st[cle] = r;
    if (cle === 'mur' && st.souvenirsMur) r.afficher(st.souvenirsMur, { depots: st.depotsMur ?? null });
    if (cle === 'cartelTerre') r.maj(st.trouvees);
    const parent = st.racine(zone);
    st.objets.push([parent, objet]);
    st.entrer(parent, objet);
  }

  // le lien direct : assis sur le banc du milieu, le Soleil se lève 8 s plus tard, la révélation est dite
  function allerALaBaie(ctx) {
    st.allerBaie = false;
    st.dejaVenu = true;
    if (!st.vueImposee) st.orbite.recaler(8);
    const bancs = st.amenagement.bancs;
    asseoir(ctx, bancs[Math.floor(bancs.length / 2)]);
  }

  // une fois, quand le mobilier compilé arrive : tracé hors champ, puis posé dans sa zone
  function poserApresChauffe(ctx) {
    const lot = st.aChauffer.splice(0);
    try {
      chaufferHorsChamp(ctx.renderer, ctx.scene, ctx.camera, lot.map(([, o]) => o));
    } catch {
      // un tracé raté ne doit pas empêcher la pose
    }
    for (const [parent, o] of lot) if (!o.userData.retire) parent.add(o);
  }

  async function ouvrirBorne(ctx) {
    if (st.panneau || st.ouverture) return st.panneau;
    st.ouverture = true;
    st.choix ??= await chargerChoix(envoyer);
    st.ouverture = false;
    if (!st.choix) {
      dire(FERMEE);
      return null;
    }
    const { borne } = st.amenagement;
    const avant = [Math.sin(borne.orientation), Math.cos(borne.orientation)];
    st.assis = { zone: 'borne' };
    // la manette du téléphone : parcourir les choix et choisir, en gros boutons (« Se lever » ferme la borne)
    ctx.assise?.prendre?.({
      actions: ACTIONS_BORNE,
      surAction: (id) => st?.panneau?.action(ACTION_BORNE[id] ?? '') ?? false,
      position: { x: borne.x + avant[0] * 0.95, y: HAUTEUR_YEUX, z: borne.z + avant[1] * 0.95 },
      regard: { yaw: capVers(-avant[0], -avant[1]), pitch: -0.42 },
      surQuitter: () => {
        if (!st) return;
        st.assis = null;
        st.panneau?.fermer();
      },
    });
    doc.exitPointerLock?.();
    dire(st.suite.suivante('souvenir-futur'));
    st.panneau = monterBorne(st.calque, {
      ...st.choix,
      envoyer,
      doc,
      surDepot: (s) => {
        const avant = st.mur?.souvenirs ?? st.souvenirsMur ?? [];
        st.souvenirsMur = [s, ...avant.filter((x) => x.id !== s.id)];
        st.mur?.afficher(st.souvenirsMur);
        dire(st.suite.suivante('souvenir-futur-merci'));
        // le carnet de visite : « Ton souvenir au mur »
        void Promise.resolve()
          .then(() => (importer ?? ((u) => import(/* @vite-ignore */ u)))('/succes.js'))
          .then((m) => m?.succes?.debloquer?.('souvenir-depose'))
          .catch(() => {});
      },
      surFermer: () => {
        st.panneau = null;
        if (st.assis?.zone === 'borne') {
          st.assis = null;
          ctx.assise?.rendre?.();
        }
      },
    });
    return st.panneau;
  }

  // le mur se redessine seulement si la liste a changé (la toile repart au GPU à chaque dessin)
  function rafraichirMur() {
    return chargerExposition(envoyer).then(({ souvenirs: liste, depots }) => {
      if (!st || !liste.length) return liste;
      const cle = `${depots}:${liste.map((s) => s.id).join('|')}`;
      if (cle === st.cleMur && st.mur) return liste;
      st.cleMur = cle;
      st.souvenirsMur = liste;
      st.depotsMur = depots;
      st.mur?.afficher(liste, { depots });
      return liste;
    });
  }

  // la clé `monde` du manifeste de l'atelier, s'il la publie
  async function textures(ctx) {
    st.texturesDemandees = true;
    try {
      const mf = await ctx.manifeste;
      // sur téléphone, pas de panorama de 4096 px : la bande procédurale suffit
      const grossier = Boolean(fenetre?.matchMedia?.('(pointer: coarse)').matches) && !fenetre?.matchMedia?.('(pointer: fine)').matches;
      const t = await chargerTexturesMonde(ctx.renderer, mf?.monde ?? { ...TEXTURES_TERRE, ciel: grossier ? null : CIEL_ATELIER }, importer);
      // envoyées au GPU une par image (surImage), puis seulement branchées sur la Terre
      if (t && st) {
        st.aEnvoyer.push(...[t.jour, t.masques, t.ciel].filter(Boolean));
        st.texturesPretes = t;
      }
      if (!t) st?.ciel.procedural();
      return t;
    } catch {
      // pas de cartes : la Terre procédurale prend le relais
      st?.ciel.procedural();
      return null;
    }
  }

  return {
    nom: 'monde',
    zones: ['hall', 'galerie', 'baie'],
    get etat() {
      return st;
    },
    pret,

    monter(ctx) {
      const debut = globalThis.performance?.now?.() ?? 0;
      const params = new URLSearchParams(fenetre?.location?.search ?? '');
      const calme = ctx.calme ?? Boolean(fenetre?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      const orbite = creerOrbite({ calme });
      const baie = trouverBaie(ctx.plan);
      const amenagement = amenagerBaie(baie);
      // la Terre derrière la vitre, quel que soit le côté où le moteur l'a percée
      const ciel = creerCiel({ cap: capVers(...amenagement.repere.avant) });
      const evenements = creerEvenements({
        alea: alea ?? aleaCrypto(),
        calme,
        // l'aurore attend qu'un pôle soit tourné vers la baie et dans la nuit
        propice: (nom) => nom !== 'aurore' || ciel.poleVisibleDeNuit(),
      });
      const ajouterCiel = (g) => (ctx.environnement?.ciel ? ctx.environnement.ciel(g) : ctx.scene.add(g));
      ciel.pixels(ctx.renderer?.getPixelRatio?.() ?? 1);

      const racine = (zone) => ctx.zones?.racine?.(zone) ?? ctx.scene;
      const bancsGalerie = bancsDeGalerie();
      // le mobilier est fabriqué un objet par image (surImage) : le montage ne bloque pas le fil principal
      // [zone, fabrique, clé dans l'état]
      const aConstruire = [
        ['baie', () => creerBancs(amenagement.bancs, ctx.torche), 'bancsBaie'],
        ['galerie', () => creerBancs(bancsGalerie, ctx.torche), 'bancsGalerie'],
        ['baie', () => creerBorneSouvenir(amenagement.borne, ctx.torche, { doc }), 'borne'],
        ['baie', () => creerMurSouvenirs(amenagement.mur, ctx.torche, { doc }), 'mur'],
        ['baie', () => creerCartelTerre(amenagement.cartel, ctx.torche, { doc, total: TOTAL_SOUVENIRS }), 'cartelTerre'],
        ['baie', () => creerFlaqueDeSoleil(baie), 'flaque'],
      ];
      const objets = [];
      const vus = new Set();
      const aChauffer = [];
      // textures au GPU par la file du moteur et programmes compilés hors rendu, puis seulement l'entrée en scène :
      // aucune image figée au premier regard vers la Terre
      const entrer = (parent, o) => {
        envoyerTextures(ctx, o, vus);
        // le mobilier attend l'image suivante : tracé hors champ, puis posé (le ciel, lui, chauffe en place)
        void poser(ctx, o, () => {
          if (!parent) {
            ajouterCiel(o);
            // une fois en scène : quelques images où tout le ciel est tracé, Terre comprise
            ciel.etat.chauffe = 4;
          } else if (ctx.compiler) aChauffer.push([parent, o]);
          else parent.add(o);
        });
      };
      entrer(null, ciel.groupe);

      const calque = ctx.ui ?? doc.body;
      const css = doc.createElement('link');
      css.rel = 'stylesheet';
      css.dataset.monde = '';
      if (feuille) {
        css.href = feuille;
        doc.head?.append(css);
      }

      st = {
        ctx,
        orbite,
        ciel,
        evenements,
        baie,
        amenagement,
        mur: null,
        borne: null,
        cartelTerre: null,
        flaque: null,
        objets,
        aConstruire,
        entrer,
        racine,
        trouvees: 0,
        souvenirsMur: null,
        calque,
        css,
        sousTitre: creerSousTitre(calque, { doc }),
        voix: creerVoix({ sons: ctx.sons }),
        suite: creerSuite(indexerRepliques(null)),
        assis: null,
        panneau: null,
        choix: null,
        ouverture: false,
        temps: 0,
        cible: guerison(0, TOTAL_SOUVENIRS),
        dejaVenu: false,
        bancsDits: new Set(),
        // dans la baie, le mur relit l'exposition chaque minute : les souvenirs des autres visiteurs y arrivent
        prochainMur: INTERVALLE_MUR,
        cleMur: '',
        texturesDemandees: false,
        dernierEvenement: null,
        aChauffer,
        aEnvoyer: [],
        texturesPretes: null,
        evenementDit: null,
      };
      ciel.etat.guerison = st.cible;

      for (const b of [...amenagement.bancs, ...bancsGalerie]) {
        ctx.collisions?.ajouter?.(boiteBanc(b));
        ctx.interactions?.ajouter?.({ id: `monde:banc:${b.id}`, position: { x: b.x, y: 0.45, z: b.z }, rayon: 1.7, libelle: 's’asseoir', action: () => asseoir(ctx, b) });
      }
      const pb = amenagement.borne;
      ctx.interactions?.ajouter?.({ id: 'monde:borne', position: { x: pb.x, y: 1.1, z: pb.z }, rayon: 1.8, libelle: 'composer ton souvenir du futur', action: () => ouvrirBorne(ctx) });

      st.surReveil = (e) => {
        if (!st) return;
        const n = Number(e?.detail?.trouvees) || 0;
        st.trouvees = n;
        st.cible = guerison(n, TOTAL_SOUVENIRS);
        st.cartelTerre?.maj(n);
      };
      doc.addEventListener('souvenir-reveille', st.surReveil);
      void chargerRepliques(envoyer).then((index) => {
        if (st) st.suite = creerSuite(index);
      });
      void rafraichirMur();
      // les cartes de la Terre (585 Ko) dès le montage : décodées hors du fil principal, envoyées une par image
      void textures(ctx);

      // essais et captures
      const essais = lireEssais(params.get('monde'));
      for (const e of ['aurore', 'vaisseau']) if (essais.has(e)) evenements.declencher(e);
      if (essais.has('lever')) orbite.recaler(6);
      if (essais.has('guerie')) st.cible = ciel.etat.guerison = 1;
      // vues imposées pour les tournages : l'Afrique en plein jour, ou l'Europe la nuit
      st.vueImposee = PHASES[essais.has('jour') ? 'jour' : essais.has('nuit') ? 'nuit' : ''] ?? null;
      if (st.vueImposee) {
        Object.assign(orbite.etat, st.vueImposee);
        orbite.maj(0);
      }
      // lien direct pour le jury (/musee/?monde=baie) : assis au milieu de la baie dès qu'elle est prête
      st.allerBaie = essais.has('baie');
      if (fenetre) fenetre.__monde = { orbite, ciel, evenements, module: this };
      // pour ?perf=1 : ce que coûte le montage sur le fil principal
      st.dureeMontage = Math.round((globalThis.performance?.now?.() ?? 0) - debut);
      return st;
    },

    surImage(dt, ctx) {
      if (!st) return;
      st.temps += dt;
      if (st.aConstruire.length) construireSuivant();
      if (st.aChauffer.length) poserApresChauffe(ctx);
      if (st.texturesPretes) envoyerUneTexture(ctx);
      if (st.allerBaie && estPret && (!ctx.zones?.racine || ctx.zones.racine('baie'))) allerALaBaie(ctx);
      if (!estPret) verifierPret();
      const o = st.orbite.maj(dt);
      const ev = st.evenements.maj(dt);
      const pos = ctx.joueur?.position ?? ctx.camera.position;
      const visibleBaie = ctx.zones?.visible?.('baie');
      // aussi depuis la galerie : par les portes alignées, la Terre luit au bout de la perspective (elle ne coûte
      // que les pixels vus par une ouverture)
      st.ciel.etat.terreVisible = Boolean(visibleBaie) || procheDeLaBaie(pos, st.baie, 60);
      st.ciel.etat.guerison = rapprocher(st.ciel.etat.guerison, st.cible, dt, 0.02);
      st.ciel.maj(o, ctx.camera, ev, st.temps);
      st.flaque?.maj(o);
      // la première fois dans la baie : le Soleil se lève quelques secondes plus tard
      if (dansLaBaie(pos, st.baie)) {
        st.prochainMur -= dt;
        if (st.prochainMur <= 0) {
          st.prochainMur = INTERVALLE_MUR;
          void rafraichirMur();
        }
      }
      if (!st.dejaVenu && dansLaBaie(pos, st.baie)) {
        st.dejaVenu = true;
        st.orbite.recaler(8);
        // la révélation, sous-titrée (la voix seulement si le visiteur a mis le son) ; elle ne se répète pas
        dire(st.suite.suivante('baie'));
      }
      // assis dans la baie quand un événement commence : le conservateur le commente, une fois
      if (ev && ev !== st.dernierEvenement && st.assis?.zone === 'baie') dire(st.suite.suivante(ev.nom));
      st.dernierEvenement = ev;
    },

    demonter() {
      if (!st) return;
      const { ctx } = st;
      st.panneau?.fermer();
      st.voix.arreter();
      st.sousTitre.element.remove();
      st.css.remove();
      doc.removeEventListener('souvenir-reveille', st.surReveil);
      st.ciel.groupe.userData.retire = true;
      st.ciel.groupe.removeFromParent();
      st.ciel.jeter();
      for (const [, o] of st.objets) {
        o.userData.retire = true;
        o.removeFromParent();
      }
      for (const id of ['monde:borne', ...[...st.amenagement.bancs, ...bancsDeGalerie()].map((b) => `monde:banc:${b.id}`)]) ctx.interactions?.retirer?.(id);
      if (fenetre?.__monde) delete fenetre.__monde;
      st = null;
    },

    // pour les essais : s'asseoir sur un banc, ouvrir la borne, rafraîchir le mur
    asseoir: (banc) => asseoir(st.ctx, banc),
    ouvrirBorne: () => ouvrirBorne(st.ctx),
    rafraichirMur,
  };
}

export default creerModuleMonde;
