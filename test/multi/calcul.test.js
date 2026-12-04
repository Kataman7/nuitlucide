import { describe, expect, it } from 'vitest';
import { aEnvoyer, direction, oeuvreVisee, pointAuBord, reserveTorches, torchesProches, torchesProchesDans } from '../../www/musee/multi/calcul.js';
import { creerTampon, melanger } from '../../www/musee/multi/lissage.js';

const proche = (a, b) => expect(a).toBeCloseTo(b, 5);

describe('calculs du musée partagé', () => {
  it('donne la direction du regard d’une caméra YXZ', () => {
    const d = direction(0, 0);
    proche(d.x, 0);
    proche(d.z, -1);
    const droite = direction(-Math.PI / 2, 0);
    proche(droite.x, 1);
    proche(direction(0, Math.PI / 2).y, 1);
  });

  it('trouve l’œuvre que la lampe éclaire le plus, au-dessus du seuil', () => {
    const oeuvres = [
      { oeuvre: { id: 'a' }, centre: 1, rayon: 0.5 },
      { oeuvre: { id: 'b' }, centre: 2, rayon: 0.5 },
    ];
    const torche = (eclairages) => ({ allumee: true, eclairage: (c) => eclairages[c] });
    expect(oeuvreVisee(torche({ 1: 0.6, 2: 0.9 }), oeuvres)).toBe('b');
    expect(oeuvreVisee(torche({ 1: 0.2, 2: 0.3 }), oeuvres)).toBeNull();
    expect(oeuvreVisee({ allumee: false, eclairage: () => 1 }, oeuvres)).toBeNull();
    expect(oeuvreVisee(null, oeuvres)).toBeNull();
  });

  it('garde les torches allumées les plus proches, 4 au plus', () => {
    const autres = [
      { v: [10, 1.62, 0, 0, 0, 1] },
      { v: [1, 1.62, 0, 0, 0, 1] },
      { v: [2, 1.62, 0, 0, 0, 0] },
      { v: [3, 1.62, 0, 0, 0, 1] },
      { v: [4, 1.62, 0, 0, 0, 1] },
      { v: [5, 1.62, 0, 0, 0, 1] },
      { v: [90, 1.62, 0, 0, 0, 1] },
      { v: null },
    ];
    const t = torchesProches({ x: 0, z: 0 }, autres);
    expect(t.map((x) => x.x)).toEqual([1, 3, 4, 5]);
    expect(t[0].force).toBe(1);
    proche(t[0].y, 1.42);
    proche(t[0].dz, -1);
  });

  it('sans allouer, choisit les mêmes torches que torchesProches, dans des objets réutilisés', () => {
    const autres = [10, 1, 2, 3, 4, 5, 90, 0.5].map((x, k) => ({ v: [x, 1.62, 0, k / 10, 0.1, k === 2 ? 0 : 1] }));
    const attendu = torchesProches({ x: 0, z: 0 }, autres);
    const reserve = reserveTorches();
    const n = torchesProchesDans({ x: 0, z: 0 }, autres, autres.length, reserve);
    expect(n).toBe(attendu.length);
    for (let k = 0; k < n; k++) {
      const { distance, ...torche } = reserve[k];
      expect(distance).toBeGreaterThanOrEqual(0);
      for (const cle of Object.keys(attendu[k])) proche(torche[cle], attendu[k][cle]);
    }
    const memes = [...reserve];
    torchesProchesDans({ x: 0, z: 0 }, autres, 2, reserve);
    expect(reserve.every((t, k) => t === memes[k])).toBe(true);
    expect(torchesProchesDans({ x: 0, z: 0 }, [], 0, reserve)).toBe(0);
  });

  it('place le repère d’un visiteur hors champ sur le bord, dans sa direction', () => {
    const droite = pointAuBord(3, 0, false, 800, 600);
    expect(droite).toMatchObject({ x: 772, y: 300 });
    proche(droite.angle, 0);
    const haut = pointAuBord(0, 5, false, 800, 600);
    expect(haut.x).toBe(400);
    proche(haut.y, 28);
    // dans le dos, à droite de l'écran une fois projeté : le repère passe à gauche
    expect(pointAuBord(0.5, 0, true, 800, 600).x).toBe(28);
    // pile derrière : en bas
    proche(pointAuBord(0, 0, true, 800, 600).y, 572);
    const coin = pointAuBord(2, 2, false, 800, 600);
    expect(coin.x).toBeLessThanOrEqual(772);
    expect(coin.y).toBeGreaterThanOrEqual(28);
  });

  it('n’envoie qu’à plusieurs, au rythme demandé, et seulement si on a bougé', () => {
    const v = [0, 1.62, 0, 0, 0, 1];
    expect(aEnvoyer({ v, precedent: null, depuis: 200, hz: 10, seuls: true })).toBe(false);
    expect(aEnvoyer({ v: null, precedent: null, depuis: 200, hz: 10, seuls: false })).toBe(false);
    expect(aEnvoyer({ v, precedent: null, depuis: 50, hz: 10, seuls: false })).toBe(false);
    expect(aEnvoyer({ v, precedent: null, depuis: 100, hz: 10, seuls: false })).toBe(true);
    expect(aEnvoyer({ v, precedent: v, depuis: 150, hz: 10, seuls: false })).toBe(false);
    expect(aEnvoyer({ v, precedent: v, depuis: 2000, hz: 10, seuls: false })).toBe(true);
    expect(aEnvoyer({ v: [0.5, 1.62, 0, 0, 0, 1], precedent: v, depuis: 150, hz: 10, seuls: false })).toBe(true);
    expect(aEnvoyer({ v: [0, 1.62, 0, 0.2, 0, 1], precedent: v, depuis: 150, hz: 10, seuls: false })).toBe(true);
    expect(aEnvoyer({ v: [0, 1.62, 0, 0, 0, 0], precedent: v, depuis: 150, hz: 10, seuls: false })).toBe(true);
    expect(aEnvoyer({ v: [0.5, 1.62, 0, 0, 0, 1], precedent: v, depuis: 150, hz: 2, seuls: false })).toBe(false);
  });
});

describe('lissage des autres visiteurs', () => {
  it('interpole 100 ms dans le passé, par le plus court chemin pour le lacet', () => {
    const tampon = creerTampon();
    expect(tampon.vide).toBe(true);
    expect(tampon.echantillon(0)).toBeNull();
    tampon.ajouter(1000, [0, 1.6, 0, 3, 0, 1]);
    expect(tampon.echantillon(1500)).toEqual([0, 1.6, 0, 3, 0, 1]);
    tampon.ajouter(1100, [1, 1.6, 0, -3, 0, 0]);
    tampon.ajouter(1050, [9, 9, 9, 9, 9, 9]); // en retard : ignoré
    const v = tampon.echantillon(1150);
    proche(v[0], 0.5);
    // de 3 à -3 rad : on passe par π, pas par 0
    expect(Math.abs(v[3])).toBeGreaterThan(3);
    expect(tampon.echantillon(1000)).toEqual([0, 1.6, 0, 3, 0, 1]);
    expect(tampon.dernier).toEqual([1, 1.6, 0, -3, 0, 0]);
  });

  it('prolonge le mouvement 250 ms au plus sans nouvelle', () => {
    const tampon = creerTampon();
    tampon.ajouter(0, [0, 1.6, 0, 0, 0, 1]);
    tampon.ajouter(100, [1, 1.6, 0, 0, 0, 1]);
    proche(tampon.echantillon(300)[0], 2);
    proche(tampon.echantillon(5000)[0], 3.5);
  });

  it('garde 20 échantillons au plus', () => {
    const tampon = creerTampon();
    for (let k = 0; k < 30; k++) tampon.ajouter(k * 100, [k, 1.6, 0, 0, 0, 1]);
    expect(tampon.echantillon(0)[0]).toBe(10);
    expect(melanger([0, 0, 0, 0, 0, 0], [2, 2, 2, 0, 2, 1], 0.75)).toEqual([1.5, 1.5, 1.5, 0, 1.5, 1]);
  });
});
