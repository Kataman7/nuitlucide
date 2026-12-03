// Tests de www/musee/moteur/chargement.js : la file de travaux à budget (horloge injectée, aucun temps réel)
// et la garde de compilation (faux renderer, faux contexte WebGL, temps piloté par `lancerApres`).
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANNULE, RANGS, creerFile, creerGarde } from '../../www/musee/moteur/chargement.js';

// horloge manuelle : un travail « dure » ce qu'il fait avancer
function horlogeManuelle() {
  let t = 0;
  const h = () => t;
  h.avancer = (ms) => {
    t += ms;
  };
  return h;
}

// laisse passer toutes les micro-tâches en attente
const vider = () => new Promise((ok) => setTimeout(ok, 0));

describe('creerFile : ordre des travaux', () => {
  it('exécute par rang, puis par distance, puis dans l’ordre d’arrivée', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const ordre = [];
    const note = (nom) => () => ordre.push(nom);
    f.ajouter('decor', note('decor'), { prio: 1 });
    f.ajouter('structure', note('structure-loin'), { prio: 8 });
    f.ajouter('structure', note('structure-pres'), { prio: () => 2 });
    f.ajouter('inconnu', note('inconnu'));
    f.ajouter('oeuvres', note('oeuvres-a'), { prio: 5 });
    f.ajouter('oeuvres', note('oeuvres-b'), { prio: 5 });
    f.ajouter('texture', note('texture'));
    f.ajouter('autre', note('autre'));
    expect(f.longueur).toBe(8);
    expect(f.executer()).toBe(0);
    expect(ordre).toEqual(['structure-pres', 'structure-loin', 'oeuvres-a', 'oeuvres-b', 'decor', 'texture', 'inconnu', 'autre']);
    expect(f.longueur).toBe(0);
  });

  it('borne la distance : négative ou illisible vaut 0, et ne fait jamais changer de rang', () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const ordre = [];
    f.ajouter('oeuvres', () => ordre.push('oeuvre-proche'), { prio: 0 });
    f.ajouter('structure', () => ordre.push('structure-a'), { prio: 0 });
    f.ajouter('structure', () => ordre.push('structure-negative'), { prio: -50 });
    f.ajouter('structure', () => ordre.push('structure-texte'), { prio: 'loin' });
    f.ajouter('structure', () => ordre.push('structure-tres-loin'), { prio: 5e12 });
    f.executer();
    // -50 et « loin » valent 0 : l’ordre d’arrivée départage ; 5e12 reste dans le rang « structure »
    expect(ordre).toEqual(['structure-a', 'structure-negative', 'structure-texte', 'structure-tres-loin', 'oeuvre-proche']);
  });

  it('réévalue une distance donnée par une fonction à chaque image', () => {
    const h = horlogeManuelle();
    const f = creerFile({ horloge: h });
    const dist = { a: 1, b: 2, c: 3 };
    const ordre = [];
    for (const nom of ['a', 'b', 'c']) {
      f.ajouter('decor', () => {
        h.avancer(5);
        ordre.push(nom);
      }, { prio: () => dist[nom] });
    }
    f.executer();
    dist.c = 0;
    f.executer();
    f.executer();
    expect(ordre).toEqual(['a', 'c', 'b']);
  });

  it('expose les rangs de chargement', () => {
    expect(RANGS.structure).toBeLessThan(RANGS.oeuvres);
    expect(RANGS.oeuvres).toBeLessThan(RANGS.decor);
    expect(RANGS.decor).toBeLessThan(RANGS.texture);
    expect(RANGS.texture).toBeLessThan(RANGS.autre);
  });
});

describe('creerFile : budget par image', () => {
  it('s’arrête dès que le budget est atteint et reprend à l’image suivante', () => {
    const h = horlogeManuelle();
    const f = creerFile({ budget: 3, horloge: h });
    const faits = [];
    for (let i = 0; i < 5; i++) {
      f.ajouter('decor', () => {
        h.avancer(2);
        faits.push(i);
      });
    }
    // 2 ms : sous le budget, on continue ; 4 ms : budget dépassé, on s’arrête
    expect(f.executer()).toBe(4);
    expect(faits).toEqual([0, 1]);
    expect(f.longueur).toBe(3);
    f.executer();
    expect(faits).toEqual([0, 1, 2, 3]);
    f.executer();
    expect(faits).toEqual([0, 1, 2, 3, 4]);
    expect(f.executer()).toBe(0);
  });

  it('fait toujours au moins un travail, même plus long que le budget', () => {
    const h = horlogeManuelle();
    const f = creerFile({ budget: 3, horloge: h });
    const faits = [];
    f.ajouter('structure', () => {
      h.avancer(40);
      faits.push('long');
    });
    f.ajouter('structure', () => faits.push('court'));
    expect(f.executer()).toBe(40);
    expect(faits).toEqual(['long']);
    // budget nul : exactement un travail, même instantané
    f.ajouter('structure', () => faits.push('court-2'));
    f.executer(0);
    expect(faits).toEqual(['long', 'court']);
    expect(f.longueur).toBe(1);
  });

  it('accepte un budget propre à l’image', () => {
    const h = horlogeManuelle();
    const f = creerFile({ budget: 3, horloge: h });
    let n = 0;
    for (let i = 0; i < 6; i++) {
      f.ajouter('decor', () => {
        h.avancer(2);
        n++;
      });
    }
    f.executer(10);
    expect(n).toBe(5);
  });

  it('utilise performance.now par défaut', async () => {
    const f = creerFile();
    const p = f.ajouter('structure', () => 'ok');
    expect(f.executer()).toBeGreaterThanOrEqual(0);
    await expect(p).resolves.toBe('ok');
    expect(f.info().budgetMs).toBe(3);
  });
});

describe('creerFile : annulation, envois et erreurs', () => {
  it('jette un travail annulé sans l’exécuter ni consommer le budget', async () => {
    const h = horlogeManuelle();
    const f = creerFile({ budget: 3, horloge: h });
    const fn = vi.fn();
    const annules = [1, 2, 3].map(() => f.ajouter('structure', fn, { annule: () => true }));
    const faits = [];
    f.ajouter('oeuvres', () => {
      h.avancer(1);
      faits.push('a');
      return 'a';
    });
    f.ajouter('oeuvres', () => {
      h.avancer(1);
      faits.push('b');
    });
    f.executer();
    for (const p of annules) await expect(p).resolves.toBe(ANNULE);
    expect(fn).not.toHaveBeenCalled();
    expect(faits).toEqual(['a', 'b']);
    expect(f.info()).toMatchObject({ faits: 2, annules: 3, enAttente: 0 });
  });

  it('demande l’annulation au moment de l’exécution, pas à l’ajout', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    let quitte = false;
    const fn = vi.fn(() => 'fait');
    const p = f.ajouter('decor', fn, { annule: () => quitte });
    quitte = true;
    f.executer();
    await expect(p).resolves.toBe(ANNULE);
    expect(fn).not.toHaveBeenCalled();
  });

  it('reporte les envois au GPU au-delà de maxEnvois, sans bloquer les autres travaux', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const ordre = [];
    f.ajouter('structure', () => ordre.push('structure'));
    f.ajouter('texture', () => ordre.push('t0'), { prio: 0 });
    f.ajouter('texture', () => ordre.push('t1'), { prio: 1 });
    f.ajouter('texture', () => ordre.push('t2'), { prio: 2 });
    f.ajouter('autre', () => ordre.push('autre'));
    f.executer(3, 1);
    expect(ordre).toEqual(['structure', 't0', 'autre']);
    expect(f.longueur).toBe(2);
    f.executer(3, 1);
    expect(ordre.at(-1)).toBe('t1');
    expect(f.longueur).toBe(1);
    f.executer(3, 1);
    expect(ordre.at(-1)).toBe('t2');
    expect(f.longueur).toBe(0);
  });

  it('ne compte pas une texture annulée comme un envoi', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const a = f.ajouter('texture', () => 'a', { prio: 0, annule: () => true });
    const b = f.ajouter('texture', () => 'b', { prio: 1 });
    f.executer(3, 1);
    await expect(a).resolves.toBe(ANNULE);
    await expect(b).resolves.toBe('b');
  });

  it('rejette la promesse d’un travail qui lève, et continue la file', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const panne = new Error('géométrie invalide');
    const p1 = f.ajouter('structure', () => {
      throw panne;
    });
    const p2 = f.ajouter('structure', () => 42);
    f.executer();
    await expect(p1).rejects.toBe(panne);
    await expect(p2).resolves.toBe(42);
    expect(f.info().faits).toBe(2);
  });
});

describe('creerFile : tour et info', () => {
  it('tour() rend une promesse résolue à la prochaine place libre, dans son rang', async () => {
    const f = creerFile({ horloge: horlogeManuelle() });
    const ordre = [];
    f.tour().then((v) => ordre.push(['autre', v]));
    f.tour('structure', 4).then((v) => ordre.push(['structure', v]));
    f.ajouter('oeuvres', () => ordre.push(['oeuvres']));
    f.executer();
    await vider();
    expect(ordre).toEqual([['oeuvres'], ['structure', true], ['autre', true]]);
  });

  it('info() résume la file : attente, faits, annulés, temps total et pire travail', () => {
    const h = horlogeManuelle();
    const f = creerFile({ budget: 3, horloge: h });
    f.ajouter('structure', () => h.avancer(1.26));
    f.ajouter('structure', () => h.avancer(2.54));
    f.ajouter('structure', () => h.avancer(1), { annule: () => true });
    f.ajouter('decor', () => h.avancer(1));
    expect(f.info()).toEqual({ budgetMs: 3, enAttente: 4, faits: 0, annules: 0, ms: 0, msMax: 0 });
    f.executer();
    // les deux premiers travaux font 3,8 ms : budget atteint, le reste attend
    expect(f.info()).toEqual({ budgetMs: 3, enAttente: 2, faits: 2, annules: 0, ms: 4, msMax: 2.5 });
    f.executer();
    expect(f.info()).toEqual({ budgetMs: 3, enAttente: 0, faits: 3, annules: 1, ms: 5, msMax: 2.5 });
  });
});

// ------------------------------------------------------------------ garde de compilation

function fauxGl({ fence = true } = {}) {
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    SYNC_STATUS: 0x9114,
    SIGNALED: 0x9119,
    UNSIGNALED: 0x9118,
    signale: true,
    flush: vi.fn(),
  };
  if (fence) {
    gl.fenceSync = vi.fn(() => ({ barriere: true }));
    gl.getSyncParameter = vi.fn(() => (gl.signale ? gl.SIGNALED : gl.UNSIGNALED));
    gl.deleteSync = vi.fn();
  }
  return gl;
}

// faux renderer : compile() donne un programme (pas encore prêt) à chaque matière de l’objet
function fauxRenderer({ parallele = true, gl = fauxGl(), programmesPrets = false } = {}) {
  const proprietes = new Map();
  const props = (m) => {
    if (!proprietes.has(m)) proprietes.set(m, {});
    return proprietes.get(m);
  };
  const programmes = [];
  return {
    gl,
    programmes,
    properties: { get: props },
    extensions: { get: (nom) => (parallele && nom === 'KHR_parallel_shader_compile' ? { MAX_SHADER_COMPILER_THREADS_KHR: 1 } : null) },
    getContext: () => gl,
    compile: vi.fn((objet) => {
      const mats = new Set();
      objet.traverse((o) => {
        if (o.material) for (const m of [].concat(o.material)) mats.add(m);
      });
      for (const m of mats) {
        const p = props(m);
        if (!p.currentProgram) {
          p.currentProgram = {
            pret: programmesPrets,
            isReady() {
              return this.pret;
            },
          };
          programmes.push(p.currentProgram);
        }
      }
      return mats;
    }),
  };
}

// temps piloté : lancerApres range les rappels, tic() les exécute tous
function fauxTemps() {
  const attente = [];
  const lancerApres = vi.fn((f, ms) => attente.push({ f, ms }));
  const tic = async () => {
    for (const { f } of attente.splice(0)) f();
    await vider();
  };
  return { attente, lancerApres, tic, delais: () => attente.map((a) => a.ms) };
}

const cube = (mat = new THREE.MeshBasicMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(), mat);

describe('creerGarde', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('masque un objet le temps de la compilation de sa matière, puis le rend', async () => {
    const r = fauxRenderer();
    r.gl.signale = false;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const objet = cube();
    scene.add(objet);
    const t = fauxTemps();
    const garde = creerGarde(r, scene, camera, { lancerApres: t.lancerApres });
    expect(garde.parallele).toBe(true);
    expect(garde.occupe()).toBe(false);

    garde.avantRendu();
    expect(objet.visible).toBe(false);
    expect(garde.occupe()).toBe(true);
    garde.apresRendu();
    expect(objet.visible).toBe(true);

    // la compilation part hors de l’image, puis une barrière est posée
    await vider();
    expect(r.compile).toHaveBeenCalledWith(objet, camera, scene);
    expect(r.gl.fenceSync).toHaveBeenCalledWith(r.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    expect(r.gl.flush).toHaveBeenCalled();
    expect(t.delais()).toEqual([40]);

    // image suivante : toujours masqué, sans seconde compilation
    garde.avantRendu();
    expect(objet.visible).toBe(false);
    garde.apresRendu();
    await vider();
    expect(r.compile).toHaveBeenCalledTimes(1);

    // barrière pas encore passée : on relit 40 ms plus tard, sans attendre
    await t.tic();
    expect(t.delais()).toEqual([40]);
    expect(r.gl.deleteSync).not.toHaveBeenCalled();

    // barrière passée, programme pas encore lié : on relit 100 ms plus tard
    r.gl.signale = true;
    await t.tic();
    expect(r.gl.deleteSync).toHaveBeenCalledTimes(1);
    expect(t.delais()).toEqual([100]);
    expect(garde.occupe()).toBe(true);

    r.programmes[0].pret = true;
    await t.tic();
    expect(garde.occupe()).toBe(false);
    expect(t.attente).toHaveLength(0);

    garde.avantRendu();
    expect(objet.visible).toBe(true);
    garde.apresRendu();
    expect(garde.info()).toEqual({ parallele: true, enCours: 0, compilations: 1, objetsMasques: 2, erreurs: 0 });
  });

  it('ne masque rien sans KHR_parallel_shader_compile, mais compile un groupe sur demande', async () => {
    const r = fauxRenderer({ parallele: false });
    const scene = new THREE.Scene();
    const objet = cube();
    scene.add(objet);
    const t = fauxTemps();
    const garde = creerGarde(r, scene, new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    expect(garde.parallele).toBe(false);
    garde.avantRendu();
    expect(objet.visible).toBe(true);
    garde.apresRendu();
    await vider();
    expect(r.compile).not.toHaveBeenCalled();

    let fini = false;
    garde.compiler(objet).then(() => {
      fini = true;
    });
    expect(r.compile).toHaveBeenCalledTimes(1);
    await vider();
    expect(fini).toBe(false);
    // sans compilation parallèle, la barrière suffit : isReady() n’est jamais appelé
    await t.tic();
    expect(fini).toBe(true);
    expect(r.programmes[0].pret).toBe(false);
  });

  it('parcourt la scène : matières multiples, enfants, objets cachés, matière partagée', async () => {
    const r = fauxRenderer();
    const scene = new THREE.Scene();
    const prete = new THREE.MeshBasicMaterial({ name: 'prete' });
    r.properties.get(prete).currentProgram = { isReady: () => true };
    const neuve = new THREE.MeshBasicMaterial({ name: 'neuve' });
    const partagee = new THREE.MeshBasicMaterial({ name: 'partagee' });
    const cachee = new THREE.MeshBasicMaterial({ name: 'cachee' });

    const groupe = new THREE.Group();
    const multi = new THREE.Mesh(new THREE.BoxGeometry(), [prete, neuve]);
    const invisible = cube(cachee);
    invisible.visible = false;
    const points = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial());
    r.properties.get(points.material).currentProgram = { isReady: () => true };
    const enfant1 = cube(partagee);
    const enfant2 = cube(partagee);
    points.add(enfant1, enfant2);
    const deja = cube(prete);
    // un groupe portant une matière n’est pas dessiné : ses enfants sont visités
    const faux = new THREE.Group();
    faux.material = new THREE.MeshBasicMaterial();
    const sousFaux = cube(prete);
    faux.add(sousFaux);
    groupe.add(multi, invisible, points, deja, faux);
    scene.add(groupe);

    const t = fauxTemps();
    const garde = creerGarde(r, scene, new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    garde.avantRendu();
    expect([multi.visible, invisible.visible, points.visible, enfant1.visible, enfant2.visible, deja.visible, faux.visible, sousFaux.visible]).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
      true,
      true,
    ]);
    garde.apresRendu();
    // l’objet invisible avant l’image le reste
    expect([multi.visible, invisible.visible, enfant1.visible, enfant2.visible]).toEqual([true, false, true, true]);
    await vider();
    // « neuve » et « partagee » : deux compilations, la matière partagée n’est compilée qu’une fois
    expect(r.compile).toHaveBeenCalledTimes(2);
    expect(r.compile.mock.calls.map((c) => c[0])).toEqual([multi, enfant1]);
    expect(garde.info()).toMatchObject({ compilations: 2, objetsMasques: 3, enCours: 2 });
  });

  it('ne lance que deux compilations à la fois, les suivantes attendent leur tour', async () => {
    const r = fauxRenderer({ programmesPrets: true });
    const scene = new THREE.Scene();
    const objets = [cube(), cube(), cube()];
    scene.add(...objets);
    const t = fauxTemps();
    const garde = creerGarde(r, scene, new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    garde.avantRendu();
    garde.apresRendu();
    await vider();
    expect(r.compile).toHaveBeenCalledTimes(2);
    expect(garde.info().enCours).toBe(3);
    await t.tic();
    expect(r.compile).toHaveBeenCalledTimes(3);
    expect(r.compile.mock.calls[2][0]).toBe(objets[2]);
    await t.tic();
    expect(garde.occupe()).toBe(false);
  });

  it('respecte un maximum de compilations simultanées choisi', async () => {
    const r = fauxRenderer({ programmesPrets: true });
    const scene = new THREE.Scene();
    scene.add(cube(), cube(), cube());
    const t = fauxTemps();
    const garde = creerGarde(r, scene, new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres, max: 1 });
    garde.avantRendu();
    garde.apresRendu();
    await vider();
    expect(r.compile).toHaveBeenCalledTimes(1);
    await t.tic();
    expect(r.compile).toHaveBeenCalledTimes(2);
    await t.tic();
    expect(r.compile).toHaveBeenCalledTimes(3);
    await t.tic();
    expect(garde.occupe()).toBe(false);
  });

  it('compte une compilation qui échoue et relance la matière à l’image suivante', async () => {
    const r = fauxRenderer({ programmesPrets: true });
    const original = r.compile.getMockImplementation();
    r.compile.mockImplementationOnce(() => {
      throw new Error('programme invalide');
    });
    r.compile.mockImplementation(original);
    const scene = new THREE.Scene();
    const objet = cube();
    scene.add(objet);
    const t = fauxTemps();
    const garde = creerGarde(r, scene, new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    garde.avantRendu();
    garde.apresRendu();
    await vider();
    expect(garde.info()).toMatchObject({ erreurs: 1, enCours: 0 });
    expect(garde.occupe()).toBe(false);
    garde.avantRendu();
    expect(objet.visible).toBe(false);
    garde.apresRendu();
    await vider();
    await t.tic();
    expect(garde.info()).toMatchObject({ erreurs: 1, compilations: 2, enCours: 0 });
  });

  it('sans fenceSync : attend seulement que les programmes soient prêts', async () => {
    const r = fauxRenderer({ gl: fauxGl({ fence: false }) });
    const t = fauxTemps();
    const garde = creerGarde(r, new THREE.Scene(), new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    let fini = false;
    garde.compiler(cube()).then(() => {
      fini = true;
    });
    expect(r.gl.flush).not.toHaveBeenCalled();
    await t.tic();
    expect(fini).toBe(false);
    expect(t.delais()).toEqual([100]);
    r.programmes[0].pret = true;
    await t.tic();
    expect(fini).toBe(true);
  });

  it('survit à un contexte perdu : fenceSync, getSyncParameter et deleteSync qui lèvent', async () => {
    const t = fauxTemps();
    const panne = () => {
      throw new Error('contexte perdu');
    };
    // fenceSync qui lève : pas de barrière
    const r1 = fauxRenderer({ programmesPrets: true });
    r1.gl.fenceSync.mockImplementation(panne);
    const g1 = creerGarde(r1, new THREE.Scene(), new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    let fini1 = false;
    g1.compiler(cube()).then(() => {
      fini1 = true;
    });
    await t.tic();
    expect(fini1).toBe(true);
    expect(r1.gl.getSyncParameter).not.toHaveBeenCalled();

    // getSyncParameter qui lève : la barrière compte comme passée ; deleteSync qui lève est ignoré
    const r2 = fauxRenderer({ programmesPrets: true });
    r2.gl.getSyncParameter.mockImplementation(panne);
    r2.gl.deleteSync.mockImplementation(panne);
    const g2 = creerGarde(r2, new THREE.Scene(), new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    let fini2 = false;
    g2.compiler(cube()).then(() => {
      fini2 = true;
    });
    await t.tic();
    expect(fini2).toBe(true);
    expect(r2.gl.deleteSync).toHaveBeenCalled();
  });

  it('ignore une matière sans programme après compilation (rien à attendre)', async () => {
    const r = fauxRenderer();
    r.compile.mockImplementation(() => new Set([new THREE.MeshBasicMaterial()]));
    const t = fauxTemps();
    const garde = creerGarde(r, new THREE.Scene(), new THREE.PerspectiveCamera(), { lancerApres: t.lancerApres });
    let fini = false;
    garde.compiler(cube()).then(() => {
      fini = true;
    });
    await t.tic();
    expect(fini).toBe(true);
  });

  it('utilise setTimeout par défaut pour relire la barrière', async () => {
    vi.useFakeTimers();
    const r = fauxRenderer({ parallele: false });
    const garde = creerGarde(r, new THREE.Scene(), new THREE.PerspectiveCamera());
    let fini = false;
    garde.compiler(cube()).then(() => {
      fini = true;
    });
    await vi.advanceTimersByTimeAsync(39);
    expect(fini).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(fini).toBe(true);
  });
});
