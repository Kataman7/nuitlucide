// Le son du musée, d'après src/data/voix.json (servi par /api/voix) : rien avant le choix « Entrer avec le son »,
// une voix à la fois (file) avec son sous-titre, l'ambiance de la salle en boucle (montée en 3 s, fondu croisé,
// baissée de 6 dB sous une voix), les effets, et les sons « spatial » placés dans le musée (PannerNode HRTF).
// Chaque fichier est chargé à la demande, une seule fois.

export const BAISSE_VOIX = 0.5; // -6 dB
const FONDU = 3;

export async function chargerVoix(envoyer = globalThis.fetch) {
  if (typeof envoyer !== 'function') return null;
  try {
    const r = await envoyer('/api/voix');
    if (!r?.ok) return null;
    const v = await r.json();
    return Array.isArray(v?.sons) ? v : null;
  } catch {
    return null;
  }
}

// les sons rangés par déclencheur : « type » ou « type:cle » → liste
export function indexerSons(manifeste) {
  const index = new Map();
  for (const s of manifeste?.sons ?? []) {
    const d = s.declencheur ?? {};
    for (const k of d.cle ? [`${d.type}:${d.cle}`] : [d.type]) {
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(s);
    }
  }
  return index;
}

// toujours le même chuchotement pour une même œuvre endormie, d'après son id
export function choisirParId(id, n) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return n > 0 ? h % n : 0;
}

// tirage sans répétition (radio) : un ordre mélangé, recommencé quand il est épuisé
export function creerTirage(n, alea = (k) => crypto.getRandomValues(new Uint32Array(1))[0] % k) {
  let ordre = [];
  return () => {
    if (n <= 0) return -1;
    if (ordre.length === 0) {
      ordre = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = alea(i + 1);
        [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
      }
    }
    return ordre.pop();
  };
}

// les priorités des voix (la plus forte passe d'abord) ; « essentielles » ne garde que le réveil des œuvres et les
// grands moments (accueil, final)
export const PRIORITES = ['reveil', 'evenement', 'conservateur', 'croupier', 'radio', 'chuchotement'];
const ESSENTIELLES = new Set(['reveil', 'evenement']);
const ATTENTE_MAX = 3;

// la priorité d'une voix de voix.json d'après son déclencheur
export function prioriteDe(son) {
  const type = son?.declencheur?.type;
  if (type === 'oeuvre') return 'reveil';
  if (type === 'evenement') return ['entree-avec-son', 'final-1639', 'code-1639', 'tous-reveilles'].includes(son.declencheur.cle) ? 'evenement' : 'conservateur';
  if (type === 'radio') return 'radio';
  if (type === 'endormie') return 'chuchotement';
  if (type === 'croupier') return 'croupier';
  return 'conservateur';
}

export function voixPermise(priorite, niveau = 'toutes') {
  if (niveau === 'aucune') return false;
  return niveau !== 'essentielles' || ESSENTIELLES.has(priorite);
}

// la file des voix : une seule à la fois, la plus prioritaire d'abord ; 3 en attente au plus (la moins prioritaire
// tombe) ; un chuchotement ne fait jamais la queue derrière une autre voix
export function creerFileVoix() {
  let attente = [];
  let courante = null;
  const rang = (v) => {
    const r = PRIORITES.indexOf(v.priorite);
    return r < 0 ? PRIORITES.length : r;
  };
  return {
    ajouter(v) {
      if (v.priorite === 'chuchotement' && (courante || attente.length)) return false;
      attente.push(v);
      attente.sort((a, b) => rang(a) - rang(b));
      if (attente.length > ATTENTE_MAX) attente = attente.slice(0, ATTENTE_MAX);
      return attente.includes(v);
    },
    retirer(v) {
      const n = attente.length;
      attente = attente.filter((x) => x !== v);
      return attente.length < n;
    },
    // à appeler à chaque instant t (s) : termine la voix finie, commence la suivante
    suivante(t) {
      if (courante && t >= courante.fin) courante = null;
      if (courante || attente.length === 0) return null;
      const v = attente.shift();
      courante = v;
      v.fin = t + (v.son.duree ?? 3);
      return courante;
    },
    // la voix en cours se termine maintenant (arrêtée par son module)
    finir() {
      courante = null;
    },
    get courante() {
      return courante;
    },
    get occupee() {
      return courante !== null || attente.length > 0;
    },
  };
}

// le lecteur : contexte (AudioContext créé au clic), sousTitre (élément du DOM)
// horloge : celle de la page (s) ; la file des voix la suit, pour que les sous-titres avancent même si le
// navigateur tient le contexte audio suspendu
export function creerSon({ contexte, manifeste, sousTitre = null, envoyer = globalThis.fetch, horloge = () => globalThis.performance.now() / 1000 }) {
  const index = indexerSons(manifeste);
  const tampons = new Map();
  const maitre = contexte.createGain();
  maitre.connect(contexte.destination);
  const busAmbiance = contexte.createGain();
  busAmbiance.connect(maitre);
  const file = creerFileVoix();
  const st = { coupe: false, volume: 1, ambiance: null, cleAmbiance: null, niveau: 'toutes' };

  const charger = (url) => {
    if (!tampons.has(url)) {
      tampons.set(
        url,
        Promise.resolve()
          .then(() => envoyer(url))
          .then((r) => r.arrayBuffer())
          .then((b) => contexte.decodeAudioData(b))
          .catch(() => null),
      );
    }
    return tampons.get(url);
  };

  // joue un tampon : gain (volume), et un panneau HRTF si le son est placé dans le musée
  const jouer = async (son, { position = null, boucle = false, gain = son.volume ?? 1, vers = maitre } = {}) => {
    const tampon = await charger(son.url);
    if (!tampon) return null;
    const source = contexte.createBufferSource();
    source.buffer = tampon;
    source.loop = boucle;
    const g = contexte.createGain();
    g.gain.value = gain;
    let sortie = g;
    // la radio du musée passe par un haut-parleur : bande de 300 à 3 000 Hz
    if (son.personnage === 'radio' && contexte.createBiquadFilter) {
      const f = contexte.createBiquadFilter();
      Object.assign(f, { type: 'bandpass' });
      f.frequency.value = Math.sqrt(300 * 3000);
      f.Q.value = Math.sqrt(300 * 3000) / (3000 - 300);
      g.connect(f);
      sortie = f;
    }
    if (position && son.spatial) {
      const p = contexte.createPanner();
      Object.assign(p, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.5, rolloffFactor: 1.2 });
      p.positionX.value = position.x;
      p.positionY.value = position.y;
      p.positionZ.value = position.z;
      g.connect(p);
      sortie = p;
    }
    source.connect(g);
    sortie.connect(vers);
    source.start();
    return { source, gain: g };
  };

  const montrerSousTitre = (texte) => {
    if (!sousTitre) return;
    sousTitre.hidden = !texte;
    sousTitre.textContent = texte ?? '';
  };

  const lecteur = {
    index,
    get coupe() {
      return st.coupe;
    },
    couper(v = true) {
      st.coupe = v;
      maitre.gain.setTargetAtTime(v ? 0 : st.volume, contexte.currentTime, 0.05);
      return v;
    },
    // le volume général (réglages), de 0 à 1
    volume(v) {
      st.volume = Math.max(0, Math.min(1, Number(v) || 0));
      if (!st.coupe) maitre.gain.setTargetAtTime(st.volume, contexte.currentTime, 0.05);
      return st.volume;
    },
    basculer() {
      return !lecteur.couper(!st.coupe);
    },
    // une voix (avec son sous-titre) : dans la file, jamais par-dessus une autre
    // le réglage « Voix » : toutes, essentielles ou aucune
    niveau(v) {
      if (['toutes', 'essentielles', 'aucune'].includes(v)) st.niveau = v;
      return st.niveau;
    },
    dire(son, options = {}) {
      if (!son) return false;
      const priorite = options.priorite ?? prioriteDe(son);
      if (!voixPermise(priorite, st.niveau)) return false;
      return file.ajouter({ son, ...options, priorite });
    },
    // pour les modules (croupier, bancs) : dire(url | { url, texte, duree, volume, priorite }, options). Rend une
    // promesse tenue au début de la lecture (null si la voix ne passe pas), qui a aussi pause() pour l'arrêter.
    direExterne(arg, options = {}) {
      const son = typeof arg === 'string' ? { url: arg, ...options } : { ...arg, ...options };
      let item = null;
      let demarrer = null;
      const debut = new Promise((ok) => {
        demarrer = ok;
      });
      const priorite = son.priorite ?? 'conservateur';
      if (son.url && voixPermise(priorite, st.niveau)) {
        item = { son: { texte: son.texte ?? null, volume: son.volume ?? 1, url: son.url, duree: son.duree ?? null }, priorite, demarrer };
        if (!file.ajouter(item)) item = null;
      }
      if (!item) demarrer(null);
      debut.pause = () => {
        if (!item) return;
        if (!file.retirer(item) && file.courante === item) {
          item.lecture?.source?.stop?.();
          file.finir();
        }
        demarrer(null);
      };
      return debut;
    },
    direCle(cle, options = {}) {
      const liste = index.get(cle);
      return liste ? lecteur.dire(liste[options.variante ?? 0] ?? liste[0], options) : false;
    },
    // un bruitage, tout de suite (pas : une variante tirée)
    effet(cle, variante = 0) {
      const liste = index.get(`effet:${cle}`);
      if (!liste || st.coupe) return null;
      return jouer(liste[variante % liste.length]);
    },
    // l'ambiance d'une salle : boucle, montée en 3 s et fondu croisé
    ambiance(cle) {
      const son = index.get(`ambiance:${cle}`)?.[0];
      // une zone sans ambiance (la galerie) garde celle d'où l'on vient
      if (cle === st.cleAmbiance || !son) return false;
      const t = contexte.currentTime;
      const ancienne = st.ambiance;
      if (ancienne) {
        ancienne.then((a) => {
          if (!a) return;
          a.gain.gain.setTargetAtTime(0, t, FONDU / 3);
          a.source.stop(t + FONDU * 2);
        });
      }
      st.cleAmbiance = cle;
      st.ambiance = jouer(son, { boucle: true, gain: 0, vers: busAmbiance }).then((a) => {
        a?.gain.gain.setTargetAtTime(son.volume ?? 0.25, contexte.currentTime, FONDU / 3);
        return a;
      });
      return true;
    },
    // à chaque image : l'oreille suit la caméra, la file des voix avance
    maj(camera) {
      const l = contexte.listener;
      if (camera && l?.positionX) {
        const e = camera.matrixWorld.elements;
        l.positionX.value = camera.position.x;
        l.positionY.value = camera.position.y;
        l.positionZ.value = camera.position.z;
        l.forwardX.value = -e[8];
        l.forwardY.value = -e[9];
        l.forwardZ.value = -e[10];
        l.upX.value = e[4];
        l.upY.value = e[5];
        l.upZ.value = e[6];
      }
      const v = file.suivante(horloge());
      if (v) {
        void jouer(v.son, { position: v.position ?? null }).then((lecture) => {
          v.lecture = lecture;
          // une voix sans durée connue (module) : celle du fichier décodé
          if (lecture && !v.son.duree && lecture.source?.buffer?.duration) v.fin = horloge() + lecture.source.buffer.duration;
          v.demarrer?.(lecture);
        });
        montrerSousTitre(v.son.texte);
        busAmbiance.gain.setTargetAtTime(BAISSE_VOIX, contexte.currentTime, 0.2);
      } else if (!file.occupee) {
        montrerSousTitre(null);
        busAmbiance.gain.setTargetAtTime(1, contexte.currentTime, 0.4);
      }
      return v;
    },
    get parle() {
      return file.occupee;
    },
  };
  return lecteur;
}

// Quand jouer quoi (bible sonore) : salle (première entrée, et son ambiance), réveil d'une œuvre (sa voix, placée,
// et le carillon), dix réveils, tous, lucioles, final, lampe, pas, premiers pas, relance, radio, chuchotements.
// des temps de repos : la radio toutes les 5 à 8 minutes, des chuchotements rares, la relance après 90 s sans réveil
export const REGLES = { pasMarche: 0.55, pasCourse: 0.9, premiersPas: 3, relance: 90, radio: [300, 480], chuchote: [45, 90], porteeChuchote: 6 };

export function creerDeclencheurs(lecteur, { alea = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n, regles = REGLES } = {}) {
  const st = { salles: new Set(), reveils: 0, pas: 0, variante: 0, marche: 0, premiersPas: false, sansReveil: 0, radio: 0, prochainChuchote: new Map(), lucioles: 0, temps: 0 };
  const radios = lecteur.index.get('radio') ?? [];
  const tirerRadio = creerTirage(radios.length, alea);
  const entre = ([a, b]) => a + alea(Math.max(1, b - a + 1));
  st.radio = entre(regles.radio);
  const chuchotements = lecteur.index.get('endormie') ?? [];
  return {
    // une salle : son ambiance (s'il y en a une), et la voix de la première entrée
    zone(id) {
      if (!id) return;
      lecteur.ambiance(id);
      if (!st.salles.has(id)) {
        st.salles.add(id);
        lecteur.direCle(`salle:${id}`);
      }
    },
    reveil(id, centre, trouvees = 0, total = 40) {
      st.sansReveil = 0;
      lecteur.effet('reveil');
      lecteur.direCle(`oeuvre:${id}`, centre ? { position: centre } : {});
      if (trouvees === 10) lecteur.direCle('evenement:dix-reveils');
      if (total && trouvees >= total) lecteur.direCle('evenement:tous-reveilles');
    },
    luciole() {
      lecteur.direCle('secret:luciole', { variante: st.lucioles++ % 2 });
    },
    final() {
      lecteur.direCle('evenement:final-1639');
    },
    lampe(allumee) {
      lecteur.effet(allumee ? 'lampe-allumer' : 'lampe-eteindre');
    },
    // d mètres parcourus dans l'image : un pas tous les 0,55 m (0,9 m en courant)
    marcher(d, course = false, dt = 0) {
      if (d <= 0) return;
      st.marche += dt;
      st.pas += d;
      if (st.pas >= (course ? regles.pasCourse : regles.pasMarche)) {
        st.pas = 0;
        lecteur.effet('pas', alea(4));
      }
      if (!st.premiersPas && st.marche >= regles.premiersPas) {
        st.premiersPas = true;
        lecteur.direCle('evenement:premiers-pas');
      }
    },
    // le temps qui passe : relance, radio, chuchotements des œuvres endormies proches ({ id, centre, distance })
    attendre(dt, proches = []) {
      st.temps += dt;
      st.sansReveil += dt;
      st.radio -= dt;
      if (st.sansReveil >= regles.relance && !lecteur.parle) {
        st.sansReveil = 0;
        lecteur.direCle('evenement:relance');
      }
      if (st.radio <= 0 && !lecteur.parle && radios.length) {
        st.radio = entre(regles.radio);
        lecteur.dire(radios[tirerRadio()]);
      }
      for (const o of proches) {
        if (o.distance > regles.porteeChuchote || !chuchotements.length) continue;
        const prochain = st.prochainChuchote.get(o.id) ?? 0;
        if (st.temps < prochain) continue;
        st.prochainChuchote.set(o.id, st.temps + entre(regles.chuchote));
        if (!lecteur.parle) lecteur.dire(chuchotements[choisirParId(o.id, chuchotements.length)], { position: o.centre });
      }
    },
  };
}
