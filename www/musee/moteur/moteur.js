// Moteur du musée : un seul rendu WebGL2, la boucle, la régulation de la fluidité et la mesure (window.__perf).
// - largeur de rendu plafonnée (1 920 px en niveau moyen), puis FXAA et netteté dès que le rendu est plus petit
//   que l'écran : passe plein écran légère, sans EffectComposer ;
// - résolution dynamique et paliers (regulateur.js) ; cadence 30 en dernier recours ;
// - retard du GPU lu par une barrière (fenceSync) posée à la fin de chaque image, sans lecture bloquante ;
// - ?perf=1 affiche la ligne de résumé à l'écran (clic : copie).
import * as THREE from 'three';
import { creerFile, creerGarde } from './chargement.js';
import {
  creerCompteurLentes,
  creerPaliers,
  creerResolution,
  detecterNiveau,
  dprDepart,
  largeurPlafond,
  msaaUtile,
  statsImages,
} from './regulateur.js';

export function lireGpu(gl) {
  try {
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch {
    return '';
  }
}

// FXAA (version courte de Lottes) et netteté légère hors des bords
const FXAA_FRAG = /* glsl */ `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uNet; varying vec2 vUv;
float lu(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 tx(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main() {
  vec3 cM = tx(vec2(0.0)), cN = tx(vec2(0.0, 1.0)), cS = tx(vec2(0.0, -1.0)), cE = tx(vec2(1.0, 0.0)), cO = tx(vec2(-1.0, 0.0));
  float lM = lu(cM), lN = lu(cN), lS = lu(cS), lE = lu(cE), lO = lu(cO);
  float lMin = min(lM, min(min(lN, lS), min(lE, lO))), lMax = max(lM, max(max(lN, lS), max(lE, lO)));
  vec3 c;
  if (lMax - lMin > max(0.0312, lMax * 0.125)) {
    float lNO = lu(tx(vec2(-1.0, 1.0))), lNE = lu(tx(vec2(1.0, 1.0))), lSO = lu(tx(vec2(-1.0, -1.0))), lSE = lu(tx(vec2(1.0, -1.0)));
    vec2 d = vec2(-((lNO + lNE) - (lSO + lSE)), (lNO + lSO) - (lNE + lSE));
    float red = max((lNO + lNE + lSO + lSE) * 0.03125, 1.0 / 128.0);
    d = clamp(d / (min(abs(d.x), abs(d.y)) + red), -8.0, 8.0);
    vec3 a = 0.5 * (tx(d * (1.0 / 3.0 - 0.5)) + tx(d * (2.0 / 3.0 - 0.5)));
    vec3 b = a * 0.5 + 0.25 * (tx(d * -0.5) + tx(d * 0.5));
    float lb = lu(b); c = (lb < lMin || lb > lMax) ? a : b;
  } else c = cM + uNet * (cM - 0.25 * (cN + cS + cE + cO));
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export function creerPasseAA(renderer, nettete = 0.3) {
  const taille = new THREE.Vector2();
  const texture = (w, h) => {
    const t = new THREE.FramebufferTexture(w, h);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  };
  renderer.getDrawingBufferSize(taille);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: texture(taille.x, taille.y) }, uTexel: { value: new THREE.Vector2(1 / taille.x, 1 / taille.y) }, uNet: { value: nettete } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FXAA_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    rendre() {
      renderer.getDrawingBufferSize(taille);
      const src = mat.uniforms.tSrc;
      if (src.value.image.width !== taille.x || src.value.image.height !== taille.y) {
        src.value.dispose();
        src.value = texture(taille.x, taille.y);
        mat.uniforms.uTexel.value.set(1 / taille.x, 1 / taille.y);
      }
      renderer.copyFramebufferToTexture(src.value);
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(quad, cam);
      renderer.autoClear = ac;
    },
  };
}

export function creerMoteur({
  canvas,
  params = new URLSearchParams(globalThis.location?.search ?? ''),
  fenetre = globalThis.window,
  fabriqueRenderer = (o) => new THREE.WebGLRenderer(o),
} = {}) {
  const T0 = performance.now();
  const media = (q) => Boolean(fenetre.matchMedia?.(q).matches);
  const tactile = media('(pointer: coarse)') && !media('(pointer: fine)');
  const msaa = msaaUtile({ tactile, largeurFenetre: fenetre.innerWidth, dprEcran: fenetre.devicePixelRatio || 1 });
  const renderer = fabriqueRenderer({ canvas, antialias: msaa, powerPreference: 'high-performance' });
  // vérification des programmes : synchronisation avec le GPU à la première utilisation (50 à 950 ms sous ANGLE)
  renderer.debug.checkShaderErrors = params.has('verifshaders');
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.info.autoReset = false;
  const gl = renderer.getContext();
  const N = detecterNiveau({
    gpu: lireGpu(gl),
    memoire: fenetre.navigator?.deviceMemory ?? 8,
    coeurs: fenetre.navigator?.hardwareConcurrency ?? 4,
    tactile,
    force: params.get('qualite'),
  });
  const eco = N.niveau === 'eco';
  const paliers = creerPaliers({ force: /^[0-4]$/.test(params.get('palier') ?? '') ? Number(params.get('palier')) : null });
  const dprForce = Number(params.get('dpr')) || 0;
  const largeurMax = largeurPlafond(N.niveau, Number(params.get('largeur')) || 0);
  const plafondCourant = () => {
    const l = paliers.largeur ? Math.min(largeurMax || Infinity, paliers.largeur) : largeurMax;
    return dprDepart({ niveau: N.niveau, dprEcran: fenetre.devicePixelRatio || 1, largeurFenetre: fenetre.innerWidth, hauteurFenetre: fenetre.innerHeight, largeurMax: l, dprForce });
  };
  const dpr0 = plafondCourant();
  const resolution = creerResolution({ dpr: dpr0, plafond: dpr0, eco });
  renderer.setPixelRatio(dpr0);
  renderer.setSize(fenetre.innerWidth, fenetre.innerHeight);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, fenetre.innerWidth / fenetre.innerHeight, 0.05, 90);
  const replafonner = () => {
    const v = resolution.plafonner(plafondCourant());
    if (v !== null) renderer.setPixelRatio(v);
  };
  fenetre.addEventListener('resize', () => {
    camera.aspect = fenetre.innerWidth / fenetre.innerHeight;
    camera.updateProjectionMatrix();
    replafonner();
    renderer.setSize(fenetre.innerWidth, fenetre.innerHeight);
  });

  const file = creerFile({ budget: Number(params.get('budget')) || 3 });
  const garde = creerGarde(renderer, scene, camera);
  const avecGarde = params.get('garde') !== '0';
  const aaPermis = !eco && params.get('fxaa') !== '0';
  const nettete = params.has('nettete') ? Number(params.get('nettete')) : 0.3;
  let aa = null;
  let aaActif = false;

  // retard du GPU : barrière de fin d'image pas encore passée au début de l'image suivante
  let finSync = null;
  const retard = { images: 0, enRetard: 0 };
  const lireRetard = () => {
    if (!finSync) return false;
    try {
      return gl.getSyncParameter(finSync, gl.SYNC_STATUS) !== gl.SIGNALED;
    } catch {
      return false;
    }
  };
  const poserBarriere = () => {
    if (typeof gl.fenceSync !== 'function') return;
    try {
      if (finSync) gl.deleteSync(finSync);
      finSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    } catch {
      finSync = null;
    }
  };

  const perf = { fps: 0, hist: [], niveau: N.niveau, pretMs: null, premiereImageMs: null, repos: 0 };
  // ?demande=0 : toujours 60 i/s, même immobile (comparaison)
  const aDemande = params.get('demande') !== '0';
  const REPOS_MS = 1500;
  const lentes = creerCompteurLentes();
  let parImage = null;
  let prec = 0;
  let tRendu = 0;
  let cumul = 0;
  let nb = 0;
  let actif = false;

  function rendre() {
    // FXAA dès que l'image est réduite, ou toujours si le canevas n'a pas de MSAA
    aaActif = aaPermis && (!msaa || resolution.dpr < (fenetre.devicePixelRatio || 1) - 0.01);
    // compteurs de la scène seule (la passe FXAA ne les remet pas à zéro)
    renderer.info.reset();
    if (avecGarde) garde.avantRendu();
    renderer.render(scene, camera);
    if (avecGarde) garde.apresRendu();
    if (aaActif) {
      aa ??= creerPasseAA(renderer, nettete);
      aa.rendre();
    }
  }

  // rendu à la demande : sans mouvement depuis 1,5 s, une image sur deux suffit (le GPU travaille deux fois moins)
  // null : le jeu n'a encore rien signalé (sans signal, pas de repos : 60 i/s comme avant)
  let dernierMouvement = null;
  let reposDansSeconde = false;
  const auRepos = (now) => aDemande && perf.pretMs !== null && dernierMouvement !== null && now - dernierMouvement > REPOS_MS;

  function seconde(now) {
    const fps = Math.round(nb / cumul);
    cumul = 0;
    nb = 0;
    const fpsEq = paliers.cadence30 ? fps * 2 : fps;
    perf.fps = fps;
    // une seconde au repos ne dit rien de la fluidité : ni mesure, ni régulation
    if (reposDansSeconde) {
      reposDansSeconde = false;
      perf.repos++;
      return;
    }
    perf.hist.push(fps);
    if (perf.hist.length > 600) perf.hist.shift();
    if (perf.pretMs === null || params.has('dpr')) return;
    const v = resolution.seconde(fpsEq, now);
    if (v !== null) renderer.setPixelRatio(v);
    if (N.niveau !== 'moyen') return;
    const P = paliers.seconde(fpsEq, now, resolution.auMin);
    if (P?.largeur) replafonner();
  }

  function image(now) {
    // cadence 30 (dernier recours) ou repos : un battement d'écran sur deux ne sert qu'à la file de travaux
    const repos = auRepos(now);
    if (repos) reposDansSeconde = true;
    if ((paliers.cadence30 || repos) && now - tRendu < 1000 / 30 - 8) {
      file.executer();
      return;
    }
    tRendu = now;
    const ecart = prec ? now - prec : 16.7;
    const dt = Math.min(0.1, ecart / 1000);
    prec = now;
    const enRetard = lireRetard();
    retard.images++;
    if (enRetard) retard.enRetard++;
    // GPU en retard : la file se contente d'un seul travail (budget nul : un travail, puis on s'arrête)
    file.executer(enRetard ? 0 : undefined);
    parImage?.(dt, now / 1000);
    rendre();
    poserBarriere();
    if (perf.pretMs !== null) lentes.image(ecart, paliers.cadence30 || repos);
    if (perf.premiereImageMs === null) perf.premiereImageMs = Math.round(performance.now() - T0);
    // la mesure suit le vrai temps (dt est borné pour l'animation, pas pour compter les images)
    cumul += ecart / 1000;
    nb++;
    if (cumul >= 1) seconde(now);
  }

  // voulu : la boucle doit tourner (demarrer) ; actif : elle tourne (pas d'onglet caché)
  let voulu = false;
  const marche = () => {
    if (actif || !voulu) return;
    actif = true;
    prec = 0;
    renderer.setAnimationLoop(image);
  };
  const pause = () => {
    actif = false;
    renderer.setAnimationLoop(null);
  };
  const arret = () => {
    voulu = false;
    pause();
  };
  fenetre.document?.addEventListener('visibilitychange', () => (fenetre.document.hidden ? pause() : marche()));

  const taille = new THREE.Vector2();
  perf.resume = () => {
    const { mediane, p5 } = statsImages(perf.hist);
    const l = lentes.info();
    renderer.getDrawingBufferSize(taille);
    const mem = fenetre.performance?.memory ? `${Math.round(fenetre.performance.memory.usedJSHeapSize / 1048576)} Mo` : '?';
    const depuis = perf.pretMs === null ? 'chargement' : `depuis prêt ${Math.round((performance.now() - T0 - perf.pretMs) / 1000)} s : > 34 ms ${l.plus34}, > 100 ms ${l.plus100}, pire ${l.pire} ms`;
    const info = renderer.info.render;
    return (
      `GPU ${N.gpu || '?'} | écran ${fenetre.innerWidth}x${fenetre.innerHeight} DPR ${Number((fenetre.devicePixelRatio || 1).toFixed(2))} ` +
      `(rendu ${taille.x}x${taille.y}, DPR ${resolution.dpr.toFixed(2)}, ${resolution.info().changements} changements${msaa ? ', MSAA' : ''}${aaActif ? ', FXAA + netteté' : ''}) | ` +
      `niveau ${N.niveau} | palier ${paliers.courant} | cadence ${paliers.cadence30 ? 30 : 60} | i/s 30 s : médiane ${mediane}, p5 ${p5} | ${depuis} | ` +
      `appels ${info.calls}, triangles ${info.triangles} | GPU en retard ${retard.images ? Math.round((100 * retard.enRetard) / retard.images) : 0} % | ` +
      `au repos ${perf.repos} s (30 i/s) | JS ${mem}`
    );
  };
  perf.info = () => ({
    niveau: N,
    resolution: resolution.info(),
    paliers: paliers.journal(),
    chargement: file.info(),
    garde: garde.info(),
    lentes: lentes.info(),
    programmes: renderer.info.programs?.length ?? null,
    appels: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  });
  fenetre.__perf = perf;

  if (params.get('perf') === '1' && fenetre.document) {
    const d = fenetre.document.createElement('div');
    d.id = 'resume-perf';
    d.title = 'Clic : copier';
    d.onclick = () => fenetre.navigator?.clipboard?.writeText(perf.resume()).catch(() => {});
    fenetre.document.body.append(d);
    fenetre.setInterval(() => {
      if (!fenetre.document.hidden) d.textContent = perf.resume();
    }, 1000);
  }

  return {
    renderer,
    scene,
    camera,
    file,
    garde,
    perf,
    niveau: N.niveau,
    tactile,
    palierActif: (nom) => paliers.actif(nom),
    // le jeu signale qu'il se passe quelque chose à l'écran (déplacement, regard, réveil en cours)
    signalerMouvement(now = performance.now()) {
      dernierMouvement = now;
    },
    demarrer(f) {
      parImage = f;
      voulu = true;
      marche();
    },
    arreter: arret,
    // la scène est prête : la mesure des images lentes et la régulation commencent
    pret() {
      perf.pretMs = Math.round(performance.now() - T0);
      lentes.remettre();
    },
  };
}
