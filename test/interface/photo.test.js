// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { capturer, couleursPhoto, dessinerCartouche, monterPhoto, nomFichier, TITRE } from '../../www/musee/interface/photo.js';

// une toile 2D qui note ce qu'on lui demande
const toile2d = () => {
  const appels = [];
  const c = { appels, measureText: (t) => ({ width: t.length * 7 }) };
  for (const m of ['fillRect', 'fillText', 'drawImage']) c[m] = (...a) => appels.push([m, ...a]);
  return c;
};
// le rendu du moteur, sans WebGL : une toile, et un rendu qui compte
const moteurFactice = () => {
  const gl = document.createElement('canvas');
  gl.width = 640;
  gl.height = 360;
  let ratio = 1;
  return {
    renderer: {
      domElement: gl,
      render: vi.fn(),
      getPixelRatio: () => ratio,
      setPixelRatio: vi.fn((r) => {
        ratio = r;
      }),
    },
    scene: {},
    camera: {},
  };
};

describe('la photo souvenir : l’image', () => {
  it('pose le cartouche en bas à gauche, avec la salle', () => {
    const c = toile2d();
    const r = dessinerCartouche(c, { largeur: 1920, hauteur: 1080, sousTitre: 'Espace', couleurs: { titre: 'serif' } });
    const textes = c.appels.filter((a) => a[0] === 'fillText').map((a) => a[1]);
    expect(textes).toEqual([TITRE, 'Espace']);
    expect(r.x).toBeGreaterThan(0);
    expect(r.y + r.h).toBeLessThan(1080);
    const sans = toile2d();
    dessinerCartouche(sans, { largeur: 300, hauteur: 200 });
    expect(sans.appels.filter((a) => a[0] === 'fillText')).toHaveLength(1);
  });

  it('nomme le fichier d’après la salle, sans accent', () => {
    expect(nomFichier('Savoir et numérique')).toBe('nuit-lucide-2046-savoir-et-numerique.png');
    expect(nomFichier('20 ans de Nuit de l’Info')).toBe('nuit-lucide-2046-20-ans-de-nuit-de-l-info.png');
    expect(nomFichier(null)).toBe('nuit-lucide-2046.png');
  });

  it('rend une fois de plus à pleine définition, copie, puis rend la définition d’avant', () => {
    const m = moteurFactice();
    const c2 = toile2d();
    const creer = document.createElement.bind(document);
    const doc = Object.create(document, {
      createElement: { value: (t) => (t === 'canvas' ? Object.assign(creer('canvas'), { getContext: () => c2 }) : creer(t)) },
    });
    const p = capturer({ ...m, doc, dpr: 2 });
    expect(m.renderer.render).toHaveBeenCalledWith(m.scene, m.camera);
    expect(m.renderer.setPixelRatio).toHaveBeenNthCalledWith(1, 2);
    expect(m.renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
    expect(c2.appels[0][0]).toBe('drawImage');
    expect(p.canvas.width).toBe(640);
    expect(capturer({ renderer: null })).toBeNull();
    // un rendu qui échoue ne casse rien
    m.renderer.render = () => {
      throw new Error('contexte perdu');
    };
    expect(capturer({ ...m, doc })).toBeNull();
    const sans2d = Object.create(document, { createElement: { value: (t) => Object.assign(creer(t), { getContext: () => null }) } });
    expect(capturer({ ...moteurFactice(), doc: sans2d })).toBeNull();
  });

  it('lit ses couleurs dans les jetons, avec un repli', () => {
    expect(couleursPhoto(null).lampe).toBe('#ffd49a');
    document.documentElement.style.setProperty('--lune', '#d9dfe8');
    expect(couleursPhoto(document).lune).toBe('#d9dfe8');
  });
});

describe('la photo souvenir : le mode', () => {
  let ligne;
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = '<canvas id="scene"></canvas><div class="ligne"></div>';
    ligne = document.querySelector('.ligne');
  });
  const URLFactice = { createObjectURL: vi.fn(() => 'blob:photo'), revokeObjectURL: vi.fn() };

  it('ne se monte pas sans conteneur', () => {
    expect(monterPhoto({ doc: document })).toBeNull();
  });

  it('P efface l’interface, P déclenche, l’aperçu s’ouvre et le lien se prépare', async () => {
    const m = moteurFactice();
    const canvas = document.querySelector('#scene');
    canvas.requestPointerLock = vi.fn(() => Promise.resolve());
    const p = monterPhoto({ doc: document, conteneur: ligne, rendu: () => m, salle: () => 'Espace', canvasJeu: canvas, URLImpl: URLFactice });
    expect(p.touche('x')).toBe(false);
    expect(p.touche('p')).toBe(true);
    expect(document.body.classList.contains('nl-photo')).toBe(true);
    expect(p.cadre.hidden).toBe(false);
    const toile = document.createElement('canvas');
    toile.getContext = () => toile2d();
    toile.toBlob = (fn) => fn(new Blob(['png']));
    const creer = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((t) => (t === 'canvas' ? toile : creer(t)));
    expect(await p.prendre()).toBe(true);
    document.createElement.mockRestore();
    expect(p.actif).toBe(false);
    expect(document.body.classList.contains('nl-photo')).toBe(false);
    expect(p.apercu.open).toBe(true);
    const lien = p.apercu.querySelector('[data-telecharger]');
    expect(lien.getAttribute('href')).toBe('blob:photo');
    expect(lien.download).toBe('nuit-lucide-2046-espace.png');
    expect(lien.hasAttribute('aria-disabled')).toBe(false);
    expect(p.apercu.querySelector('canvas').getAttribute('aria-label')).toContain('Espace');
    // une autre : retour au cadre ; retour : au musée, la souris reprise
    p.apercu.querySelector('[data-encore]').click();
    expect(p.actif).toBe(true);
    expect(URLFactice.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
    expect(p.touche('escape')).toBe(true);
    expect(p.touche('escape')).toBe(false);
    p.apercu.setAttribute('open', '');
    p.apercu.querySelector('[data-retour]').click();
    expect(canvas.requestPointerLock).toHaveBeenCalled();
  });

  it('sans rendu, ou sans PNG, le dit sans casser', async () => {
    const p = monterPhoto({ doc: document, conteneur: ligne, rendu: () => null, URLImpl: URLFactice, tactile: true });
    expect(p.cadre.querySelector('.nl-photo-aide').textContent).not.toContain('Échap');
    p.bouton.click();
    expect(p.actif).toBe(true);
    expect(await p.prendre()).toBe(false);
    const m = moteurFactice();
    const sansBlob = monterPhoto({ doc: document, conteneur: ligne, rendu: () => m, URLImpl: { createObjectURL: () => null } });
    const toile = document.createElement('canvas');
    toile.getContext = () => toile2d();
    toile.toBlob = (fn) => fn(null);
    const creer = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((t) => (t === 'canvas' ? toile : creer(t)));
    sansBlob.entrer();
    expect(sansBlob.entrer()).toBe(false);
    expect(await sansBlob.prendre()).toBe(false);
    toile.toBlob = undefined;
    expect(await sansBlob.prendre()).toBe(false);
    document.createElement.mockRestore();
    expect(sansBlob.apercu.querySelector('[data-telecharger]').textContent).toBe('Photo indisponible');
    sansBlob.demonter();
    expect(document.querySelector('.nl-photo-apercu')).not.toBeNull();
    p.demonter();
  });

  it('les boutons du cadre prennent la photo ou sortent', () => {
    const p = monterPhoto({ doc: document, conteneur: ligne, rendu: () => null, URLImpl: URLFactice });
    p.entrer();
    p.cadre.querySelector('[data-sortir]').click();
    expect(p.actif).toBe(false);
    p.entrer();
    p.cadre.querySelector('[data-prendre]').click();
    expect(p.actif).toBe(false);
    p.entrer();
    expect(p.touche('p')).toBe(true);
  });
});
