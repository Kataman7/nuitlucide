// L'API des modules : une zone du musée (la baie et le ciel de la station, la salle de jeu…) se branche sur le jeu
// sans toucher au moteur. Un module est { nom, zones?: [id…] | zone?: id, monter(ctx), surImage?(dt, ctx), demonter?() }.
// Il est monté la première fois qu'une de ses zones est vue (portails), ou tout de suite s'il n'en a pas.
// Un module en panne est écarté : il ne casse jamais la visite.

// les invites « E : s'asseoir » : la plus proche à portée l'emporte
export function creerInteractions() {
  const liste = new Map();
  return {
    ajouter(i) {
      if (!i?.id || !i.position || typeof i.action !== 'function') return null;
      liste.set(i.id, i);
      return i.id;
    },
    retirer(id) {
      return liste.delete(id);
    },
    proche(x, z) {
      let choisie = null;
      let dmin = Infinity;
      for (const i of liste.values()) {
        const d = Math.hypot(i.position.x - x, i.position.z - z);
        if (d <= (i.rayon ?? 1.5) && d < dmin) {
          dmin = d;
          choisie = i;
        }
      }
      return choisie;
    },
    get taille() {
      return liste.size;
    },
  };
}

// cap et regard (radians) pour viser un point depuis un autre ; même repère que la caméra (YXZ, -z devant)
export function regardVers(depuis, cible) {
  const dx = cible.x - depuis.x;
  const dy = (cible.y ?? depuis.y) - depuis.y;
  const dz = cible.z - depuis.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

// s'asseoir : la caméra est posée, les déplacements bloqués ; Échap (ou le module) rend la main.
// Au lever, le visiteur retrouve la place où il était debout. actions (8 au plus, { id, libelle }) s'affichent sur la
// manette du téléphone ; surAction(id) reçoit les boutons du téléphone et le A de la manette tant qu'on est assis.
export function creerAssise({ pos, etat, surChangement = () => {} }) {
  let courante = null;
  const assise = {
    prendre({ position, regard = null, surQuitter = null, actions = [], surAction = null } = {}) {
      if (!position) return false;
      if (courante) assise.rendre();
      courante = { y: position.y, surQuitter, surAction, actions: Array.isArray(actions) ? actions.slice(0, 7) : [], debout: { x: pos.x, z: pos.z } };
      Object.assign(pos, { x: position.x, z: position.z });
      const r = regard && Number.isFinite(regard.yaw) ? regard : regard ? regardVers(position, regard) : null;
      if (r) Object.assign(etat, { yaw: r.yaw, pitch: r.pitch ?? 0 });
      Object.assign(etat, { vx: 0, vz: 0 });
      surChangement(true);
      return true;
    },
    rendre() {
      if (!courante) return false;
      const { surQuitter, debout } = courante;
      courante = null;
      Object.assign(pos, debout);
      surChangement(false);
      try {
        surQuitter?.();
      } catch {
        // le module se débrouille : le visiteur est debout quoi qu'il arrive
      }
      return true;
    },
    get assis() {
      return courante !== null;
    },
    // les actions du module assis, pour la manette du téléphone
    get actions() {
      return courante?.actions ?? [];
    },
    // un bouton pendant qu'on est assis : au module, s'il l'écoute ; rend vrai s'il l'a pris
    action(id) {
      if (!courante?.surAction) return false;
      try {
        return courante.surAction(id) !== false;
      } catch {
        return false;
      }
    },
    // hauteur des yeux assis, ou null debout
    get hauteur() {
      return courante?.y ?? null;
    },
  };
  // les deux noms circulent (monde : rendre, casino : liberer)
  assise.liberer = assise.rendre;
  return assise;
}

// le son partagé : un seul lecteur à la fois par module, rien avant un geste du visiteur
export function creerSons(fenetre = globalThis.window) {
  let coupe = false;
  return {
    get actif() {
      return !coupe && typeof fenetre?.Audio === 'function';
    },
    jouer(url, { volume = 1 } = {}) {
      if (coupe || typeof fenetre?.Audio !== 'function') return null;
      const a = new fenetre.Audio(url);
      a.volume = Math.max(0, Math.min(1, volume));
      a.play?.()?.catch?.(() => {});
      return a;
    },
    couper(v = true) {
      coupe = v;
    },
    // le bouton « son » de la manette : couper ou rendre le son
    basculer() {
      coupe = !coupe;
      return !coupe;
    },
  };
}

const zonesDe = (m) => (Array.isArray(m.zones) ? m.zones : m.zone ? [m.zone] : []);

// le gestionnaire : enregistre les modules, les monte quand leur zone est vue, leur donne la main à chaque image
export function creerModules({
  scene,
  camera,
  renderer = null,
  torche,
  doc = globalThis.document,
  fenetre = globalThis.window,
  calme = false,
  ui = null,
  pos,
  etat,
  plan = () => null,
  zones = () => null,
  boites = [],
  manifeste = null,
  signalerMouvement = () => {},
  orienter = () => {},
  envoyer = null,
  compiler = null,
  ajouterCiel = null,
  oeuvres = () => [],
  reveiller = () => false,
  reglages = null,
  dire = null,
  aller = null,
  planActuel = () => null,
  reveil = null,
  sons = creerSons(fenetre),
  surErreur = () => {},
}) {
  // une voix d'un module (croupier, bancs) passe par la file du musée : une seule voix à la fois
  sons.dire = (arg, options = {}) => (dire ? dire(arg, options) : null);
  const interactions = creerInteractions();
  const signes = new Set();
  // la manette du téléphone d'un module (machine à sous, banc, borne) : elle passe avant celle du moteur, ses
  // boutons lui reviennent, et elle s'efface quand le visiteur se lève (retour au mode « libre »)
  let manetteModule = null;
  let versionManette = 0;
  const manette = {
    contexte(c) {
      manetteModule = c?.mode ? { mode: c.mode, titre: c.titre ?? '', actions: Array.isArray(c.actions) ? c.actions.slice(0, 8) : [], surAction: c.surAction ?? null } : null;
      versionManette++;
    },
    libre() {
      manette.contexte(null);
    },
  };
  // s'asseoir ou se lever change le regard : la caméra le prend tout de suite
  const assise = creerAssise({
    pos,
    etat,
    surChangement: (assis) => {
      if (!assis && manetteModule) manette.libre();
      orienter();
      signalerMouvement();
    },
  });
  let visibles = new Set();
  const inscrits = [];
  const ctxCommun = {
    scene,
    camera,
    renderer,
    torche,
    calme,
    ui,
    sons,
    manifeste,
    interactions,
    assise,
    signalerMouvement,
    // envoyer(texture) : au GPU par la file, une par image ; compiler(objet) : programmes compilés hors rendu (promesse)
    envoyer: envoyer ?? (() => {}),
    compiler: compiler ?? (() => Promise.resolve()),
    // pour le multijoueur : les œuvres exposées ({ oeuvre: { id, titre }, centre, rayon }), le réveil commun, et les
    // lampes des autres (au plus 4 { x, y, z, dx, dy, dz, force }) posées dans le shader de la lampe
    oeuvres,
    reveiller,
    // pour l'interface : les réglages communs (sensibilités, voix, volume, vue), le voyage vers un point du plan,
    // le plan du moment, et le réveil (état, compte, reprise silencieuse d'une visite)
    reglages,
    aller,
    planActuel,
    reveil,
    torchesAutres: torche?.autres ?? { definir: () => 0 },
    joueur: {
      position: camera.position,
      get cap() {
        return etat.yaw;
      },
      get regard() {
        return etat.pitch;
      },
    },
    zones: {
      racine: (id) => zones()?.get(id)?.groupe ?? null,
      visible: (id) => visibles.has(id),
    },
    collisions: {
      ajouter(b) {
        boites.push(b);
        return b;
      },
      retirer(b) {
        const i = boites.indexOf(b);
        if (i >= 0) boites.splice(i, 1);
        return i >= 0;
      },
    },
    // les signes de la manette (boutons signe-1 à signe-4), pour le multijoueur : surSigne(fn) rend de quoi se désabonner
    entrees: {
      surSigne(fn) {
        signes.add(fn);
        return () => signes.delete(fn);
      },
    },
    manette,
    environnement: {
      // le ciel du monde : dessiné au fond, il ne se voit que par les verrières et la vitre de la baie ; le moteur
      // envoie ses textures et compile ses programmes avant de l'ajouter (aucune image lente)
      ciel: (objet) => (ajouterCiel ? ajouterCiel(objet) : scene.add(objet)),
    },
    creerCanvas: (l, h) => {
      const c = doc?.createElement?.('canvas') ?? null;
      if (c) Object.assign(c, { width: l, height: h });
      return c;
    },
  };
  // le contexte d'un module : le commun, et sa zone dans le plan (plan.zone)
  const ctxDe = (m) => {
    const p = plan();
    const id = zonesDe(m)[0];
    return { ...ctxCommun, plan: p ? { ...p, zone: p.places?.find((s) => s.id === id) ?? null } : null };
  };
  const ecarter = (e, err) => {
    e.etat = 'erreur';
    surErreur(e.module?.nom ?? e.nom, err);
  };
  const monter = (e) => {
    e.etat = 'montage';
    e.ctx = ctxDe(e.module);
    Promise.resolve()
      .then(() => e.module.monter(e.ctx))
      .then(() => {
        if (e.etat === 'montage') e.etat = 'monte';
      })
      .catch((err) => ecarter(e, err));
  };
  const charger = (e) => {
    e.etat = 'chargement';
    Promise.resolve()
      .then(e.charger)
      .then((m) => {
        const d = m?.default ?? m;
        e.module = typeof d === 'function' ? d() : d;
        if (!e.module || typeof e.module.monter !== 'function') throw new Error('module sans monter()');
        monter(e);
      })
      .catch((err) => ecarter(e, err));
  };
  return {
    interactions,
    assise,
    sons,
    // un module prêt, ou { nom, zones, charger: () => import(...) } chargé à l'approche
    brancher(source) {
      if (!source) return null;
      const e = typeof source.monter === 'function' ? { module: source, etat: 'attente' } : { nom: source.nom, zones: source.zones, charger: source.charger, etat: 'attente' };
      e.zones = zonesDe(e.module ?? source);
      inscrits.push(e);
      return e;
    },
    // à chaque image : monter ce qui vient d'être vu, puis la main aux modules montés
    maj(dt, vues = visibles) {
      visibles = vues;
      for (const e of inscrits) {
        if (e.etat === 'attente' && (e.zones.length === 0 || e.zones.some((z) => visibles.has(z)))) {
          if (e.module) monter(e);
          else charger(e);
        }
        if (e.etat !== 'monte' || typeof e.module.surImage !== 'function') continue;
        try {
          if (e.module.surImage(dt, e.ctx)) signalerMouvement();
        } catch (err) {
          ecarter(e, err);
        }
      }
    },
    // E / A : l'invite la plus proche, si le visiteur est debout
    interagir() {
      if (assise.assis) return false;
      const i = interactions.proche(pos.x, pos.z);
      if (!i) return false;
      i.action();
      return true;
    },
    invite() {
      return assise.assis ? null : interactions.proche(pos.x, pos.z);
    },
    // l'API de la manette (la même que ctx.manette)
    manette,
    // la manette d'un module, pour le téléphone (sans sa fonction) ; version : change à chaque contexte
    get manetteModule() {
      return manetteModule ? { mode: manetteModule.mode, titre: manetteModule.titre, actions: manetteModule.actions.map(({ id, libelle, style }) => (style ? { id, libelle, style } : { id, libelle })) } : null;
    },
    get versionManette() {
      return versionManette;
    },
    // un bouton du téléphone : au module s'il fait partie de ses actions ; rend vrai s'il l'a pris
    actionManette(id, appui) {
      if (!manetteModule?.actions.some((a) => a.id === id)) return false;
      try {
        manetteModule.surAction?.(id, appui);
      } catch {
        // un module en panne ne bloque pas la manette
      }
      return true;
    },
    // un signe de la manette (1 à 4) : transmis aux modules abonnés
    signe(n) {
      for (const fn of signes) {
        try {
          fn(n);
        } catch {
          // un abonné en panne n'empêche pas les autres
        }
      }
      return signes.size;
    },
    get modules() {
      return inscrits.map((e) => ({ nom: e.module?.nom ?? e.nom, etat: e.etat }));
    },
    demonter() {
      assise.rendre();
      for (const e of inscrits) {
        if (e.etat === 'monte') {
          try {
            e.module.demonter?.();
          } catch {
            // rien à rattraper : la page s'en va
          }
        }
        e.etat = 'demonte';
      }
    },
  };
}
