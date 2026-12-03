// La lampe du visiteur. Elle suit le pointeur, le doigt ou le focus clavier et
// réveille ce qu'elle éclaire. Chaque élément [data-reveil] passe par trois états :
// « endormi », « eclaire » (sous la lampe) puis « reveille » s'il reste éclairé
// assez longtemps. Le réveil émet l'événement « souvenir-reveille », le même que
// celui du musée en 3D : compteur, jetons de la machine et lucioles l'écoutent.

export const LISSAGE = 0.18;
export const DUREE_REVEIL_MS = 1500;
const SEUIL_ARRET = 0.5;

// Distance d'un point au bord d'un rectangle (0 si le point est dedans).
export function distanceAuRect(x, y, r) {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}

export function mouvementReduit(fenetre = globalThis) {
  return Boolean(fenetre.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function creerLampe(racine, options = {}) {
  const {
    rayon = 160,
    reduit = mouvementReduit(),
    dureeReveil = DUREE_REVEIL_MS,
    maintenant = () => performance.now(),
    planifier = (f) => requestAnimationFrame(f),
    // Appelée à chaque image où la lampe bouge (les lucioles s'en servent).
    surDeplacement = () => {},
  } = options;

  const depart = racine.getBoundingClientRect();
  let x = depart.left + depart.width / 2;
  let y = depart.top + depart.height / 2;
  let cx = x;
  let cy = y;
  let allumee = false;
  let prevue = false;
  const debuts = new Map();

  const cibles = () => racine.querySelectorAll('[data-reveil]');
  for (const el of cibles()) el.dataset.etat ??= 'endormi';
  racine.dataset.lampe ??= 'eteinte';

  function poser() {
    const r = racine.getBoundingClientRect();
    racine.style.setProperty('--lx', `${Math.round(x - r.left)}px`);
    racine.style.setProperty('--ly', `${Math.round(y - r.top)}px`);
  }

  function reveiller(el) {
    debuts.delete(el);
    el.dataset.etat = 'reveille';
    el.dispatchEvent(new CustomEvent('souvenir-reveille', { bubbles: true, detail: { id: el.dataset.reveil } }));
  }

  function eclaire(el) {
    const focus = el.ownerDocument.activeElement;
    if (focus && focus !== el.ownerDocument.body && el.contains(focus)) return true;
    return allumee && distanceAuRect(x, y, el.getBoundingClientRect()) <= rayon / 2;
  }

  // Renvoie vrai tant qu'un élément éclairé attend son réveil.
  function examiner(t) {
    let attente = false;
    for (const el of cibles()) {
      if (el.dataset.etat === 'reveille') continue;
      if (!eclaire(el)) {
        if (debuts.delete(el)) el.dataset.etat = 'endormi';
        continue;
      }
      if (!debuts.has(el)) {
        debuts.set(el, t);
        el.dataset.etat = 'eclaire';
      }
      if (t - debuts.get(el) >= dureeReveil) reveiller(el);
      else attente = true;
    }
    return attente;
  }

  function image() {
    prevue = false;
    const k = reduit ? 1 : LISSAGE;
    x += (cx - x) * k;
    y += (cy - y) * k;
    const bouge = Math.abs(cx - x) > SEUIL_ARRET || Math.abs(cy - y) > SEUIL_ARRET;
    if (!bouge) {
      x = cx;
      y = cy;
    }
    poser();
    surDeplacement(x, y, allumee);
    const attente = examiner(maintenant());
    if (bouge || attente) demander();
  }

  function demander() {
    if (prevue) return;
    prevue = true;
    planifier(image);
  }

  function viser(nx, ny) {
    cx = nx;
    cy = ny;
    if (!allumee) {
      allumee = true;
      if (racine.dataset.lampe !== 'plein-feu') racine.dataset.lampe = 'allumee';
    }
    demander();
  }

  function eteindre() {
    allumee = false;
    if (racine.dataset.lampe !== 'plein-feu') racine.dataset.lampe = 'eteinte';
    demander();
  }

  function toutEclairer() {
    racine.dataset.lampe = 'plein-feu';
    for (const el of cibles()) if (el.dataset.etat !== 'reveille') reveiller(el);
  }

  const surPointeur = (e) => viser(e.clientX, e.clientY);
  const surFocus = (e) => {
    const r = e.target.getBoundingClientRect();
    viser(r.left + r.width / 2, r.top + r.height / 2);
  };
  racine.addEventListener('pointermove', surPointeur, { passive: true });
  racine.addEventListener('pointerdown', surPointeur, { passive: true });
  racine.addEventListener('pointerleave', eteindre);
  racine.addEventListener('focusin', surFocus);
  racine.addEventListener('focusout', demander);

  function detruire() {
    racine.removeEventListener('pointermove', surPointeur);
    racine.removeEventListener('pointerdown', surPointeur);
    racine.removeEventListener('pointerleave', eteindre);
    racine.removeEventListener('focusin', surFocus);
    racine.removeEventListener('focusout', demander);
  }

  return {
    viser,
    eteindre,
    toutEclairer,
    detruire,
    get position() {
      return { x, y, allumee };
    },
  };
}
