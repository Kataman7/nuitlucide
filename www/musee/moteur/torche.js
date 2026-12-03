// La lampe torche, sans aucune lumière three : des uniformes partagés par toutes les matières.
//   uTorche     : position (xyz) et cosinus du bord du cône (w)
//   uTorcheDir  : direction (xyz) et cosinus du cœur du cône (w)
//   uTorcheLum  : couleur × force (rgb) et portée en mètres (w)
//   uAutres, uAutresDir, uAutresN : les lampes des autres visiteurs (multijoueur, 4 au plus, rien quand il n'y en a pas)
// Dans chaque matière (onBeforeCompile) : la tache de la lampe par pixel, et hors du faisceau « l'oubli » :
// désaturation, voile bleuté, grain, et une texture lue à un niveau de mip plus élevé (le flou ne coûte rien).
// Une œuvre réveillée (uEveil = 1) garde sa couleur même dans le noir.
import * as THREE from 'three';

export const CONE_EXT = THREE.MathUtils.degToRad(19);
export const CONE_INT = THREE.MathUtils.degToRad(9);
export const PORTEE = 11;
export const AUTRES_MAX = 4;

// valeurs de la direction artistique : lampe #FFD49A, lune #8DA2C8 très faible, voile #121826
export function creerTorche({ couleur = 0xffd49a, force = 4, ambiance = 0x8da2c8, lune = 0.17, voile = 0x121826 } = {}) {
  const uniforms = {
    uTorche: { value: new THREE.Vector4(0, 1.6, 0, Math.cos(CONE_EXT)) },
    uTorcheDir: { value: new THREE.Vector4(0, 0, -1, Math.cos(CONE_INT)) },
    uTorcheLum: { value: new THREE.Vector4(1, 1, 1, PORTEE) },
    uAmbiance: { value: new THREE.Color(ambiance).multiplyScalar(lune) },
    // flaque de lune : centre (x, z) et demi-étendue (x, z) de la verrière
    uLune: { value: new THREE.Vector4(0, 0.5, 4, 5.5) },
    uVoile: { value: new THREE.Color(voile) },
    uTemps: { value: 0 },
    // lampes des autres : position (xyz) et force (w) ; direction (xyz)
    uAutres: { value: Array.from({ length: AUTRES_MAX }, () => new THREE.Vector4()) },
    uAutresDir: { value: Array.from({ length: AUTRES_MAX }, () => new THREE.Vector4(0, 0, -1, 0)) },
    uAutresN: { value: 0 },
    // leur couleur ne dépend pas de ma lampe (éteinte, je vois encore la leur)
    uAutresLum: { value: new THREE.Color(couleur).multiplyScalar(force) },
  };
  const teinte = new THREE.Color(couleur);
  const st = { force, allumee: true, niveau: 1, facteur: 1 };
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3(0, 0, -1);
  const zero = { value: 0 };
  const majLum = () => {
    const k = st.force * st.niveau * st.facteur;
    uniforms.uTorcheLum.value.set(teinte.r * k, teinte.g * k, teinte.b * k, PORTEE);
  };
  majLum();
  return {
    uniforms,
    zero,
    pos,
    dir,
    get allumee() {
      return st.allumee;
    },
    basculer(v = !st.allumee) {
      st.allumee = v;
      return v;
    },
    // multiplicateur de la force (allumage qui vacille)
    get facteur() {
      return st.facteur;
    },
    set facteur(k) {
      st.facteur = k;
    },
    // la lampe suit le regard avec un léger lissage (0,18 par image à 60 i/s, quelle que soit la cadence) ; k = 0 : sans lissage
    suivre(position, direction, dt, k = 11.9) {
      pos.copy(position);
      const a = k > 0 ? 1 - Math.exp(-k * dt) : 1;
      dir.lerp(direction, a).normalize();
      const cible = st.allumee ? 1 : 0;
      st.niveau += (cible - st.niveau) * Math.min(1, dt * 10);
      uniforms.uTorche.value.set(pos.x, pos.y, pos.z, Math.cos(CONE_EXT));
      uniforms.uTorcheDir.value.set(dir.x, dir.y, dir.z, Math.cos(CONE_INT));
      majLum();
    },
    // les lampes des autres visiteurs : au plus AUTRES_MAX { x, y, z, dx, dy, dz, force }, les plus proches d'abord
    autres: {
      definir(liste = []) {
        const n = Math.min(AUTRES_MAX, Array.isArray(liste) ? liste.length : 0);
        for (let i = 0; i < n; i++) {
          const t = liste[i];
          uniforms.uAutres.value[i].set(t.x, t.y, t.z, Number.isFinite(t.force) ? t.force : 1);
          uniforms.uAutresDir.value[i].set(t.dx, t.dy, t.dz, 0);
        }
        uniforms.uAutresN.value = n;
        return n;
      },
      get nombre() {
        return uniforms.uAutresN.value;
      },
    },
    // part de la lampe reçue par une sphère (centre, rayon) : 0 hors du cône ou trop loin, 1 au cœur
    eclairage(centre, rayon = 0.4) {
      if (st.niveau * st.facteur < 0.5) return 0;
      return eclairageSphere(pos, dir, centre, rayon);
    },
  };
}

// allumage de la lampe à l'entrée : noir, deux hésitations, puis la pleine lumière (t en secondes)
const VACILLE = [
  [0.35, 0],
  [0.45, 0.55],
  [0.6, 0.08],
  [0.75, 0.8],
  [0.85, 0.25],
];
export function allumage(t, calme = false) {
  if (calme) return Math.min(1, Math.max(0, t / 0.6));
  for (const [fin, k] of VACILLE) if (t < fin) return k;
  return Math.min(1, 0.6 + (t - 0.85) * 1.6);
}

// fonction pure : part du faisceau (cône de bord CONE_EXT) reçue par une sphère
export function eclairageSphere(pos, dir, centre, rayon = 0.4, portee = PORTEE) {
  const dx = centre.x - pos.x;
  const dy = centre.y - pos.y;
  const dz = centre.z - pos.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > portee || d < 1e-6) return 0;
  const cos = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
  const angle = Math.acos(Math.min(1, Math.max(-1, cos)));
  const marge = Math.atan(rayon / d);
  if (angle - marge > CONE_EXT) return 0;
  const cone = 1 - THREE.MathUtils.smoothstep(angle - marge, CONE_INT, CONE_EXT);
  return cone * (1 - THREE.MathUtils.smoothstep(d, portee * 0.7, portee));
}

const DECL_VERT = /* glsl */ `
varying vec3 vPosM;
varying vec3 vNorM;
`;
const CALC_VERT = /* glsl */ `
{
  vec4 pmT = vec4( transformed, 1.0 );
  vec3 nmT = objectNormal;
  #ifdef USE_INSTANCING
    pmT = instanceMatrix * pmT;
    nmT = mat3( instanceMatrix ) * nmT;
  #endif
  vPosM = ( modelMatrix * pmT ).xyz;
  vNorM = normalize( mat3( modelMatrix ) * nmT );
}
`;
const DECL_FRAG = /* glsl */ `
uniform vec4 uTorche;
uniform vec4 uTorcheDir;
uniform vec4 uTorcheLum;
uniform vec3 uAmbiance;
uniform vec4 uLune;
uniform vec3 uVoile;
uniform float uTemps;
uniform float uEveil;
uniform float uFlou;
uniform vec2 uBrillance;
uniform vec4 uAutres[ ${AUTRES_MAX} ];
uniform vec4 uAutresDir[ ${AUTRES_MAX} ];
uniform int uAutresN;
uniform vec3 uAutresLum;
varying vec3 vPosM;
varying vec3 vNorM;
float hashT( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
#ifdef LUMIERE_CUITE
uniform sampler2D uOubli;
uniform float uEchOubli;
uniform float uEchRevele;
#endif
`;
// avant la lecture de la texture : la tache de la lampe, puis la texture lue plus floue dans le noir
const CALC_FRAG = /* glsl */ `
vec3 versLampe = uTorche.xyz - vPosM;
float dLampe = length( versLampe );
vec3 lLampe = versLampe / max( dLampe, 1e-4 );
float coneT = smoothstep( uTorche.w, uTorcheDir.w, dot( -lLampe, uTorcheDir.xyz ) );
float pT = uTorcheLum.w;
float attT = 1.0 / ( 1.0 + 9.0 * dLampe * dLampe / ( pT * pT ) );
float tacheT = coneT * attT;
// les lampes des autres visiteurs : même cône, même portée (aucune boucle quand on est seul)
float tacheA = 0.0;
for ( int i = 0; i < ${AUTRES_MAX}; i++ ) {
  if ( i >= uAutresN ) break;
  vec3 vA = uAutres[ i ].xyz - vPosM;
  float dA = length( vA );
  float cA = smoothstep( uTorche.w, uTorcheDir.w, dot( -vA / max( dA, 1e-4 ), uAutresDir[ i ].xyz ) );
  tacheA += cA * uAutres[ i ].w / ( 1.0 + 9.0 * dA * dA / ( pT * pT ) );
}
float reveleT = clamp( max( ( tacheT + tacheA ) * 2.6, uEveil ), 0.0, 1.0 );
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv, uFlou * ( 1.0 - reveleT ) );
  diffuseColor *= sampledDiffuseColor;
#endif
`;
// après l'éclairage : ambiance bleutée faible, lampe chaude, oubli hors du faisceau
const OUBLI_FRAG = /* glsl */ `
{
  vec3 nT = normalize( vNorM ) * ( gl_FrontFacing ? 1.0 : -1.0 );
  float ndlT = max( dot( nT, lLampe ), 0.0 ) * 0.85 + 0.15;
#ifdef LUMIERE_CUITE
  // lumière cuite : la nuit (« oubli ») dans le noir, le musée allumé (« révélé ») sous le cône de la lampe
  vec3 lmT = mix( texture2D( uOubli, vLightMapUv ).rgb * uEchOubli, texture2D( lightMap, vLightMapUv ).rgb * uEchRevele, reveleT );
  outgoingLight += diffuseColor.rgb * lmT;
#else
  // la lune tombe de la verrière : plus forte dessous et sur ce qui regarde le ciel, les coins restent sombres
  float dLune = length( ( vPosM.xz - uLune.xy ) / uLune.zw );
  float luneT = 0.48 + 1.1 * ( 1.0 - smoothstep( 0.35, 1.7, dLune ) );
  outgoingLight += diffuseColor.rgb * uAmbiance * luneT * ( 0.72 + 0.28 * nT.y );
#endif
  outgoingLight += diffuseColor.rgb * uTorcheLum.rgb * tacheT * ndlT;
  outgoingLight += diffuseColor.rgb * uAutresLum * tacheA * 0.7;
  // reflet de la lampe (Blinn-Phong) : sol poli, laiton, vernis des toiles
  vec3 hT = normalize( lLampe + normalize( cameraPosition - vPosM ) );
  outgoingLight += uTorcheLum.rgb * tacheT * pow( max( dot( nT, hT ), 0.0 ), uBrillance.x ) * uBrillance.y;
  float lumT = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
  // oubli : désaturation 85 %, voile de nuit, grain ; révélé : couleurs vraies, un peu plus chaudes
  vec3 oubliT = mix( vec3( lumT ), outgoingLight, 0.15 );
  oubliT = mix( oubliT, uVoile, 0.18 );
  oubliT += ( hashT( gl_FragCoord.xy + fract( uTemps ) * 91.0 ) - 0.5 ) * 0.006;
  outgoingLight = mix( oubliT, outgoingLight * vec3( 1.06, 1.0, 0.92 ), reveleT );
}
`;

// branche la lampe sur une matière (Lambert ou Standard) ; eveil : uniforme propre à une œuvre ;
// brillance : [exposant, intensité] du reflet de la lampe
// cuite : { oubli, revele, echOubli, echRevele } (lightmaps de l'atelier sur uv1) : remplace la lune ambiante
export function installerTorche(materiau, torche, { eveil = null, flou = 2.5, brillance = [12, 0.04], cuite = null } = {}) {
  const uFlou = { value: flou };
  const uBrillance = { value: new THREE.Vector2(brillance[0], brillance[1]) };
  const extra = {};
  if (cuite) {
    // three ne lit pas la lightMap lui-même (intensité nulle) : le shader de la lampe mêle les deux jeux
    materiau.lightMap = cuite.revele;
    materiau.lightMapIntensity = 0;
    materiau.defines = { ...materiau.defines, LUMIERE_CUITE: '' };
    Object.assign(extra, { uOubli: { value: cuite.oubli }, uEchOubli: { value: cuite.echOubli }, uEchRevele: { value: cuite.echRevele } });
  }
  materiau.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, torche.uniforms, { uEveil: eveil ?? torche.zero, uFlou, uBrillance }, extra);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${DECL_VERT}`)
      .replace('#include <project_vertex>', `#include <project_vertex>${CALC_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${DECL_FRAG}`)
      .replace('#include <map_fragment>', CALC_FRAG)
      .replace('#include <opaque_fragment>', `${OUBLI_FRAG}#include <opaque_fragment>`);
  };
  // même programme pour toutes les matières du même type (seuls les uniformes changent)
  materiau.customProgramCacheKey = () => 'torche';
  return materiau;
}

// Le faisceau visible : un cône ouvert, additif, à Fresnel inversé (un seul appel de dessin).
export function creerFaisceau(torche, { longueur = 7.5 } = {}) {
  const rayon = Math.tan(CONE_EXT * 0.92) * longueur;
  const geo = new THREE.ConeGeometry(rayon, longueur, 32, 1, true);
  // sommet à l'origine, ouverture vers -z (la base passe de y = -longueur à z = -longueur)
  geo.translate(0, -longueur / 2, 0);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLum: torche.uniforms.uTorcheLum, uLong: { value: longueur }, uForce: { value: 0.05 } },
    vertexShader: /* glsl */ `
      varying float vAxe; varying float vBord;
      void main() {
        vAxe = clamp( -position.z / ${longueur.toFixed(2)}, 0.0, 1.0 );
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vec3 n = normalize( normalMatrix * normal );
        vBord = abs( dot( n, normalize( -mv.xyz ) ) );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uLum; uniform float uForce; varying float vAxe; varying float vBord;
      void main() {
        float a = mix( 0.35, 1.0, pow( vBord, 1.6 ) ) * smoothstep( 0.0, 0.12, vAxe ) * pow( 1.0 - vAxe, 1.7 );
        gl_FragColor = vec4( uLum.rgb * a * uForce, 1.0 );
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // le visiteur est à la pointe du cône : il n'en voit que l'intérieur
    side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.name = 'faisceau';
  return mesh;
}

// La poussière qui danse dans le faisceau : des points en espace monde autour du visiteur, qui ne
// s'allument que dans le cône de la lampe (un seul appel de dessin).
export function creerPoussiere(torche, { nombre = 1400, taille = 9, alea = hachage } = {}) {
  const pos = new Float32Array(nombre * 3);
  const graine = new Float32Array(nombre);
  for (let i = 0; i < nombre; i++) {
    pos[i * 3] = alea(i * 3) * 10 - 5;
    pos[i * 3 + 1] = alea(i * 3 + 1) * 3.4 + 0.2;
    pos[i * 3 + 2] = alea(i * 3 + 2) * 10 - 5;
    graine[i] = alea(i + 7919);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('graine', new THREE.BufferAttribute(graine, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...torche.uniforms, uTaille: { value: taille }, uCentre: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      uniform vec4 uTorche; uniform vec4 uTorcheDir; uniform float uTemps; uniform float uTaille; uniform vec3 uCentre;
      attribute float graine; varying float vI;
      void main() {
        vec3 p = position;
        p += vec3( sin( uTemps * 0.21 + graine * 40.0 ), sin( uTemps * 0.13 + graine * 17.0 ) * 0.6, cos( uTemps * 0.17 + graine * 29.0 ) ) * 0.35;
        p.xz = mod( p.xz - uCentre.xz + 5.0, 10.0 ) - 5.0 + uCentre.xz;
        vec3 v = p - uTorche.xyz; float d = length( v );
        float c = smoothstep( uTorche.w, uTorcheDir.w, dot( v / max( d, 1e-3 ), uTorcheDir.xyz ) );
        vI = c * smoothstep( 7.0, 1.0, d ) * smoothstep( 0.25, 0.9, d ) * ( 0.5 + 0.5 * sin( uTemps * 1.7 + graine * 60.0 ) );
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_PointSize = vI > 0.001 ? uTaille * ( 0.6 + graine ) / -mv.z : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uTorcheLum; varying float vI;
      void main() {
        float r = length( gl_PointCoord - 0.5 ) * 2.0;
        float a = smoothstep( 1.0, 0.0, r ) * vI;
        gl_FragColor = vec4( uTorcheLum.rgb * a * 0.22, 1.0 );
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 11;
  points.name = 'poussiere';
  return points;
}

// hachage déterministe dans [0, 1[ (jamais Math.random)
export function hachage(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
