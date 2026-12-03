// @vitest-environment happy-dom
// Tests de www/scene3d.js avec un faux Three.js et une fausse fenêtre :
// pas de WebGL en test, on vérifie les décisions (repli, chargement, pause, arrêt).
import { describe, expect, it, vi } from 'vitest';
import { monterScene, raisonSansScene } from '../www/scene3d.js';

function fausseFenetre({ reduit = false, economie = false, webgl = true, resizeObserver = true } = {}) {
  const fenetre = {
    observateurs: [],
    matchMedia: (requete) => ({ matches: reduit && requete.includes('reduce') }),
    navigator: { connection: { saveData: economie } },
    document: { createElement: () => ({ getContext: () => (webgl ? {} : null) }) },
    devicePixelRatio: 3,
    IntersectionObserver: class {
      constructor(rappel) { this.rappel = rappel; fenetre.observateurs.push(this); }
      observe(cible) { this.cible = cible; }
      disconnect() { this.deconnecte = true; }
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  if (resizeObserver) {
    fenetre.ResizeObserver = class {
      constructor(rappel) { this.rappel = rappel; fenetre.redimension = this; }
      observe() {}
      disconnect() { this.deconnecte = true; }
    };
  }
  fenetre.voir = (visible) => fenetre.observateurs[0].rappel([{ isIntersecting: visible }]);
  return fenetre;
}

function fauxThree() {
  const THREE = {
    rendus: [],
    WebGLRenderer: class {
      constructor(options) { this.options = options; this.domElement = document.createElement('canvas'); this.images = 0; THREE.rendus.push(this); }
      setPixelRatio(ratio) { this.ratio = ratio; }
      setSize(largeur, hauteur) { this.taille = [largeur, hauteur]; }
      setAnimationLoop(boucle) { this.boucle = boucle; }
      render() { this.images += 1; }
      dispose() { this.libere = true; }
    },
    Scene: class { add() {} },
    PerspectiveCamera: class { updateProjectionMatrix() { this.misAJour = true; } },
  };
  return THREE;
}

const conteneur = () => {
  const div = document.createElement('div');
  div.innerHTML = '<img class="repli" alt="Scène">';
  document.body.append(div);
  return div;
};

describe('raisonSansScene', () => {
  it('respecte le mouvement réduit, l’économie de données et l’absence de WebGL', () => {
    expect(raisonSansScene(fausseFenetre({ reduit: true }))).toBe('mouvement-reduit');
    expect(raisonSansScene(fausseFenetre({ economie: true }))).toBe('economie-donnees');
    expect(raisonSansScene(fausseFenetre({ webgl: false }))).toBe('sans-webgl');
    expect(raisonSansScene(fausseFenetre())).toBeNull();
  });
});

describe('monterScene', () => {
  it('garde l’image de repli sans rien charger quand la 3D est à éviter', async () => {
    const charger = vi.fn();
    const div = conteneur();
    const scene = monterScene(div, () => {}, { charger, fenetre: fausseFenetre({ reduit: true }) });
    await scene.pret();
    scene.arreter();
    expect(div.dataset.scene3d).toBe('mouvement-reduit');
    expect(charger).not.toHaveBeenCalled();
    expect(div.querySelector('img.repli')).not.toBeNull();
  });

  it('charge Three.js seulement quand la scène devient visible, puis anime', async () => {
    const THREE = fauxThree();
    const charger = vi.fn(async () => THREE);
    const fenetre = fausseFenetre();
    const animer = vi.fn();
    const construire = vi.fn(() => animer);
    const div = conteneur();
    const scene = monterScene(div, construire, { charger, fenetre });

    expect(charger).not.toHaveBeenCalled();
    fenetre.voir(true);
    await scene.pret();

    const rendu = THREE.rendus[0];
    expect(charger).toHaveBeenCalledTimes(1);
    expect(div.dataset.scene3d).toBe('active');
    expect(rendu.ratio).toBe(2);
    expect(rendu.options.powerPreference).toBe('low-power');
    expect(div.querySelector('canvas').getAttribute('aria-hidden')).toBe('true');
    expect(construire).toHaveBeenCalledWith(expect.objectContaining({ THREE, conteneur: div }));

    rendu.boucle(16);
    expect(animer).toHaveBeenCalledWith(16);
    expect(rendu.images).toBe(1);

    fenetre.redimension.rappel();
    expect(rendu.taille).toEqual([1, 1]);
  });

  it('met l’animation en pause hors écran et la reprend au retour', async () => {
    const THREE = fauxThree();
    const fenetre = fausseFenetre();
    const scene = monterScene(conteneur(), () => undefined, { charger: async () => THREE, fenetre });
    fenetre.voir(true);
    await scene.pret();
    const rendu = THREE.rendus[0];

    fenetre.voir(false);
    expect(rendu.boucle).toBeNull();
    fenetre.voir(true);
    expect(typeof rendu.boucle).toBe('function');
    rendu.boucle(32);
    expect(rendu.images).toBe(1);
  });

  it('libère tout à l’arrêt', async () => {
    const THREE = fauxThree();
    const fenetre = fausseFenetre();
    const div = conteneur();
    const scene = monterScene(div, () => {}, { charger: async () => THREE, fenetre });
    fenetre.voir(true);
    await scene.pret();
    scene.arreter();

    expect(THREE.rendus[0].libere).toBe(true);
    expect(div.querySelector('canvas')).toBeNull();
    expect(fenetre.observateurs[0].deconnecte).toBe(true);
    expect(fenetre.redimension.deconnecte).toBe(true);
  });

  it('ne monte rien si on arrête pendant le chargement', async () => {
    const THREE = fauxThree();
    const fenetre = fausseFenetre();
    const div = conteneur();
    const scene = monterScene(div, () => {}, { charger: async () => THREE, fenetre });
    fenetre.voir(true);
    scene.arreter();
    await scene.pret();
    expect(THREE.rendus).toHaveLength(0);
    expect(div.querySelector('canvas')).toBeNull();
  });

  it('garde l’image de repli si Three.js ne se charge pas', async () => {
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fenetre = fausseFenetre();
    const div = conteneur();
    const scene = monterScene(div, () => {}, { charger: async () => { throw new Error('réseau'); }, fenetre });
    fenetre.voir(true);
    await scene.pret();
    expect(div.dataset.scene3d).toBe('erreur');
    expect(avertir).toHaveBeenCalled();
    avertir.mockRestore();
  });

  it('suit le redimensionnement de la fenêtre sans ResizeObserver', async () => {
    const THREE = fauxThree();
    const fenetre = fausseFenetre({ resizeObserver: false });
    const scene = monterScene(conteneur(), () => {}, { charger: async () => THREE, fenetre });
    fenetre.voir(true);
    await scene.pret();
    expect(fenetre.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    scene.arreter();
    expect(fenetre.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
