// Les 20 lucioles du musée en 3D : une par édition de la Nuit de l'Info, cachées dans le noir.
// Un seul appel de dessin : des points additifs #D3F06A. Pas encore trouvée, une luciole luit
// faiblement et scintille lentement (période 2 à 3 s, phase propre, jamais de flash) ; sous la lampe
// elle brille davantage. Tenue 0,5 s dans le faisceau, elle est trouvée : sa lueur devient stable et
// plus forte, l'année rejoint la progression (même clé et même format que la visite sans 3D) et
// l'événement « luciole-trouvee » part du document.
import * as THREE from 'three';
import { hachage } from './torche.js';

export const TOTAL = 20;
export const CLE = 'nl-lucioles';
const LUCIOLE = 0xd3f06a;
// part du faisceau (sphère de 25 cm) au-delà de laquelle la luciole compte comme éclairée
const RAYON = 0.25;
const SEUIL = 0.3;
// temps d'éclairage cumulé pour la trouver, et durée de son allumage (fondu, jamais de flash)
const DUREE = 0.5;
const MONTEE = 0.8;
// lueur stable d'une luciole trouvée
const ALLUMEE = 0.95;

function lire(stockage) {
  try {
    const t = JSON.parse(stockage?.getItem(CLE) ?? '[]');
    return new Set(Array.isArray(t) ? t.map(String) : []);
  } catch {
    return new Set();
  }
}

function ecrire(stockage, trouvees) {
  try {
    stockage?.setItem(CLE, JSON.stringify([...trouvees]));
  } catch {
    // stockage bloqué : les lucioles restent trouvées le temps de la visite
  }
}

// lueur d'une luciole (0 à 1) à l'instant t : scintillement lent dans le noir, plus vive sous la lampe
// (eclat, 0 à 1), puis stable une fois allumée (allumage, 0 à 1)
export function lueur({ phase, periode, eclat = 0, allumage = 0 }, t) {
  const s = 0.5 + 0.5 * Math.sin((t * 2 * Math.PI) / periode + phase);
  const cachee = 0.14 + 0.12 * s + 0.5 * eclat;
  return cachee * (1 - allumage) + ALLUMEE * allumage;
}

const SOMMETS = /* glsl */ `
  uniform float uTaille;
  attribute float intensite;
  varying float vI;
  void main() {
    vI = intensite;
    vec4 mv = modelViewMatrix * vec4( position, 1.0 );
    gl_PointSize = uTaille * ( 0.6 + 0.4 * intensite ) / max( -mv.z, 0.2 );
    gl_Position = projectionMatrix * mv;
  }`;
const FRAGMENTS = /* glsl */ `
  uniform vec3 uCouleur;
  varying float vI;
  void main() {
    float r = length( gl_PointCoord - 0.5 ) * 2.0;
    if ( r > 1.0 ) discard;
    float coeur = 1.0 - smoothstep( 0.0, 0.32, r );
    float halo = ( 1.0 - r ) * ( 1.0 - r );
    gl_FragColor = vec4( uCouleur * ( coeur * 0.7 + halo * 0.3 ) * vI, 1.0 );
    #include <colorspace_fragment>
  }`;

// placements : [{ annee, position: [x, y, z] }] en coordonnées monde (20 au plus) ; objet reste à l'origine
export function creerLucioles3D(placements, torche, { doc = globalThis.document, stockage = globalThis.localStorage } = {}) {
  const liste = (placements ?? []).slice(0, TOTAL);
  const trouvees = lire(stockage);
  const positions = new Float32Array(liste.length * 3);
  const intensites = new Float32Array(liste.length);
  const etats = liste.map(({ annee, position }, i) => {
    const [x, y, z] = position;
    positions.set([x, y, z], i * 3);
    const graine = (Number(annee) || 0) + i * 101;
    const deja = trouvees.has(String(annee));
    return {
      annee,
      centre: new THREE.Vector3(x, y, z),
      phase: hachage(graine * 1.7) * Math.PI * 2,
      periode: 2 + hachage(graine * 3.1 + 11),
      cumul: 0,
      eclat: 0,
      trouvee: deja,
      allumage: deja ? 1 : 0,
    };
  });
  etats.forEach((e, i) => {
    intensites[i] = lueur(e, torche.uniforms.uTemps.value);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const attr = new THREE.BufferAttribute(intensites, 1);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('intensite', attr);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCouleur: { value: new THREE.Color(LUCIOLE) }, uTaille: { value: 48 } },
    vertexShader: SOMMETS,
    fragmentShader: FRAGMENTS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const objet = new THREE.Points(geo, mat);
  objet.name = 'lucioles';
  objet.renderOrder = 12;

  function trouver(e) {
    e.trouvee = true;
    // relit la progression : une année trouvée ailleurs entre-temps n'est pas effacée
    for (const a of lire(stockage)) trouvees.add(a);
    trouvees.add(String(e.annee));
    ecrire(stockage, trouvees);
    const Evenement = globalThis.CustomEvent;
    if (typeof doc?.dispatchEvent === 'function' && Evenement) {
      doc.dispatchEvent(new Evenement('luciole-trouvee', { bubbles: true, detail: { annee: e.annee, trouvees: trouvees.size, total: TOTAL } }));
    }
  }

  function maj(dt, t = torche.uniforms.uTemps.value) {
    etats.forEach((e, i) => {
      if (e.trouvee) {
        e.allumage = Math.min(1, e.allumage + dt / MONTEE);
      } else {
        const part = torche.eclairage(e.centre, RAYON);
        e.eclat += (part - e.eclat) * Math.min(1, dt * 6);
        if (part > SEUIL) {
          e.cumul += dt;
          if (e.cumul >= DUREE) trouver(e);
        }
      }
      intensites[i] = lueur(e, t);
    });
    attr.needsUpdate = true;
  }

  return {
    objet,
    maj,
    get trouvees() {
      return trouvees.size;
    },
    total: TOTAL,
  };
}
