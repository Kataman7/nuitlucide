// Chargement sans saccade.
// 1. File de travaux à budget : le travail lourd du thread principal (géométries, textures, envois au GPU) passe par
//    file.ajouter(type, fn, { prio, annule }). Le moteur appelle file.executer() à chaque image et n'exécute que ~3 ms
//    de travaux (au moins un), les plus prioritaires d'abord (rang du type, puis distance à la caméra). Un travail dont
//    annule() rend vrai est jeté : sa promesse rend ANNULE.
// 2. Garde de compilation : avant chaque rendu, un objet visible dont la matière n'a pas encore de programme est masqué
//    le temps d'une compilation asynchrone (KHR_parallel_shader_compile). Plus d'image de 300 à 1 800 ms à
//    l'apparition d'un objet sous ANGLE.

export const ANNULE = Symbol('annule');
// rang = ordre de chargement (plus petit = plus tôt) ; la distance (m) départage dans un même rang
export const RANGS = { structure: 0, oeuvres: 1, decor: 2, texture: 3, autre: 9 };
// travaux qui envoient des données au GPU : leur coût n'apparaît pas dans le temps JS mesuré ici
const ENVOIS = new Set(['texture']);

export function creerFile({ budget = 3, horloge = () => performance.now() } = {}) {
  const attente = [];
  const reportes = [];
  const st = { faits: 0, annules: 0, ms: 0, msMax: 0 };
  let ordre = 0;
  // fn : travail synchrone et court ; prio : distance en m (ou fonction qui la rend) ; annule : () => bool
  function ajouter(type, fn, { prio = 0, annule = null } = {}) {
    return new Promise((ok, ko) => {
      attente.push({ type, fn, prio, annule, ok, ko, n: ordre++ });
    });
  }
  const cle = (j) => {
    const d = Number(typeof j.prio === 'function' ? j.prio() : j.prio) || 0;
    return (RANGS[j.type] ?? 9) * 1e6 + Math.min(999999, Math.max(0, d));
  };
  const parCle = (a, b) => a.k - b.k || a.n - b.n;
  // maxEnvois : nombre maximal de travaux d'envoi au GPU dans l'image
  function executer(budgetMs = budget, maxEnvois = Infinity) {
    if (!attente.length) return 0;
    let envois = 0;
    const t0 = horloge();
    for (const j of attente) j.k = cle(j);
    attente.sort(parCle);
    let i = 0;
    while (i < attente.length) {
      const j = attente[i];
      if (ENVOIS.has(j.type) && envois >= maxEnvois) {
        reportes.push(attente.splice(i, 1)[0]);
        continue;
      }
      i++;
      if (j.annule?.()) {
        st.annules++;
        j.ok(ANNULE);
        continue;
      }
      if (ENVOIS.has(j.type)) envois++;
      const t1 = horloge();
      try {
        j.ok(j.fn());
      } catch (e) {
        j.ko(e);
      }
      const ms = horloge() - t1;
      st.faits++;
      st.ms += ms;
      if (ms > st.msMax) st.msMax = ms;
      if (horloge() - t0 >= budgetMs) break;
    }
    attente.splice(0, i);
    if (reportes.length) {
      for (const j of reportes) attente.push(j);
      reportes.length = 0;
    }
    return horloge() - t0;
  }
  // une promesse résolue à la prochaine place libre (pour découper une boucle longue en morceaux)
  const tour = (type = 'autre', prio = 0) => ajouter(type, () => true, { prio });
  const info = () => ({ budgetMs: budget, enAttente: attente.length, faits: st.faits, annules: st.annules, ms: Math.round(st.ms), msMax: Number(st.msMax.toFixed(1)) });
  return {
    ajouter,
    tour,
    executer,
    info,
    get longueur() {
      return attente.length;
    },
  };
}

// ------------------------------------------------------------------ garde de compilation
export function creerGarde(renderer, scene, camera, { lancerApres = (f, ms) => setTimeout(f, ms), max = 2 } = {}) {
  const props = renderer.properties;
  const parallele = Boolean(renderer.extensions.get('KHR_parallel_shader_compile'));
  const gl = renderer.getContext();
  const enCours = new Set();
  const masques = [];
  const st = { compilations: 0, objetsMasques: 0, erreurs: 0 };
  // prêt : la matière a un programme lié (jamais de p.isReady() dans une image : aller-retour synchrone avec le GPU)
  const pret = (m) => !enCours.has(m) && props.get(m).currentProgram !== undefined;
  const fence = typeof gl.fenceSync === 'function';
  // fin de compilation sans lecture bloquante : barrière posée après les commandes, lue sans attendre
  function attendre(progs) {
    let sync = null;
    if (fence) {
      try {
        sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } catch {
        sync = null;
      }
    }
    return new Promise((ok) => {
      const voir = () => {
        if (sync) {
          let s;
          try {
            s = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          } catch {
            s = gl.SIGNALED;
          }
          if (s !== gl.SIGNALED) {
            lancerApres(voir, 40);
            return;
          }
          try {
            gl.deleteSync(sync);
          } catch {
            /* contexte perdu */
          }
          sync = null;
        }
        for (const p of progs) if (!parallele || p.isReady()) progs.delete(p);
        if (progs.size) lancerApres(voir, 100);
        else ok();
      };
      lancerApres(voir, 40);
    });
  }
  const progsDe = (mats) => {
    const s = new Set();
    for (const m of mats) {
      const p = props.get(m).currentProgram;
      if (p) s.add(p);
    }
    return s;
  };
  const compiler = (o) => {
    const mats = renderer.compile(o, camera, scene);
    return attendre(progsDe(mats));
  };
  const file = [];
  let actives = 0;
  function serie(f) {
    return new Promise((ok, ko) => {
      const go = () => {
        actives++;
        Promise.resolve()
          .then(f)
          .then(ok, ko)
          .finally(() => {
            actives--;
            if (file.length) file.shift()();
          });
      };
      if (actives < max) go();
      else file.push(go);
    });
  }
  function lancer(o, m) {
    enCours.add(m);
    st.compilations++;
    serie(() => compiler(o))
      .catch(() => {
        st.erreurs++;
      })
      .finally(() => enCours.delete(m));
  }
  const visite = (o) => {
    if (!o.visible) return;
    if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let cache = false;
      for (const m of mats) {
        if (pret(m)) continue;
        cache = true;
        if (!enCours.has(m)) lancer(o, m);
      }
      if (cache) {
        o.visible = false;
        masques.push(o);
        st.objetsMasques++;
        return;
      }
    }
    for (const c of o.children) visite(c);
  };
  return {
    parallele,
    // compilation d'un groupe entier avant son entrée en scène
    compiler,
    // avant le rendu : masque, pour cette image seulement, les objets dont un programme n'est pas prêt
    avantRendu() {
      if (parallele) visite(scene);
    },
    apresRendu() {
      for (const o of masques) o.visible = true;
      masques.length = 0;
    },
    occupe: () => enCours.size > 0,
    info: () => ({ parallele, enCours: enCours.size, ...st }),
  };
}
