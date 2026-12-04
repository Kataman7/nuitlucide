// Le mode photo souvenir (touche P, ou le bouton « Photo ») : l'interface s'efface, un cadre aide à poser la scène à
// la lampe, puis une image PNG avec un petit cartouche « Nuit Lucide · 2046 », à télécharger. Tout se passe dans le
// navigateur : rien n'est envoyé.

import { tr } from './textes.js';

export const TITRE = 'Nuit Lucide · 2046';

// le cartouche, en bas à gauche, à l'échelle de l'image
export function dessinerCartouche(c2d, { largeur, hauteur, sousTitre = '', couleurs = {} }) {
  const u = Math.max(1, Math.round(Math.min(largeur, hauteur) / 360));
  const taille = 11 * u;
  const marge = 12 * u;
  const pad = 8 * u;
  c2d.font = `${taille}px ${couleurs.titre ?? 'sans-serif'}`;
  const l1 = c2d.measureText(TITRE).width;
  c2d.font = `${Math.round(taille * 0.78)}px ${couleurs.texte ?? 'sans-serif'}`;
  const l2 = sousTitre ? c2d.measureText(sousTitre).width : 0;
  const l = Math.ceil(Math.max(l1, l2)) + 2 * pad;
  const h = Math.ceil(taille * (sousTitre ? 2.4 : 1.2)) + 2 * pad;
  const x = marge;
  const y = hauteur - marge - h;
  c2d.globalAlpha = 0.88;
  c2d.fillStyle = couleurs.plaque ?? '#000';
  c2d.fillRect(x, y, l, h);
  c2d.globalAlpha = 1;
  c2d.fillStyle = couleurs.lampe ?? '#fff';
  c2d.fillRect(x, y, Math.max(1, Math.round(u * 1.5)), h);
  c2d.textBaseline = 'top';
  c2d.textAlign = 'left';
  c2d.font = `${taille}px ${couleurs.titre ?? 'sans-serif'}`;
  c2d.fillStyle = couleurs.lune ?? '#fff';
  c2d.fillText(TITRE, x + pad, y + pad);
  if (sousTitre) {
    c2d.font = `${Math.round(taille * 0.78)}px ${couleurs.texte ?? 'sans-serif'}`;
    c2d.fillStyle = couleurs.brume ?? '#ccc';
    c2d.fillText(sousTitre, x + pad, y + pad + taille * 1.45);
  }
  return { x, y, l, h };
}

// le nom du fichier : nuit-lucide-2046-<salle>.png, sans accent ni espace
export function nomFichier(salle) {
  const s = String(salle ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `nuit-lucide-2046${s ? `-${s}` : ''}.png`;
}

// une image nette de la scène : un rendu de plus, à la pleine définition de l'écran, copié aussitôt (avant que le
// navigateur n'efface le tampon de dessin)
export function capturer({ renderer, scene, camera, doc = globalThis.document, dpr = 1 }) {
  const gl = renderer?.domElement;
  if (!gl || !scene || !camera) return null;
  const avant = renderer.getPixelRatio?.() ?? dpr;
  const plein = Math.min(2, Math.max(avant, dpr));
  try {
    if (plein !== avant) renderer.setPixelRatio(plein);
    renderer.render(scene, camera);
    const c = doc.createElement('canvas');
    c.width = gl.width;
    c.height = gl.height;
    const c2d = c.getContext('2d');
    if (!c2d) return null;
    c2d.drawImage(gl, 0, 0);
    return { canvas: c, c2d };
  } catch {
    return null;
  } finally {
    if (plein !== avant) renderer.setPixelRatio(avant);
  }
}

export function couleursPhoto(doc) {
  const st = doc?.defaultView?.getComputedStyle?.(doc.documentElement);
  const v = (n, d) => st?.getPropertyValue(n)?.trim() || d;
  return {
    plaque: v('--nuit-700', '#121826'),
    lune: v('--lune', '#d9dfe8'),
    brume: v('--brume', '#8d98ac'),
    lampe: v('--lampe', '#ffd49a'),
    titre: v('--police-titre', 'sans-serif'),
    texte: v('--police-texte', 'sans-serif'),
  };
}

export function monterPhoto({
  doc = globalThis.document,
  conteneur,
  rendu = () => null,
  salle = () => null,
  tactile = Boolean(doc?.body?.classList?.contains('tactile')),
  canvasJeu = doc?.querySelector?.('#scene'),
  URLImpl = globalThis.URL,
  lang = 'fr',
} = {}) {
  if (!conteneur) return null;
  const T = (phrase, v) => tr(lang, phrase, v);
  const bouton = doc.createElement('button');
  bouton.type = 'button';
  bouton.className = 'nl-photo-bouton';
  bouton.textContent = T('Photo');
  if (!tactile) bouton.title = T('Photo souvenir (P)');
  bouton.setAttribute('aria-keyshortcuts', 'P');
  conteneur.append(bouton);

  // le cadre de prise de vue : les tiers, et une barre d'aide
  const cadre = doc.createElement('div');
  cadre.className = 'nl-photo-cadre';
  cadre.hidden = true;
  cadre.innerHTML = `<div class="nl-photo-tiers" aria-hidden="true"></div>
    <div class="nl-photo-barre" role="group" aria-label="${T('Mode photo')}">
      <span class="nl-photo-aide" role="status" aria-live="polite"></span>
      <button type="button" class="bouton" data-prendre>${T('Prendre la photo')}</button>
      <button type="button" class="bouton-second" data-sortir>${T('Sortir')}</button>
    </div>`;
  if (lang === 'en') cadre.lang = 'en';
  cadre.querySelector('.nl-photo-aide').textContent = tactile
    ? T('Cadre ton souvenir à la lampe.')
    : T('Cadre ton souvenir à la lampe. P : prendre la photo · Échap : sortir.');
  doc.body.append(cadre);

  const apercu = doc.createElement('dialog');
  apercu.className = 'nl-dialogue nl-photo-apercu';
  apercu.setAttribute('aria-labelledby', 'nl-photo-titre');
  apercu.setAttribute('aria-modal', 'true');
  if (lang === 'en') apercu.lang = 'en';
  apercu.innerHTML = `<h2 id="nl-photo-titre" class="nl-titre">${T('Ton souvenir')}</h2>
    <div class="nl-photo-vue"></div>
    <p class="nl-actions">
      <button type="button" class="bouton-second" data-encore>${T('Une autre')}</button>
      <button type="button" class="bouton-second" data-retour>${T('Retour au musée')}</button>
      <a class="bouton" data-telecharger aria-disabled="true">${T('Préparation…')}</a>
    </p>`;
  doc.body.append(apercu);
  const vue = apercu.querySelector('.nl-photo-vue');
  const lien = apercu.querySelector('[data-telecharger]');
  let actif = false;
  let url = null;

  const reprendreSouris = () => {
    if (tactile) return;
    try {
      canvasJeu?.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      // un clic sur la scène la reprendra
    }
  };
  const liberer = () => {
    if (url) URLImpl?.revokeObjectURL?.(url);
    url = null;
    lien.removeAttribute('href');
    lien.setAttribute('aria-disabled', 'true');
    lien.textContent = T('Préparation…');
  };
  const entrer = () => {
    if (actif) return false;
    actif = true;
    doc.body.classList.add('nl-photo');
    cadre.hidden = false;
    return true;
  };
  const sortir = ({ souris = false } = {}) => {
    if (!actif) return false;
    actif = false;
    doc.body.classList.remove('nl-photo');
    cadre.hidden = true;
    if (souris) reprendreSouris();
    return true;
  };
  const fermerApercu = () => {
    if (apercu.open && typeof apercu.close === 'function') apercu.close();
    apercu.removeAttribute('open');
    liberer();
  };
  // l'aperçu s'ouvre aussitôt avec la toile elle-même ; le lien s'active quand le PNG est prêt (l'encodage prend
  // parfois une seconde)
  const montrer = (toile, nom) => {
    liberer();
    toile.className = 'nl-photo-image';
    toile.setAttribute('role', 'img');
    toile.setAttribute('aria-label', nom ? T('Photo souvenir : {nom}, avec le cartouche {titre}', { nom, titre: TITRE }) : T('Photo souvenir, avec le cartouche {titre}', { titre: TITRE }));
    vue.replaceChildren(toile);
    if (doc.pointerLockElement) doc.exitPointerLock?.();
    if (typeof apercu.showModal === 'function') apercu.showModal();
    else apercu.setAttribute('open', '');
  };
  const pret = (blob, nom) => {
    url = blob ? (URLImpl?.createObjectURL?.(blob) ?? null) : null;
    if (!url) {
      lien.textContent = T('Photo indisponible');
      return false;
    }
    lien.href = url;
    lien.download = nomFichier(nom);
    lien.removeAttribute('aria-disabled');
    lien.textContent = T('Télécharger');
    return true;
  };
  // déclencher : rendu, cartouche, aperçu, PNG ; rend une promesse (vrai quand le PNG est prêt à télécharger)
  const prendre = () => {
    const r = rendu();
    const prise = r ? capturer({ ...r, doc, dpr: doc.defaultView?.devicePixelRatio ?? 1 }) : null;
    sortir();
    if (!prise) return Promise.resolve(false);
    const nom = salle();
    dessinerCartouche(prise.c2d, { largeur: prise.canvas.width, hauteur: prise.canvas.height, sousTitre: nom ?? '', couleurs: couleursPhoto(doc) });
    montrer(prise.canvas, nom);
    return new Promise((ok) => {
      if (typeof prise.canvas.toBlob !== 'function') return ok(pret(null, nom));
      prise.canvas.toBlob((blob) => ok(pret(blob, nom)), 'image/png');
    });
  };

  bouton.addEventListener('click', () => entrer());
  cadre.querySelector('[data-prendre]').addEventListener('click', () => void prendre());
  cadre.querySelector('[data-sortir]').addEventListener('click', () => sortir({ souris: true }));
  apercu.querySelector('[data-encore]').addEventListener('click', () => {
    fermerApercu();
    entrer();
    reprendreSouris();
  });
  apercu.querySelector('[data-retour]').addEventListener('click', () => {
    fermerApercu();
    reprendreSouris();
  });
  apercu.addEventListener('close', liberer);
  apercu.addEventListener('keydown', (e) => e.stopPropagation());

  return {
    bouton,
    cadre,
    apercu,
    entrer,
    sortir,
    prendre,
    // P : entrer, puis déclencher ; Échap : sortir
    touche(k) {
      if (k === 'p') return actif ? (void prendre(), true) : entrer();
      if (k === 'escape') return sortir();
      return false;
    },
    get actif() {
      return actif;
    },
    demonter() {
      sortir();
      fermerApercu();
      bouton.remove();
      cadre.remove();
      apercu.remove();
    },
  };
}
