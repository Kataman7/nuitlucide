// L'orbite du musée, sans WebGL : l'horloge du ciel vu de la baie d'observation.
// En 2046, le musée est une station sur orbite polaire. Elle garde sa baie tournée vers la Terre : vus de
// l'intérieur, le Soleil, les étoiles et la surface tournent ensemble autour de l'axe est-ouest (x), un tour
// par orbite. Le Soleil se lève au-dessus du limbe, au milieu de la vitre, toutes les cinq minutes.
// Repère du moteur : x vers l'est, y vers le haut, z vers le sud. La baie regarde le nord (−z).

const DEG = Math.PI / 180;
const TOUR = Math.PI * 2;

// un lever de soleil toutes les cinq minutes (l'orbite réelle dure 100 minutes : le temps est compressé)
export const PERIODE = 300;
// centre de la Terre : 14° sous l'horizon de la baie ; rayon apparent de 30° (orbite haute) : le limbe courbe
// traverse toute la vitre, la Terre en remplit le bas et le Soleil se lève à 16° au-dessus de l'horizon,
// visible depuis les bancs comme depuis le milieu de la salle (la vitre y monte jusqu'à 23°)
export const ELEVATION_TERRE = -14 * DEG;
export const RAYON_TERRE = 30 * DEG;
// la Terre tourne aussi sur elle-même : un tour pour six orbites, chaque passage montre d'autres régions
export const ORBITES_PAR_JOUR = 6;
// en mouvement réduit, le ciel reste figé juste après le lever, quand la lumière est la plus belle
export const PHASE_CALME = RAYON_TERRE + 6 * DEG;

// angle ramené dans ]−π, π]
export function angleNormalise(a) {
  const r = (((a + Math.PI) % TOUR) + TOUR) % TOUR;
  return r === 0 ? Math.PI : r - Math.PI;
}

const lisse = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// direction du centre de la Terre (vecteur unitaire, repère du moteur)
export function directionTerre(out = [0, 0, 0]) {
  out[0] = 0;
  out[1] = Math.sin(ELEVATION_TERRE);
  out[2] = -Math.cos(ELEVATION_TERRE);
  return out;
}

// direction du Soleil à la phase theta : à 0, il est caché pile derrière la Terre (minuit sous la station),
// puis il monte au-dessus du limbe (rotation autour de x)
export function directionSoleil(theta, out = [0, 0, 0]) {
  const y = Math.sin(ELEVATION_TERRE);
  const z = -Math.cos(ELEVATION_TERRE);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  out[0] = 0;
  out[1] = y * c - z * s;
  out[2] = y * s + z * c;
  return out;
}

// part visible du disque solaire : 0 derrière la Terre, 1 levé (le Soleil fait un demi-degré)
export function visibiliteSoleil(theta, rayon = RAYON_TERRE) {
  return lisse(rayon - 0.5 * DEG, rayon + 0.5 * DEG, Math.abs(angleNormalise(theta)));
}

// lueur du limbe au lever et au coucher : l'atmosphère s'allume en orange un peu avant et un peu après
export function lueurLever(theta, rayon = RAYON_TERRE, largeur = 7 * DEG) {
  const d = (Math.abs(angleNormalise(theta)) - rayon) / largeur;
  return Math.exp(-d * d);
}

// le Soleil entre-t-il par la vitre ? (nord, entre l'allège et le haut de la baie) : 0 à 1
export function soleilParLaBaie(theta, rayon = RAYON_TERRE) {
  const s = directionSoleil(theta);
  const elevation = Math.asin(s[1]);
  if (s[2] >= 0) return 0;
  return visibiliteSoleil(theta, rayon) * (1 - lisse(40 * DEG, 50 * DEG, elevation));
}

// l'horloge du ciel ; calme (prefers-reduced-motion) : rien ne tourne, phase figée juste après le lever
export function creerOrbite({ periode = PERIODE, theta = 0, calme = false } = {}) {
  const etat = {
    theta: calme ? PHASE_CALME : theta,
    // rotation de la Terre sur elle-même (radians)
    rotation: 0,
    soleil: [0, 0, 0],
    visible: 0,
    lueur: 0,
    parLaBaie: 0,
  };
  const omega = TOUR / periode;
  const calculer = () => {
    directionSoleil(etat.theta, etat.soleil);
    etat.visible = visibiliteSoleil(etat.theta);
    etat.lueur = lueurLever(etat.theta);
    etat.parLaBaie = soleilParLaBaie(etat.theta);
  };
  calculer();
  return {
    etat,
    periode,
    maj(dt) {
      if (!calme) {
        etat.theta = angleNormalise(etat.theta + omega * dt);
        etat.rotation = (etat.rotation + (omega * dt) / ORBITES_PAR_JOUR) % TOUR;
      }
      calculer();
      return etat;
    },
    // le premier passage dans la baie : le Soleil se lèvera dans `dans` secondes (le jury n'a que cinq minutes)
    recaler(dans = 8) {
      if (calme) return etat;
      etat.theta = angleNormalise(RAYON_TERRE - omega * dans);
      calculer();
      return etat;
    },
    // secondes avant le prochain lever
    avantLever() {
      const ecart = (((RAYON_TERRE - etat.theta) % TOUR) + TOUR) % TOUR;
      return ecart / omega;
    },
  };
}

// la Terre guérit à mesure que l'on réveille les réussites de l'Humanité : déjà en partie à l'arrivée
export function guerison(trouvees, total = 40) {
  if (!total) return 0.3;
  return 0.3 + 0.7 * Math.min(1, Math.max(0, trouvees / total));
}

// rapproche une valeur de sa cible sans saut (vitesse en unités par seconde)
export function rapprocher(actuel, cible, dt, vitesse = 0.05) {
  const pas = vitesse * dt;
  if (Math.abs(cible - actuel) <= pas) return cible;
  return actuel + Math.sign(cible - actuel) * pas;
}

// tirage sans Math.random : crypto.getRandomValues, un seul tampon réutilisé
export function aleaCrypto(crypto = globalThis.crypto) {
  const tampon = new Uint32Array(1);
  return () => {
    crypto.getRandomValues(tampon);
    return tampon[0] / 4294967296;
  };
}

// les événements de décor : rares, beaux, un à la fois
export const EVENEMENTS = {
  vaisseau: { duree: 36 },
  aurore: { duree: 70 },
};

// alea : fonction qui rend un nombre dans [0, 1[ ; attente : entre deux événements (s)
// propice(nom) : l'événement peut-il commencer maintenant ? (l'aurore attend que le pôle soit visible et dans la nuit)
// calme : pas de vaisseau qui traverse l'écran, l'aurore (un fondu lent) reste
export function creerEvenements({ alea, attente = [150, 400], calme = false, propice = () => true } = {}) {
  const tirerAttente = () => attente[0] + alea() * (attente[1] - attente[0]);
  const st = { avant: tirerAttente(), courant: null, prevu: null };
  const choisir = () => (calme || alea() < 0.5 ? 'aurore' : 'vaisseau');
  const commencer = (nom) => {
    st.courant = { nom, t: 0, duree: EVENEMENTS[nom].duree, progres: 0 };
    st.prevu = null;
    return st.courant;
  };
  return {
    get courant() {
      return st.courant;
    },
    get avant() {
      return st.avant;
    },
    maj(dt) {
      if (st.courant) {
        st.courant.t += dt;
        st.courant.progres = Math.min(1, st.courant.t / st.courant.duree);
        if (st.courant.t >= st.courant.duree) {
          st.courant = null;
          st.avant = tirerAttente();
        }
        return st.courant;
      }
      st.avant -= dt;
      if (st.avant > 0) return null;
      st.prevu ??= choisir();
      // un événement qui attend son moment ne bloque pas les autres longtemps : au bout de 60 s, on rechoisit
      if (propice(st.prevu)) return commencer(st.prevu);
      if (st.avant < -60) {
        st.prevu = null;
        st.avant = tirerAttente();
      }
      return null;
    },
    // pour les essais et la mise au point (?monde=aurore)
    declencher(nom) {
      if (!EVENEMENTS[nom]) return null;
      return commencer(nom);
    },
  };
}

// enveloppe d'un événement : montée, plateau, descente (0 à 1), sans à-coup
export function enveloppe(progres, montee = 0.2, descente = 0.25) {
  if (progres <= 0 || progres >= 1) return 0;
  return lisse(0, montee, progres) * (1 - lisse(1 - descente, 1, progres));
}
