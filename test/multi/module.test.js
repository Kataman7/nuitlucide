// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import creerModuleMulti, { DUREE_OEUVRES, signeDe } from '../../www/musee/multi/module.js';
import { brancherMulti } from '../../www/musee/multi/multi.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('le musée partagé comme module du moteur', () => {
  it('lit les signes de la manette sous toutes leurs formes', () => {
    expect([signeDe('bravo'), signeDe(1), signeDe('signe-4'), signeDe('2'), signeDe(0), signeDe('signe-9'), signeDe(null)]).toEqual(['bravo', 'salut', 'suivre', 'regarde', null, null, null]);
  });

  it('branche le client avec le contexte du moteur, et le retire au démontage', () => {
    const recu = {};
    const appels = [];
    let surSigne = null;
    const m = creerModuleMulti({
      brancher: (jeu) => {
        Object.assign(recu, jeu);
        jeu.surImage(() => true);
        return { signe: (e) => appels.push(`signe ${e}`), arreter: () => appels.push('arreter') };
      },
      doc: document,
      fenetre: window,
    });
    expect(m.nom).toBe('multi');
    document.body.classList.add('tactile');
    const ctx = {
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      calme: true,
      joueur: { cap: 0.5, regard: -0.1 },
      torche: { allumee: true },
      oeuvres: () => [{ oeuvre: { id: 'a', titre: 'A' } }],
      reveiller: (id) => appels.push(`reveiller ${id}`),
      torchesAutres: { definir: () => {} },
      entrees: { surSigne: (f) => ((surSigne = f), () => appels.push('desabonne')) },
    };
    m.monter(ctx);
    expect(recu.THREE).toBe(THREE);
    expect(recu.scene).toBe(ctx.scene);
    expect(recu.tactile).toBe(true);
    expect(recu.calme).toBe(true);
    expect([recu.etat.yaw, recu.etat.pitch]).toEqual([0.5, -0.1]);
    ctx.joueur.cap = 1.2;
    expect(recu.etat.yaw).toBe(1.2); // lu à chaque image
    expect(recu.oeuvres()).toHaveLength(1);
    recu.reveil.maj('a', 1, 1);
    surSigne(3); // la manette envoie 1 à 4
    surSigne('inconnu');
    expect(m.surImage(0.016, ctx)).toBe(true);
    m.demonter();
    expect(m.surImage(0.016, ctx)).toBe(false);
    expect(appels).toEqual(['reveiller a', 'signe bravo', 'desabonne', 'arreter']);
    document.body.classList.remove('tactile');
  });

  it('ne reconstruit la liste d’œuvres du moteur qu’une fois toutes les 2 s', () => {
    let recu = null;
    let maintenant = 0;
    let lectures = 0;
    const m = creerModuleMulti({ brancher: (jeu) => ((recu = jeu), { arreter: () => {} }), doc: document, fenetre: window, horloge: () => maintenant });
    m.monter({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), joueur: { cap: 0, regard: 0 }, oeuvres: () => [{ n: ++lectures }] });
    const premiere = recu.oeuvres();
    maintenant = DUREE_OEUVRES - 1;
    expect(recu.oeuvres()).toBe(premiere);
    expect(lectures).toBe(1);
    maintenant = DUREE_OEUVRES;
    expect(recu.oeuvres()).toEqual([{ n: 2 }]);
    expect(lectures).toBe(2);
    m.demonter();
  });

  it('sans œuvres, réveil ni entrées dans le contexte, il tourne quand même', () => {
    let recu = null;
    const m = creerModuleMulti({ brancher: (jeu) => ((recu = jeu), { arreter: () => {} }), doc: document, fenetre: window });
    m.monter({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), joueur: { cap: 0, regard: 0 } });
    expect(recu.oeuvres()).toEqual([]);
    expect(recu.reveil).toBeUndefined();
    expect(recu.tactile).toBe(false);
    m.demonter();
  });

  it('avec le vrai client : la liste d’œuvres est relue après 2 s, et l’image dit s’il faut redessiner', () => {
    let maintenant = 0;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    let oeuvres = [];
    const lien = {};
    const m = creerModuleMulti({
      brancher: (jeu) =>
        brancherMulti(jeu, {
          reseau: ({ surMessage }) => ((lien.surMessage = surMessage), { envoyer: () => true, fermer: () => {}, suspendre: () => {}, reprendre: () => {} }),
          horloge: () => 1000,
          ajouterJeton: () => {},
          debloquerSucces: () => {},
        }),
      doc: document,
      horloge: () => maintenant,
      fenetre: { location: { search: '?multi=1' }, innerWidth: 800, innerHeight: 600, addEventListener: () => {}, removeEventListener: () => {} },
    });
    m.monter({ scene, camera, joueur: { cap: 0, regard: 0 }, torche: { allumee: false }, oeuvres: () => oeuvres });
    expect(m.surImage()).toBe(false); // personne : rien à redessiner
    lien.surMessage({ t: 'bienvenue', i: 1, nom: 'Luciole de miel', autres: [{ i: 2, nom: 'Luciole d’ambre', v: [0, 1.62, -3, 0, 0, 1] }] });
    expect(m.surImage()).toBe(true);
    // une salle chargée après le montage : son œuvre est connue pour le réveil commun
    oeuvres = [{ oeuvre: { id: 'trou-noir', titre: 'Trou noir' }, centre: new THREE.Vector3(0, 1.8, -5), rayon: 0.5 }];
    maintenant += DUREE_OEUVRES;
    lien.surMessage({ t: 'commun', o: 'trou-noir', i: [1, 2] });
    expect(document.querySelector('.multi-annonce').textContent).toContain('Trou noir');
    m.demonter();
  });
});
