// Le ciel de la station : dôme et étoiles, Soleil, Terre de 2046, atmosphère, et les événements rares
// (aurore polaire, cargo qui passe, station voisine). Tout se dessine « au fond » : le groupe suit la caméra,
// chaque sommet est poussé au plan lointain (z = w) et chaque matière lit la profondeur sans l'écrire.
// Résultat : le ciel ne coûte que les pixels vus par une ouverture (verrière du hall, vitre de la baie).
// Ordre de peinture (renderOrder) : dôme, étoiles, Soleil, station voisine, Terre, aurore, atmosphère, cargo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { directionTerre, enveloppe, ELEVATION_TERRE, RAYON_TERRE } from './orbite.js';

const DEG = Math.PI / 180;
export const DISTANCE_TERRE = 45;
export const RAYON_TERRE_M = DISTANCE_TERRE * Math.sin(RAYON_TERRE);
const DISTANCE_SOLEIL = 56;
const RAYON_ETOILES = 60;
const RAYON_DOME = 62;
export const ORDRE = { dome: 1000, etoiles: 1001, soleil: 1002, voisine: 1003, terre: 1004, aurore: 1005, atmosphere: 1006, cargo: 1007 };

// sommet « au fond » : position du monde, puis profondeur maximale
const AU_FOND = /* glsl */ `gl_Position.z = gl_Position.w;`;
// courbe exponentielle maison : elle garde la saturation de la Terre (l'AgX du musée la délaverait)
const SORTIE = /* glsl */ `
  gl_FragColor.rgb = 1.0 - exp(-gl_FragColor.rgb * 1.25);
  #include <colorspace_fragment>`;

// matière de fond : lit la profondeur (les murs cachent le ciel), ne l'écrit pas, sans brouillard
function matiereFond({ uniforms, vertexShader, fragmentShader, additive = false, side = THREE.FrontSide }) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: true,
    depthWrite: false,
    fog: false,
    side,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
}

function fond(objet, ordre, nom) {
  objet.renderOrder = ordre;
  objet.frustumCulled = false;
  objet.name = `monde:${nom}`;
  return objet;
}

// générateur pseudo-aléatoire déterministe (mulberry32) : mêmes étoiles à chaque visite, sans Math.random
export function graine(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// plan de la Voie lactée (normale du plan galactique, dans le repère du ciel)
export const GALAXIE = new THREE.Vector3(0.32, 0.62, 0.72).normalize();

// les étoiles : directions, tailles (en pixels) et couleurs ; 40 % se serrent le long de la Voie lactée
export function tirerEtoiles(nombre = 2400, n = 7) {
  const hasard = graine(n);
  const positions = new Float32Array(nombre * 3);
  const tailles = new Float32Array(nombre);
  const couleurs = new Float32Array(nombre * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < nombre; i++) {
    const z = 2 * hasard() - 1;
    const phi = 2 * Math.PI * hasard();
    const r = Math.sqrt(1 - z * z);
    v.set(r * Math.cos(phi), z, r * Math.sin(phi));
    if (hasard() < 0.4) {
      // ramène l'étoile près du plan galactique
      const h = v.dot(GALAXIE);
      v.addScaledVector(GALAXIE, -h * (1 - 0.12 * hasard())).normalize();
    }
    positions.set([v.x * RAYON_ETOILES, v.y * RAYON_ETOILES, v.z * RAYON_ETOILES], i * 3);
    // beaucoup d'étoiles faibles, quelques brillantes
    const eclat = hasard() ** 5;
    tailles[i] = 1.1 + eclat * 3.4;
    // température : rouge orangé, blanc, bleu pâle
    const t = hasard();
    const c = t < 0.15 ? [1, 0.78, 0.58] : t < 0.75 ? [1, 0.97, 0.92] : [0.78, 0.86, 1];
    const k = 0.35 + eclat * 1.6;
    couleurs.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  }
  return { positions, tailles, couleurs };
}

// ------------------------------------------------------------------ dôme et étoiles
function creerDome() {
  const uniforms = { uCarte: { value: null }, uAvecCarte: { value: 0 }, uRetourne: { value: 0 }, uEblouissement: { value: 0 }, uGalaxie: { value: GALAXIE.clone() } };
  const m = matiereFond({
    side: THREE.BackSide,
    uniforms,
    vertexShader: /* glsl */ `varying vec3 vDir; varying vec2 vUv;
      void main() { vDir = normalize(position); vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform sampler2D uCarte; uniform float uAvecCarte, uRetourne, uEblouissement; uniform vec3 uGalaxie;
      varying vec3 vDir; varying vec2 vUv;
      void main() {
        vec3 c;
        if (uAvecCarte > 0.5) c = texture2D(uCarte, vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, uRetourne))).rgb;
        else {
          float h = dot(vDir, uGalaxie);
          float bande = exp(-h * h / 0.03) * (0.75 + 0.25 * sin(dot(vDir, vec3(11.0, 7.0, 13.0))));
          c = vec3(0.004, 0.005, 0.009) + bande * vec3(0.028, 0.027, 0.034);
        }
        gl_FragColor = vec4(c * (1.0 - 0.55 * uEblouissement), 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(new THREE.SphereGeometry(RAYON_DOME, 32, 16), m), ORDRE.dome, 'dome');
}

function creerEtoiles(nombre) {
  const { positions, tailles, couleurs } = tirerEtoiles(nombre);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('aTaille', new THREE.BufferAttribute(tailles, 1));
  g.setAttribute('aCouleur', new THREE.BufferAttribute(couleurs, 3));
  const m = matiereFond({
    additive: true,
    uniforms: { uEclat: { value: 1 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `attribute float aTaille; attribute vec3 aCouleur; uniform float uEclat, uPixel; varying vec3 vC;
      void main() { vC = aCouleur * uEclat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} gl_PointSize = aTaille * uPixel; }`,
    // pas de scintillement : dans l'espace, les étoiles ne clignotent pas
    fragmentShader: /* glsl */ `varying vec3 vC;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float a = max(0.0, 1.0 - dot(q, q)); gl_FragColor = vec4(vC * a * a, 1.0); ${SORTIE} }`,
  });
  return fond(new THREE.Points(g, m), ORDRE.etoiles, 'etoiles');
}

// ------------------------------------------------------------------ le Soleil (un disque et son halo, sans reflets d'objectif)
function creerSoleil() {
  const m = matiereFond({
    additive: true,
    uniforms: { uForce: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform float uForce; varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float disque = 1.0 - smoothstep(0.034, 0.042, r);
        float bord = 1.0 - r;
        float halo = (exp(-r * 10.0) * 0.9 + exp(-r * 4.0) * 0.08) * bord * bord;
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.9) * (disque * 22.0 + halo * 3.0) * uForce * step(r, 1.0), 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(new THREE.PlaneGeometry(16, 16), m), ORDRE.soleil, 'soleil');
}

// ------------------------------------------------------------------ la Terre de 2046
// régions des grands feux (latitude, longitude en degrés, rayon en degrés) : la forêt boréale, l'Amazonie,
// l'Australie, le pourtour méditerranéen, la Californie ; les cicatrices se referment avec la guérison
export const CICATRICES = [
  [58, -112, 14],
  [62, 105, 18],
  [-8, -60, 11],
  [-30, 146, 10],
  [40, 16, 9],
  [38, -121, 6],
];

const BRUIT = /* glsl */ `
  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float bruit(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * bruit(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
`;

// un point de la sphère (repère de la géométrie three : longitude 0 vers +x, 90° E vers −z, nord vers +y)
export function versSphere(lat, lon, out = new THREE.Vector3()) {
  const la = lat * DEG;
  const lo = lon * DEG;
  return out.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
}

// orientation de départ : à la phase 0, la station survole (lat0, lon0) de nuit en filant vers le pôle Nord.
// Avec ces valeurs, le premier lever montre l'Europe à l'aube, puis le Sahel et sa muraille verte en plein jour.
export function orientationTerre(lat0 = 30, lon0 = -165) {
  const face = new THREE.Vector3(...directionTerre()).negate();
  const pole = face.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -(90 - lat0) * DEG);
  const local = (a, b) => {
    const c = new THREE.Vector3().crossVectors(a, b);
    return new THREE.Matrix4().makeBasis(a, new THREE.Vector3().crossVectors(c, a).normalize(), c.normalize());
  };
  const pointLocal = versSphere(lat0, lon0);
  const versMonde = local(pole.normalize(), face);
  const depuisLocal = local(new THREE.Vector3(0, 1, 0), pointLocal).invert();
  return new THREE.Quaternion().setFromRotationMatrix(versMonde.multiply(depuisLocal));
}

function creerTerre() {
  const uniforms = {
    uJour: { value: null },
    uMasques: { value: null },
    uAvecTextures: { value: 0 },
    // les textures KTX2 ne sont pas retournées (flipY = false)
    uRetourne: { value: 0 },
    uCicatricesTexture: { value: 0 },
    uNuagesTexture: { value: 0 },
    uSoleil: { value: new THREE.Vector3(0, 0, -1) },
    uGuerison: { value: 0.3 },
    uTemps: { value: 0 },
    uCicatrices: { value: CICATRICES.map(([la, lo, r]) => new THREE.Vector4(...versSphere(la, lo).toArray(), Math.cos(r * DEG))) },
  };
  const m = matiereFond({
    uniforms,
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vLocal; varying vec2 vUv; varying vec3 vVue;
      void main() {
        vLocal = normal; vUv = uv;
        vec4 pm = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vVue = normalize(cameraPosition - pm.xyz);
        gl_Position = projectionMatrix * viewMatrix * pm; ${AU_FOND}
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D uJour, uMasques; uniform float uAvecTextures, uRetourne, uCicatricesTexture, uNuagesTexture, uGuerison, uTemps;
      uniform vec3 uSoleil; uniform vec4 uCicatrices[${CICATRICES.length}];
      varying vec3 vN; varying vec3 vLocal; varying vec2 vUv; varying vec3 vVue;
      ${BRUIT}
      void main() {
        vec3 n = normalize(vN);
        vec3 p = normalize(vLocal);
        float l = dot(n, uSoleil);
        vec3 albedo; float lumieres, nuages, cicatrice = 0.0, terre;
        // deux variantes compilées : la Terre réelle (textures), ou le repli procédural (TERRE_PROCEDURALE) si
        // les cartes manquent ; le pilote ne compile ainsi que le code qui sert
        #ifndef TERRE_PROCEDURALE
        {
          vec2 uv = vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, uRetourne));
          albedo = texture2D(uJour, uv).rgb;
          vec4 mq = texture2D(uMasques, uv);
          // A = terre ferme (pas l'eau : un alpha prémultiplié par le navigateur effacerait les villes)
          // R = lumières de nuit, seuillées : on ne garde que les villes, pas le voile des continents
          lumieres = smoothstep(0.24, 0.85, mq.r); terre = mq.a; cicatrice = mq.b * uCicatricesTexture;
          // sans carte des nuages : des bandes étirées d'est en ouest, comme les vrais systèmes nuageux
          nuages = uNuagesTexture > 0.5 ? texture2D(uMasques, uv + vec2(uTemps * 0.0004, 0.0)).g : smoothstep(0.6, 0.86, fbm(p * vec3(6.0, 15.0, 6.0) + vec3(uTemps * 0.004, 0.0, 0.0))) * 0.7;
        }
        #else
        {
          // repli procédural, en attendant les textures : continents, banquise, déserts, forêts
          float f = fbm(p * 1.7 + 3.1);
          terre = smoothstep(0.5, 0.53, f);
          float lat = abs(p.y);
          // chaque bruit n'est calculé que là où il sert : sols sur la terre ferme, villes côté nuit
          vec3 sol = vec3(0.0);
          if (terre > 0.0) {
            sol = mix(vec3(0.07, 0.14, 0.04), vec3(0.42, 0.32, 0.18), smoothstep(0.55, 0.62, fbm(p * 4.0 + 7.0)) * (1.0 - smoothstep(0.45, 0.6, lat)));
            sol = mix(sol, vec3(0.62, 0.66, 0.7), smoothstep(0.88, 0.93, lat));
          }
          vec3 mer = mix(vec3(0.004, 0.018, 0.06), vec3(0.01, 0.05, 0.1), smoothstep(0.45, 0.5, f));
          albedo = mix(mer, sol, terre);
          albedo = mix(albedo, vec3(0.85, 0.9, 0.95), smoothstep(0.93, 0.96, lat));
          lumieres = 0.0;
          if (terre > 0.0 && l < 0.04) lumieres = terre * smoothstep(0.62, 0.7, fbm(p * 9.0 + 4.0)) * smoothstep(0.7, 0.78, fbm(p * 90.0)) * (1.0 - smoothstep(0.8, 0.9, lat));
          nuages = smoothstep(0.56, 0.8, fbm(p * 5.5 + vec3(uTemps * 0.004, 0.0, 0.0))) * 0.85;
        }
        #endif
        // les cicatrices des grands feux, qui se referment : la forêt repousse depuis leurs bords
        float zone = 0.0;
        for (int i = 0; i < ${CICATRICES.length}; i++) {
          vec4 c = uCicatrices[i];
          zone = max(zone, smoothstep(c.w, mix(c.w, 1.0, 0.5), dot(p, c.xyz)));
        }
        float motif = zone > 0.0 ? fbm(p * 22.0) : 0.0;
        float seuil = mix(0.42, 0.86, uGuerison);
        float brule = max(cicatrice * (1.0 - uGuerison * 0.7), zone * smoothstep(seuil, seuil + 0.04, motif)) * terre;
        float repousse = zone * smoothstep(seuil - 0.14, seuil, motif) * (1.0 - brule) * terre;
        // brûlis brun-gris, lisible de loin ; la forêt jeune, plus claire que l'ancienne
        albedo = mix(albedo, vec3(0.27, 0.19, 0.13), brule * 0.85);
        albedo = mix(albedo, vec3(0.2, 0.38, 0.1), repousse * 0.6);
        // la Grande Muraille verte, sous le Sahara (12 à 17° N, de Dakar à Djibouti) : elle verdit avec la guérison
        float lon = degrees(atan(-p.z, p.x)); float latd = degrees(asin(clamp(p.y, -1.0, 1.0)));
        float sahel = smoothstep(10.0, 13.0, latd) * (1.0 - smoothstep(16.0, 19.0, latd)) * smoothstep(-18.0, -14.0, lon) * (1.0 - smoothstep(40.0, 44.0, lon));
        albedo = mix(albedo, vec3(0.24, 0.34, 0.12), sahel * terre * uGuerison * 0.55);
        // lumière : rasante et orangée au terminateur
        vec3 teinte = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.98, 0.95), smoothstep(0.0, 0.3, l));
        float d = max(l, 0.0);
        // la Blue Marble est déjà claire : moins d'exposition qu'avec la Terre procédurale
        vec3 c = albedo * d * teinte * mix(2.4, 1.75, uAvecTextures);
        c = mix(c, vec3(0.95) * d * teinte * 2.6, nuages * 0.85);
        // reflet du Soleil sur l'eau
        vec3 hv = normalize(uSoleil + vVue);
        c += pow(max(dot(n, hv), 0.0), 320.0) * (1.0 - terre) * (1.0 - nuages) * step(0.0, l) * vec3(1.0, 0.88, 0.7) * 0.55;
        // les lumières des villes, la nuit : sobres, chaudes et fines
        float nuit = 1.0 - smoothstep(-0.12, 0.04, l);
        c += vec3(1.0, 0.76, 0.45) * lumieres * nuit * (1.0 - nuages * 0.75) * 0.75;
        // voile bleu au bord du disque, côté jour
        float fres = pow(1.0 - max(dot(n, vVue), 0.0), 3.0);
        c = mix(c, vec3(0.3, 0.52, 1.0) * clamp(l + 0.25, 0.0, 1.0) * 1.3, fres * 0.65);
        gl_FragColor = vec4(c, 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(new THREE.SphereGeometry(RAYON_TERRE_M, 96, 64), m), ORDRE.terre, 'terre');
}

// l'atmosphère : la fine ligne bleue du limbe, orange au lever (calcul analytique du rayon le plus proche)
function creerAtmosphere() {
  const uniforms = {
    uCentre: { value: new THREE.Vector3() },
    uRayon: { value: RAYON_TERRE_M },
    uEpaisseur: { value: RAYON_TERRE_M * 0.028 },
    uSoleil: { value: new THREE.Vector3(0, 0, -1) },
    uLueur: { value: 0 },
  };
  const m = matiereFond({
    additive: true,
    uniforms,
    vertexShader: /* glsl */ `varying vec3 vMonde; void main() { vec4 pm = modelMatrix * vec4(position, 1.0); vMonde = pm.xyz; gl_Position = projectionMatrix * viewMatrix * pm; ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform vec3 uCentre, uSoleil; uniform float uRayon, uEpaisseur, uLueur; varying vec3 vMonde;
      void main() {
        vec3 d = normalize(vMonde - cameraPosition);
        vec3 C = uCentre - cameraPosition;
        float tca = dot(C, d);
        float b = sqrt(max(dot(C, C) - tca * tca, 0.0));
        vec3 nT = normalize(d * tca - C);
        float h = (b - uRayon) / uEpaisseur;
        float densite = h >= 0.0 ? exp(-h * 3.2) : exp(h * 9.0) * 0.7;
        densite *= 1.0 - smoothstep(0.8, 1.0, h);
        float l = dot(nT, uSoleil);
        vec3 bleu = vec3(0.26, 0.5, 1.0) * smoothstep(-0.18, 0.35, l);
        vec3 orange = vec3(1.0, 0.4, 0.12) * exp(-(l * l) / 0.02);
        float face = pow(max(dot(d, uSoleil), 0.0), 10.0);
        vec3 c = (bleu * 1.3 + orange * (0.6 + 2.6 * uLueur)) * densite * (1.0 + face * 3.0);
        gl_FragColor = vec4(c, 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(new THREE.SphereGeometry(RAYON_TERRE_M * 1.03, 64, 48), m), ORDRE.atmosphere, 'atmosphere');
}

// l'aurore : deux ovales de rideaux au-dessus des pôles (latitude 70°), visibles côté nuit seulement
function geometrieAurore(r) {
  const ovale = (signe) => {
    const lat = 70 * DEG;
    const bas = r * Math.cos(lat);
    const g = new THREE.CylinderGeometry(bas * 1.06, bas, r * Math.sin(lat) * 0.06, 96, 1, true);
    g.translate(0, r * Math.sin(lat) * 1.03, 0);
    if (signe < 0) g.rotateX(Math.PI);
    return g;
  };
  return mergeGeometries([ovale(1), ovale(-1)]);
}

function creerAurore() {
  const m = matiereFond({
    additive: true,
    side: THREE.DoubleSide,
    uniforms: { uForce: { value: 0 }, uTemps: { value: 0 }, uSoleil: { value: new THREE.Vector3(0, 0, -1) } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN;
      void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normalize(position)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform float uForce, uTemps; uniform vec3 uSoleil; varying vec2 vUv; varying vec3 vN;
      void main() {
        float x = vUv.x * 40.0;
        float rideau = 0.55 + 0.45 * sin(x + sin(x * 0.37 + uTemps * 0.21) * 2.4 + uTemps * 0.13);
        rideau *= 0.6 + 0.4 * sin(x * 3.1 - uTemps * 0.4);
        float haut = vUv.y;
        vec3 c = mix(vec3(0.5, 0.89, 0.71), vec3(0.75, 0.32, 0.36), smoothstep(0.55, 1.0, haut));
        float nuit = 1.0 - smoothstep(-0.1, 0.15, dot(vN, uSoleil));
        gl_FragColor = vec4(c * rideau * (1.0 - haut) * nuit * uForce * 0.9, 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(geometrieAurore(RAYON_TERRE_M), m), ORDRE.aurore, 'aurore');
}

// la station voisine : un anneau qui tourne pour sa gravité, ses hublots allumés côté nuit
function creerVoisine() {
  const anneau = new THREE.TorusGeometry(1.8, 0.2, 8, 40);
  const moyeu = new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12).rotateX(Math.PI / 2);
  const rayons = [0, 1, 2, 3].map((k) => new THREE.BoxGeometry(3.4, 0.07, 0.07).rotateZ((k * Math.PI) / 4));
  const g = mergeGeometries([anneau, moyeu, ...rayons].map((x) => x.toNonIndexed()));
  const m = matiereFond({
    uniforms: { uSoleil: { value: new THREE.Vector3(0, 0, -1) } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec2 vUv;
      void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform vec3 uSoleil; varying vec3 vN; varying vec2 vUv;
      void main() {
        float d = max(dot(normalize(vN), uSoleil), 0.0);
        float hublots = step(0.82, fract(vUv.x * 48.0)) * step(0.35, abs(vUv.y - 0.5)) * (1.0 - step(0.45, abs(vUv.y - 0.5)));
        vec3 c = vec3(0.55, 0.53, 0.5) * (0.04 + d * 1.6) + vec3(1.0, 0.8, 0.52) * hublots * 0.9;
        gl_FragColor = vec4(c, 1.0);
        ${SORTIE}
      }`,
  });
  return fond(new THREE.Mesh(g, m), ORDRE.voisine, 'voisine');
}

// le cargo : une silhouette sombre bordée de soleil, un feu blanc qui bat lentement (une fois par seconde)
function creerCargo() {
  const m = matiereFond({
    uniforms: { uForce: { value: 0 }, uTemps: { value: 0 }, uJour: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${AU_FOND} }`,
    fragmentShader: /* glsl */ `uniform float uForce, uTemps, uJour; varying vec2 vUv;
      void main() {
        vec2 q = (vUv - 0.5) * vec2(2.0, 6.0);
        float coque = 1.0 - smoothstep(0.92, 1.0, length(q * vec2(1.0, 1.6)));
        float ailes = (1.0 - smoothstep(0.03, 0.06, abs(q.y + 0.2))) * (1.0 - smoothstep(0.35, 0.4, abs(q.x + 0.1)));
        float forme = max(coque, ailes);
        float bord = smoothstep(0.0, 0.6, q.y) * coque;
        float feu = (1.0 - smoothstep(0.0, 0.06, length(q - vec2(-0.85, 0.0)))) * step(0.75, fract(uTemps));
        vec3 c = vec3(0.05, 0.055, 0.065) + vec3(1.0, 0.9, 0.75) * bord * uJour * 0.9 + vec3(1.0) * feu * 5.0;
        if (forme + feu < 0.01) discard;
        gl_FragColor = vec4(c, 1.0) * uForce;
        ${SORTIE}
      }`,
  });
  m.transparent = false;
  return fond(new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.45), m), ORDRE.cargo, 'cargo');
}

// ------------------------------------------------------------------ l'ensemble
// cap : rotation du ciel autour de la verticale, pour que la Terre soit derrière la vitre (0 : vitre au nord)
export function creerCiel({ etoiles = 2400, voisine: direction = { azimut: 34, elevation: 26 }, cap = 0 } = {}) {
  const groupe = new THREE.Group();
  groupe.name = 'monde:ciel';
  groupe.rotation.y = cap;
  const Y = new THREE.Vector3(0, 1, 0);
  const inverseCap = new THREE.Quaternion().setFromAxisAngle(Y, -cap);
  // le ciel tourne avec l'orbite : dôme et étoiles
  const pivotCiel = new THREE.Group();
  groupe.add(pivotCiel);
  const dome = creerDome();
  const pointsEtoiles = creerEtoiles(etoiles);
  pivotCiel.add(dome, pointsEtoiles);
  const soleil = creerSoleil();
  groupe.add(soleil);
  // la Terre : pivot de l'orbite (x), orientation de départ, puis rotation propre autour de l'axe des pôles
  const centreTerre = new THREE.Vector3(...directionTerre()).multiplyScalar(DISTANCE_TERRE);
  const pivotTerre = new THREE.Group();
  pivotTerre.position.copy(centreTerre);
  const axe = new THREE.Group();
  axe.quaternion.copy(orientationTerre());
  const terre = creerTerre();
  const aurore = creerAurore();
  terre.add(aurore);
  axe.add(terre);
  pivotTerre.add(axe);
  const atmosphere = creerAtmosphere();
  atmosphere.position.copy(centreTerre);
  groupe.add(pivotTerre, atmosphere);
  // la station voisine, à poste fixe par rapport à la nôtre
  const voisine = creerVoisine();
  const az = direction.azimut * DEG;
  const el = direction.elevation * DEG;
  voisine.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(50);
  voisine.lookAt(0, 0, 0);
  groupe.add(voisine);
  // visible à la création : son programme est compilé avec le reste ; maj le cache aussitôt
  const cargo = creerCargo();
  groupe.add(cargo);

  const ut = terre.material.uniforms;
  const ua = atmosphere.material.uniforms;
  const uAurore = aurore.material.uniforms;
  const uCargo = cargo.material.uniforms;
  const uVoisine = voisine.material.uniforms;
  const uDome = dome.material.uniforms;
  const centreMonde = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const versCamera = new THREE.Vector3();
  const soleilMonde = new THREE.Vector3();
  const soleilLocal = new THREE.Vector3();
  const centreTerreMonde = centreTerre.clone().applyAxisAngle(Y, cap);
  // chauffe : nombre d'images où tout est tracé (Terre, aurore, cargo), pour que le pilote compile ses variantes
  // de shaders dès le montage, et non au premier regard vers la Terre
  const etat = { terreVisible: true, guerison: 0.3, chauffe: 0 };

  return {
    groupe,
    terre,
    atmosphere,
    aurore,
    cargo,
    voisine,
    soleil,
    etoiles: pointsEtoiles,
    dome,
    etat,
    // pôle visible de nuit, vu de la baie ? (l'aurore attend ce moment)
    poleVisibleDeNuit() {
      for (const signe of [1, -1]) {
        pole.set(0, signe, 0).applyQuaternion(terre.quaternion).applyQuaternion(axe.quaternion).applyQuaternion(pivotTerre.quaternion);
        // tourné vers la station (vers −direction de la Terre) et du côté nuit
        if (-pole.dot(versCamera.copy(centreTerre).normalize()) > 0.25 && pole.dot(soleilLocal) < 0.05) return true;
      }
      return false;
    },
    // une image : orbite (etat de creerOrbite), caméra, événement courant, temps (s)
    maj(orbite, camera, evenement = null, temps = 0) {
      groupe.position.copy(camera.position);
      pivotCiel.rotation.x = orbite.theta;
      pivotTerre.rotation.x = orbite.theta;
      terre.rotation.y = orbite.rotation;
      soleilLocal.fromArray(orbite.soleil);
      soleilMonde.copy(soleilLocal).applyAxisAngle(Y, cap);
      soleil.position.copy(soleilLocal).multiplyScalar(DISTANCE_SOLEIL);
      soleil.quaternion.copy(inverseCap).multiply(camera.quaternion);
      uDome.uEblouissement.value = orbite.visible * (soleilLocal.z < 0 ? 1 : 0.4);
      pointsEtoiles.material.uniforms.uEclat.value = 1 - 0.5 * uDome.uEblouissement.value;
      ut.uSoleil.value.copy(soleilMonde);
      ut.uGuerison.value = etat.guerison;
      ut.uTemps.value = temps;
      ua.uSoleil.value.copy(soleilMonde);
      ua.uLueur.value = orbite.lueur;
      centreMonde.copy(centreTerreMonde).add(groupe.position);
      ua.uCentre.value.copy(centreMonde);
      uVoisine.uSoleil.value.copy(soleilMonde);
      voisine.rotateZ(0.0015);
      const chauffe = etat.chauffe > 0;
      if (chauffe) etat.chauffe--;
      // la Terre et son atmosphère ne se dessinent que si la baie est en vue
      pivotTerre.visible = etat.terreVisible || chauffe;
      atmosphere.visible = pivotTerre.visible;
      // événements
      const nom = evenement?.nom;
      const force = evenement ? enveloppe(evenement.progres) : 0;
      aurore.visible = (nom === 'aurore' && etat.terreVisible) || chauffe;
      uAurore.uForce.value = nom === 'aurore' ? force : 0;
      uAurore.uTemps.value = temps;
      uAurore.uSoleil.value.copy(soleilMonde);
      cargo.visible = nom === 'vaisseau' || chauffe;
      uCargo.uForce.value = 0;
      if (nom === 'vaisseau') {
        // de l'ouest vers l'est, au-dessus du limbe, en légère courbe
        const p = evenement.progres;
        const az = (-38 + 76 * p) * DEG;
        const el = (RAYON_TERRE + ELEVATION_TERRE) / DEG + 6 - 3 * p;
        cargo.position.set(Math.sin(az) * Math.cos(el * DEG), Math.sin(el * DEG), -Math.cos(az) * Math.cos(el * DEG)).multiplyScalar(38);
        cargo.quaternion.copy(inverseCap).multiply(camera.quaternion);
        uCargo.uForce.value = Math.min(1, force * 3);
        uCargo.uTemps.value = temps;
        uCargo.uJour.value = orbite.visible;
      }
      return groupe;
    },
    // les textures de l'atelier (KTX2) : la Terre de 2046, ses masques, le panorama du ciel
    textures({ jour = null, masques = null, ciel = null, retourne = false, cicatrices = false, nuages = false } = {}) {
      if (jour && masques) {
        ut.uJour.value = jour;
        ut.uMasques.value = masques;
        ut.uAvecTextures.value = 1;
        ut.uRetourne.value = retourne ? 1 : 0;
        ut.uCicatricesTexture.value = cicatrices ? 1 : 0;
        ut.uNuagesTexture.value = nuages ? 1 : 0;
      }
      if (ciel) {
        uDome.uCarte.value = ciel;
        uDome.uAvecCarte.value = 1;
        uDome.uRetourne.value = retourne ? 1 : 0;
      }
    },
    // les cartes de la Terre manquent : la variante procédurale (une compilation de plus, rare)
    procedural() {
      if (terre.material.defines?.TERRE_PROCEDURALE !== undefined) return false;
      terre.material.defines = { ...terre.material.defines, TERRE_PROCEDURALE: '' };
      terre.material.needsUpdate = true;
      ut.uAvecTextures.value = 0;
      return true;
    },
    // taille des points selon la densité de pixels du rendu
    pixels(ratio) {
      pointsEtoiles.material.uniforms.uPixel.value = ratio;
    },
    jeter() {
      groupe.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    },
  };
}
