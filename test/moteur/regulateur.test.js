// Tests de www/musee/moteur/regulateur.js : niveau de machine, plafond de largeur, densité de départ,
// résolution dynamique à hystérésis, paliers de dernier recours et statistiques d'images.
// Tout est pur (pas de WebGL) : on rejoue des secondes de mesure avec des horloges fixes.
import { describe, expect, it } from 'vitest';
import {
  LARGEUR_MAX,
  PALIERS,
  creerCompteurLentes,
  creerPaliers,
  creerResolution,
  detecterNiveau,
  dprDepart,
  largeurPlafond,
  statsImages,
} from '../../www/musee/moteur/regulateur.js';

// rejoue une suite d'images par seconde, une mesure par seconde à partir de t0 (ms) ; rend les retours
function rejouer(regulateur, mesures, t0 = 0, ...autres) {
  return mesures.map((fps, i) => regulateur.seconde(fps, t0 + i * 1000, ...autres));
}

describe('niveau de machine', () => {
  it('suit le niveau forcé par ?qualite=, quelle que soit la machine', () => {
    expect(detecterNiveau({ gpu: 'NVIDIA GeForce RTX 4090', force: 'eco' })).toEqual({
      niveau: 'eco',
      force: true,
      gpu: 'NVIDIA GeForce RTX 4090',
      raison: '?qualite=eco',
    });
    expect(detecterNiveau({ tactile: true, force: 'haut' }).niveau).toBe('haut');
    expect(detecterNiveau({ force: 'moyen' }).force).toBe(true);
  });

  it('ignore une valeur forcée inconnue', () => {
    const n = detecterNiveau({ gpu: 'Intel(R) Iris(R) Xe Graphics', force: 'ultra' });
    expect(n.force).toBe(false);
    expect(n.niveau).toBe('moyen');
  });

  it('met un écran tactile en eco, même avec une bonne carte', () => {
    expect(detecterNiveau({ gpu: 'NVIDIA GeForce RTX 3060', tactile: true })).toEqual({
      niveau: 'eco',
      force: false,
      gpu: 'NVIDIA GeForce RTX 3060',
      raison: 'écran tactile',
    });
  });

  it('reconnaît les cartes dédiées courantes', () => {
    for (const gpu of [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'NVIDIA GeForce GTX 1660',
      'NVIDIA Quadro P2000',
      'AMD Radeon RX 6700 XT',
      'AMD Radeon Pro 5500M',
      'Intel(R) Arc(TM) A770 Graphics',
      'Apple M2 Max',
    ]) {
      expect(detecterNiveau({ gpu, memoire: 16, coeurs: 8 }), gpu).toMatchObject({ niveau: 'haut', raison: 'GPU dédié' });
    }
  });

  it('laisse en moyen les cartes intégrées, logicielles ou inconnues', () => {
    for (const gpu of [
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Intel(R) UHD Graphics 620',
      'Intel(R) HD Graphics 530',
      'AMD Radeon(TM) Graphics',
      'Apple M1',
      'Mali-G78',
      'Adreno (TM) 650',
      '',
    ]) {
      expect(detecterNiveau({ gpu, memoire: 16, coeurs: 8 }), gpu).toMatchObject({ niveau: 'moyen', raison: 'GPU intégré ou inconnu' });
    }
  });

  it('ne prend pas un rendu logiciel pour une carte dédiée, même s’il cite NVIDIA', () => {
    const gpu = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), NVIDIA)';
    expect(detecterNiveau({ gpu }).niveau).toBe('moyen');
  });

  it('garde une carte dédiée en moyen si la mémoire ou les cœurs manquent, et dit pourquoi', () => {
    expect(detecterNiveau({ gpu: 'NVIDIA GeForce GTX 1050', memoire: 4, coeurs: 8 })).toMatchObject({
      niveau: 'moyen',
      raison: 'mémoire 4 Go, 8 cœurs',
    });
    expect(detecterNiveau({ gpu: 'NVIDIA GeForce GTX 1050', memoire: 8, coeurs: 2 }).raison).toBe('mémoire 8 Go, 2 cœurs');
  });

  it('se contente de valeurs par défaut sans argument', () => {
    expect(detecterNiveau()).toEqual({ niveau: 'moyen', force: false, gpu: '', raison: 'GPU intégré ou inconnu' });
  });
});

describe('largeur de rendu plafonnée', () => {
  it('plafonne à 1 920 px en moyen, 3 840 px en haut, rien en eco', () => {
    expect(LARGEUR_MAX).toBe(1920);
    expect(largeurPlafond('moyen')).toBe(1920);
    expect(largeurPlafond('haut')).toBe(3840);
    expect(largeurPlafond('eco')).toBe(0);
  });

  it('suit une largeur forcée, jamais sous 320 px', () => {
    expect(largeurPlafond('moyen', 2560)).toBe(2560);
    expect(largeurPlafond('eco', 1000)).toBe(1000);
    expect(largeurPlafond('haut', 100)).toBe(320);
    expect(largeurPlafond('haut', 0)).toBe(3840);
  });
});

describe('densité de pixels de départ', () => {
  it('borne la densité pour ne pas dépasser la largeur maximale', () => {
    // 1 280 px CSS × 1,5 = 1 920 px réels
    expect(dprDepart({ niveau: 'moyen', dprEcran: 2, largeurFenetre: 1280, largeurMax: 1920 })).toBe(1.5);
    // fenêtre étroite : la densité de l'écran suffit
    expect(dprDepart({ niveau: 'moyen', dprEcran: 1, largeurFenetre: 800, largeurMax: 1920 })).toBe(1);
  });

  it('prend la densité de l’écran sans plafond', () => {
    expect(dprDepart({ niveau: 'haut', dprEcran: 2.5, largeurFenetre: 3000 })).toBe(2.5);
    expect(dprDepart({ niveau: 'moyen' })).toBe(1);
  });

  it('ne divise pas par zéro pour une fenêtre de largeur nulle', () => {
    expect(dprDepart({ niveau: 'moyen', dprEcran: 2, largeurFenetre: 0, largeurMax: 1920 })).toBe(2);
  });

  it('limite le mode eco à 1,5, sans regarder la largeur', () => {
    expect(dprDepart({ niveau: 'eco', dprEcran: 3, largeurFenetre: 400, largeurMax: 200 })).toBe(1.5);
    expect(dprDepart({ niveau: 'eco', dprEcran: 1 })).toBe(1);
  });

  it('suit une densité forcée, bornée entre 0,5 et 3 et jamais au-dessus de l’écran', () => {
    expect(dprDepart({ niveau: 'moyen', dprEcran: 2, dprForce: 1.25, largeurMax: 100 })).toBe(1.25);
    expect(dprDepart({ niveau: 'eco', dprEcran: 1.5, dprForce: 2 })).toBe(1.5);
    expect(dprDepart({ niveau: 'moyen', dprEcran: 4, dprForce: 9 })).toBe(3);
    expect(dprDepart({ niveau: 'moyen', dprEcran: 2, dprForce: 0.1 })).toBe(0.5);
  });
});

describe('résolution dynamique à hystérésis', () => {
  it('part de la densité donnée, plafond et minimum compris', () => {
    const r = creerResolution({ dpr: 1.5 });
    expect(r.dpr).toBe(1.5);
    expect(r.auMin).toBe(false);
    const info = r.info();
    expect(info).toEqual({ dpr: 1.5, plafond: 1.5, min: info.min, changements: 0, basses: 0, hautes: 0, tChange: undefined });
    // minimum par défaut : 60 % de la densité de départ
    expect(info.min).toBeCloseTo(0.9, 9);
    // minimum par défaut jamais sous 0,5
    expect(creerResolution({ dpr: 0.6 }).info().min).toBe(0.5);
    // un minimum au-dessus du plafond est ramené au plafond
    expect(creerResolution({ dpr: 1, plafond: 1, min: 1.4 }).info().min).toBe(1);
  });

  it('baisse après 3 s sous le seuil, d’un petit pas si l’écart est faible', () => {
    const r = creerResolution({ dpr: 1.5 });
    expect(rejouer(r, [45, 45, 45])).toEqual([null, null, 1.32]);
    expect(r.dpr).toBe(1.32);
    expect(r.info()).toMatchObject({ changements: 1, basses: 0, hautes: 0 });
  });

  it('baisse d’un grand pas quand la chute est forte (sous 70 % du seuil)', () => {
    const r = creerResolution({ dpr: 1.5 });
    expect(rejouer(r, [20, 20, 20])).toEqual([null, null, 1.2]);
  });

  it('ne baisse pas sur une seconde isolée : le compteur repart à zéro', () => {
    const r = creerResolution({ dpr: 1.5 });
    expect(rejouer(r, [45, 45, 55, 45, 45])).toEqual([null, null, null, null, null]);
    expect(r.info().basses).toBe(2);
  });

  it('attend 3 s entre deux baisses', () => {
    const r = creerResolution({ dpr: 1.5 });
    rejouer(r, [45, 45, 45]); // baisse à t = 2 000
    // trois secondes basses de plus, mais la troisième n'arrive qu'1,5 s après le changement
    expect(r.seconde(45, 2500)).toBeNull();
    expect(r.seconde(45, 3000)).toBeNull();
    expect(r.seconde(45, 3500)).toBeNull();
    expect(r.seconde(45, 5000)).toBe(1.162);
  });

  it('s’arrête au minimum, et le dit', () => {
    const r = creerResolution({ dpr: 1.5 });
    const changements = rejouer(r, Array(12).fill(20)).filter((v) => v !== null);
    expect(changements).toEqual([1.2, 0.96, 0.9]);
    expect(r.auMin).toBe(true);
    expect(rejouer(r, [20, 20, 20, 20], 20_000)).toEqual([null, null, null, null]);
  });

  it('remonte après 10 s au-dessus du seuil haut, sans dépasser le plafond', () => {
    const r = creerResolution({ dpr: 1, plafond: 1.15 });
    const retours = rejouer(r, Array(10).fill(60));
    expect(retours.slice(0, 9).every((v) => v === null)).toBe(true);
    expect(retours[9]).toBe(1.1);
    // dix nouvelles secondes ne suffisent pas : 10 s doivent séparer deux changements (ici 9 s)
    expect(rejouer(r, Array(9).fill(60), 10_000).every((v) => v === null)).toBe(true);
    expect(r.seconde(60, 19_000)).toBe(1.15);
    // au plafond : plus rien
    expect(rejouer(r, Array(12).fill(60), 30_000).every((v) => v === null)).toBe(true);
  });

  it('ne bouge pas dans la bande entre les deux seuils', () => {
    const r = creerResolution({ dpr: 1, plafond: 1.5 });
    expect(rejouer(r, Array(20).fill(54)).every((v) => v === null)).toBe(true);
    expect(r.info()).toMatchObject({ basses: 0, hautes: 0, changements: 0 });
  });

  it('prend des seuils plus bas en eco (28 et 40)', () => {
    const eco = creerResolution({ dpr: 1, plafond: 1.5, eco: true });
    expect(rejouer(eco, [35, 35, 35])).toEqual([null, null, null]);
    expect(rejouer(eco, Array(10).fill(45), 3000).at(-1)).toBe(1.1);
    const basse = creerResolution({ dpr: 1.5, eco: true });
    expect(rejouer(basse, [25, 25, 25]).at(-1)).toBe(1.32);
  });

  it('accepte des seuils personnalisés', () => {
    const r = creerResolution({ dpr: 1.5, bas: 100, haut: 120 });
    expect(rejouer(r, [90, 90, 90]).at(-1)).toBe(1.32);
  });

  it('se plie à un nouveau plafond plus bas, et ignore un plafond plus haut', () => {
    const r = creerResolution({ dpr: 1.5 });
    expect(r.plafonner(1.2)).toBe(1.2);
    expect(r.dpr).toBe(1.2);
    expect(r.info().plafond).toBe(1.2);
    expect(r.info().min).toBeCloseTo(0.9, 9);
    expect(r.plafonner(2)).toBeNull();
    expect(r.dpr).toBe(1.2);
    // plafond sous le minimum : le minimum suit
    expect(r.plafonner(0.7)).toBe(0.7);
    expect(r.info().min).toBe(0.7);
    expect(r.auMin).toBe(true);
  });
});

describe('paliers de dernier recours', () => {
  it('décrit quatre paliers, la cadence 30 en dernier', () => {
    expect(PALIERS).toHaveLength(5);
    expect(PALIERS[0]).toBeNull();
    expect(PALIERS.at(-1)).toMatchObject({ cadence: true });
  });

  it('part sans palier', () => {
    const p = creerPaliers();
    expect(p.courant).toBe(0);
    expect(p.largeur).toBe(0);
    expect(p.cadence30).toBe(false);
    expect(p.actif('sansPoussiere')).toBe(false);
    expect(p.journal()).toEqual([]);
  });

  it('applique un palier après deux fenêtres de 5 s dont la pire seconde est sous la cible', () => {
    const p = creerPaliers();
    const retours = rejouer(p, [40, 40, 25, 40, 40, 40, 40, 40, 29, 40]);
    expect(retours.slice(0, 9).every((v) => v === null)).toBe(true);
    expect(retours[9]).toEqual(PALIERS[1]);
    expect(p.courant).toBe(1);
    expect(p.largeur).toBe(1600);
    expect(p.journal()).toEqual([{ t: 9, palier: 1, nom: 'largeur de rendu ≤ 1 600 px' }]);
  });

  it('remet le compte à zéro sur une bonne fenêtre', () => {
    const p = creerPaliers();
    // mauvaise, bonne, mauvaise : jamais deux de suite
    expect(rejouer(p, [...Array(5).fill(20), ...Array(5).fill(45), ...Array(5).fill(20)]).every((v) => v === null)).toBe(true);
    expect(p.courant).toBe(0);
  });

  it('attend que la résolution soit au plus bas', () => {
    const p = creerPaliers();
    expect(rejouer(p, Array(10).fill(20), 0, false).every((v) => v === null)).toBe(true);
    expect(p.courant).toBe(0);
    // la même chute, résolution au minimum : le palier tombe
    expect(rejouer(p, Array(10).fill(20), 10_000, true).at(-1)).toEqual(PALIERS[1]);
  });

  it('laisse 8 s de stabilisation, sans compter ces secondes-là', () => {
    const p = creerPaliers();
    rejouer(p, Array(10).fill(20)); // palier 1 à t = 9 000 : stabilisation jusqu'à 17 000
    expect(rejouer(p, Array(7).fill(20), 10_000).every((v) => v === null)).toBe(true);
    // les secondes de stabilisation n'ont pas été gardées : il faut encore dix secondes
    const suite = rejouer(p, Array(10).fill(20), 17_000);
    expect(suite.slice(0, 9).every((v) => v === null)).toBe(true);
    expect(suite[9]).toEqual(PALIERS[2]);
  });

  it('va jusqu’à la cadence 30 puis s’arrête, sans jamais revenir', () => {
    const p = creerPaliers({ cible: 30 });
    let t = 0;
    const appliques = [];
    while (t < 200_000) {
      const P = p.seconde(10, t);
      if (P) appliques.push(P.nom);
      t += 1000;
    }
    expect(appliques).toEqual(PALIERS.slice(1).map((P) => P.nom));
    expect(p.courant).toBe(4);
    expect(p.largeur).toBe(1280);
    expect(p.actif('sansPoussiere')).toBe(true);
    expect(p.cadence30).toBe(true);
    // de bonnes secondes ne font pas revenir en arrière
    expect(rejouer(p, Array(20).fill(60), t)).toEqual(Array(20).fill(null));
    expect(p.courant).toBe(4);
    expect(p.journal().map((j) => j.palier)).toEqual([1, 2, 3, 4]);
  });

  it('suit une cible personnalisée', () => {
    const p = creerPaliers({ cible: 50 });
    expect(rejouer(p, Array(10).fill(45)).at(-1)).toEqual(PALIERS[1]);
  });

  it('rend une copie du journal', () => {
    const p = creerPaliers({ force: 1 });
    p.journal().push('intrus');
    expect(p.journal()).toHaveLength(1);
  });

  it('applique d’emblée les paliers forcés et ne bouge plus ensuite', () => {
    const p = creerPaliers({ force: 3 });
    expect(p.courant).toBe(3);
    expect(p.largeur).toBe(1280);
    expect(p.actif('sansPoussiere')).toBe(true);
    expect(p.cadence30).toBe(false);
    expect(p.journal()).toEqual([
      { t: 0, palier: 1, nom: 'largeur de rendu ≤ 1 600 px' },
      { t: 0, palier: 2, nom: 'largeur de rendu ≤ 1 280 px' },
      { t: 0, palier: 3, nom: 'poussière coupée' },
    ]);
    expect(rejouer(p, Array(20).fill(5)).every((v) => v === null)).toBe(true);
    expect(p.courant).toBe(3);
  });

  it('borne un palier forcé trop grand au dernier, et fige tout avec un forçage à 0', () => {
    expect(creerPaliers({ force: 12 }).cadence30).toBe(true);
    const zero = creerPaliers({ force: 0 });
    expect(zero.courant).toBe(0);
    expect(rejouer(zero, Array(20).fill(5)).every((v) => v === null)).toBe(true);
    expect(zero.courant).toBe(0);
  });
});

describe('statistiques des images par seconde', () => {
  it('rend des zéros sans historique', () => {
    expect(statsImages([])).toEqual({ mediane: 0, p5: 0 });
  });

  it('calcule la médiane et le p5 des 30 dernières secondes', () => {
    // 40 secondes : les 10 premières (très basses) sont hors fenêtre
    const hist = [...Array(10).fill(1), ...Array.from({ length: 30 }, (_, i) => 31 + i)];
    expect(statsImages(hist)).toEqual({ mediane: 46, p5: 32 });
  });

  it('suit une fenêtre personnalisée et ne trie pas l’historique d’origine', () => {
    const hist = [60, 10, 50, 20];
    expect(statsImages(hist, 3)).toEqual({ mediane: 20, p5: 10 });
    expect(hist).toEqual([60, 10, 50, 20]);
  });

  it('prend la médiane haute pour un nombre pair de valeurs', () => {
    expect(statsImages([40, 10, 30, 20])).toEqual({ mediane: 30, p5: 10 });
  });
});

describe('compteur d’images lentes', () => {
  it('compte les images de plus de 34 ms et de plus de 100 ms, et retient la pire', () => {
    const c = creerCompteurLentes();
    for (const ecart of [16.7, 140.6, 34, 34.5, 99, 100]) c.image(ecart);
    expect(c.info()).toEqual({ n: 6, plus34: 4, plus100: 1, pire: 141 });
  });

  it('tolère un battement de plus en cadence 30', () => {
    const c = creerCompteurLentes();
    c.image(33.4, true);
    c.image(50, true);
    c.image(51, true);
    expect(c.info()).toMatchObject({ n: 3, plus34: 1 });
  });

  it('se remet à zéro', () => {
    const c = creerCompteurLentes();
    c.image(200);
    c.remettre();
    expect(c.info()).toEqual({ n: 0, plus34: 0, plus100: 0, pire: 0 });
  });
});
