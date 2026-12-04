// Le plan du musée (touche M, ou le bouton « Plan ») : les salles, celles déjà visitées, les souvenirs réveillés par
// salle, les lucioles retrouvées, et le visiteur avec son regard. Un clic sur une salle déjà visitée y emmène, après
// un fondu rapide. Dessiné en canvas 2D à l'ouverture et à chaque changement, jamais quand le plan est fermé.
import { GALERIE, HALL } from '../moteur/plan.js';
import { compterParSalle, zoneIci } from './suivi.js';
import { tr } from './textes.js';

export const CLE_LUCIOLES = 'nl-lucioles';
export const TOTAL_LUCIOLES = 20;
// on arrive 1,6 m après la porte, face à la salle
export const RECUL = 1.6;
export const FONDU_MS = 170;
const MARGE = 16;

// le hall, la galerie, puis les salles du plan
export function zonesDuPlan(plan, lang = 'fr') {
  return [
    { ...HALL, nom: tr(lang, 'Le hall') },
    { ...GALERIE, nom: tr(lang, GALERIE.nom ?? 'La grande galerie') },
    ...(plan?.places ?? []),
  ];
}

// où poser le visiteur qui va dans une salle : juste après sa porte, le regard vers le fond
export function pointEntree(z) {
  if (z.id === 'hall') return { x: 0, z: 7.2, yaw: 0 };
  if (z.id === 'galerie') return { x: 0, z: GALERIE.z1 - 2, yaw: 0 };
  const cx = (z.x0 + z.x1) / 2;
  const cz = (z.z0 + z.z1) / 2;
  const p = z.porte;
  if (!p) return { x: cx, z: cz, yaw: 0 };
  let dx = 0;
  let dz = 0;
  if (p.axe === 'z') dx = Math.sign(cx - p.x) || 1;
  else dz = Math.sign(cz - p.z) || -1;
  // même repère que la caméra : cap 0 vers -z
  return { x: p.x + dx * RECUL, z: p.z + dz * RECUL, yaw: Math.atan2(-dx, -dz) };
}

export function bornes(zones) {
  const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const z of zones) {
    b.x0 = Math.min(b.x0, z.x0);
    b.x1 = Math.max(b.x1, z.x1);
    b.z0 = Math.min(b.z0, z.z0);
    b.z1 = Math.max(b.z1, z.z1);
  }
  return b;
}

// Le musée est long du sud au nord. Sur une toile large (ordinateur), le plan est couché : le nord à droite et l'est
// en bas (un quart de tour, sans miroir), u = -z vers la droite, v = x vers le bas. Sur une toile haute (téléphone
// en portrait), le nord est en haut : u = x, v = z.
export function cadrer(b, largeur, hauteur, marge = MARGE) {
  const couche = largeur >= hauteur;
  const lu = couche ? b.z1 - b.z0 : b.x1 - b.x0;
  const lv = couche ? b.x1 - b.x0 : b.z1 - b.z0;
  const s = Math.max(0.01, Math.min((largeur - 2 * marge) / lu, (hauteur - 2 * marge) / lv));
  if (!couche) return { couche, s, ox: (largeur - lu * s) / 2 - b.x0 * s, oy: (hauteur - lv * s) / 2 - b.z0 * s };
  return { couche, s, ox: (largeur - lu * s) / 2 + b.z1 * s, oy: (hauteur - lv * s) / 2 - b.x0 * s };
}

export const versEcran = (c, x, z) => (c.couche ? [c.ox - z * c.s, c.oy + x * c.s] : [c.ox + x * c.s, c.oy + z * c.s]);
export const versMonde = (c, u, v) => (c.couche ? [(v - c.oy) / c.s, (c.ox - u) / c.s] : [(u - c.ox) / c.s, (v - c.oy) / c.s]);

// une zone du monde → son rectangle sur la toile [x, y, largeur, hauteur]
export function rectEcran(c, z) {
  if (c.couche) return [c.ox - z.z1 * c.s, c.oy + z.x0 * c.s, (z.z1 - z.z0) * c.s, (z.x1 - z.x0) * c.s];
  return [c.ox + z.x0 * c.s, c.oy + z.z0 * c.s, (z.x1 - z.x0) * c.s, (z.z1 - z.z0) * c.s];
}

// le regard (-sin cap, -cos cap) dans le monde, en angle sur la toile
export const angleEcran = (c, cap) => (c.couche ? -cap : Math.atan2(-Math.cos(cap), -Math.sin(cap)));

export function lireLucioles(stockage) {
  try {
    const t = JSON.parse(stockage?.getItem(CLE_LUCIOLES) ?? '[]');
    return new Set(Array.isArray(t) ? t.map(String) : []);
  } catch {
    return new Set();
  }
}

// les couleurs et la police, lues dans les jetons de la page
export function couleursDe(doc) {
  const st = doc?.defaultView?.getComputedStyle?.(doc.documentElement);
  const v = (n) => st?.getPropertyValue(n)?.trim() || null;
  return {
    fond: v('--nuit-800'),
    sombre: v('--nuit-900'),
    salle: v('--nuit-700'),
    filet: v('--nuit-500'),
    brume: v('--brume'),
    lune: v('--lune'),
    lampe: v('--lampe'),
    luciole: v('--luciole'),
    police: v('--police-texte'),
  };
}

// raccourcit un texte à la largeur donnée
function ajuster(c2d, texte, largeur) {
  if (c2d.measureText(texte).width <= largeur) return texte;
  let t = texte;
  while (t.length > 1 && c2d.measureText(`${t}…`).width > largeur) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export function dessinerPlan(c2d, { largeur, hauteur, dpr = 1, zones, visitees, zone, compte, joueur, lucioles = [], couleurs }) {
  const k = couleurs;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  c2d.fillStyle = k.fond;
  c2d.fillRect(0, 0, largeur, hauteur);
  const cadre = cadrer(bornes(zones), largeur, hauteur);
  const { s } = cadre;
  const taille = Math.max(10, Math.min(13, s * 1.6));
  c2d.textBaseline = 'middle';
  c2d.textAlign = 'center';
  for (const z of zones) {
    const vue = visitees.has(z.id);
    const [x, y, l, h] = rectEcran(cadre, z);
    c2d.fillStyle = vue ? k.salle : k.sombre;
    c2d.fillRect(x, y, l, h);
    c2d.lineWidth = z.id === zone ? 2 : 1;
    c2d.strokeStyle = z.id === zone ? k.lampe : vue ? k.brume : k.filet;
    c2d.strokeRect(x + 0.5, y + 0.5, l - 1, h - 1);
    if (l < 28 || h < 18) continue;
    const c = compte.get(z.id);
    c2d.font = `${taille}px ${k.police}`;
    c2d.fillStyle = vue ? k.lune : k.brume;
    const nom = ajuster(c2d, z.nom ?? z.id, l - 8);
    const avecCompte = vue && c?.total;
    c2d.fillText(nom, x + l / 2, y + h / 2 - (avecCompte ? taille * 0.65 : 0));
    if (avecCompte) {
      c2d.fillStyle = c.reveillees ? k.lampe : k.brume;
      c2d.fillText(`${c.reveillees}/${c.total}`, x + l / 2, y + h / 2 + taille * 0.7);
    }
  }
  // les lucioles retrouvées : leur couleur, et elle seule
  c2d.fillStyle = k.luciole;
  for (const [x, z] of lucioles) {
    c2d.beginPath();
    const [u, v] = versEcran(cadre, x, z);
    c2d.arc(u, v, 2.5, 0, Math.PI * 2);
    c2d.fill();
  }
  // le visiteur : un point de lumière et le cône de sa lampe
  if (joueur) {
    const [px, py] = versEcran(cadre, joueur.x, joueur.z);
    const a = angleEcran(cadre, joueur.cap);
    c2d.globalAlpha = 0.35;
    c2d.fillStyle = k.lampe;
    c2d.beginPath();
    c2d.moveTo(px, py);
    c2d.arc(px, py, Math.max(18, s * 4), a - 0.45, a + 0.45);
    c2d.closePath();
    c2d.fill();
    c2d.globalAlpha = 1;
    c2d.beginPath();
    c2d.arc(px, py, 4, 0, Math.PI * 2);
    c2d.fill();
  }
  return cadre;
}

export function monterCarte({
  doc = globalThis.document,
  conteneur,
  suivi,
  planDe = () => null,
  joueur = () => null,
  aller = null,
  stockage = globalThis.localStorage,
  tactile = Boolean(doc?.body?.classList?.contains('tactile')),
  calme = () => false,
  canvasJeu = doc?.querySelector?.('#scene'),
  minuterie = globalThis.setTimeout,
  lang = 'fr',
} = {}) {
  if (!conteneur || !suivi) return null;
  const T = (phrase, v) => tr(lang, phrase, v);
  const bouton = doc.createElement('button');
  bouton.type = 'button';
  bouton.className = 'nl-plan-bouton';
  bouton.textContent = T('Plan');
  if (!tactile) bouton.title = T('Plan du musée (M)');
  bouton.setAttribute('aria-haspopup', 'dialog');
  bouton.setAttribute('aria-keyshortcuts', 'M');
  conteneur.append(bouton);

  const dialogue = doc.createElement('dialog');
  dialogue.className = 'nl-dialogue nl-carte';
  dialogue.setAttribute('aria-labelledby', 'nl-carte-titre');
  dialogue.setAttribute('aria-modal', 'true');
  if (lang === 'en') dialogue.lang = 'en';
  dialogue.innerHTML = `<h2 id="nl-carte-titre" class="nl-titre">${T('Plan du musée')}</h2>
    <p class="nl-aide"></p>
    <div class="nl-carte-corps">
      <canvas class="nl-carte-toile" aria-hidden="true"></canvas>
      <ul class="nl-carte-salles" aria-label="${T('Salles du musée')}"></ul>
    </div>
    <p class="nl-actions"><button type="button" class="bouton-second" data-fermer>${T('Fermer')}</button></p>`;
  dialogue.querySelector('.nl-aide').textContent = tactile
    ? T('Touche une salle déjà visitée pour y retourner.')
    : T('Clique une salle déjà visitée pour y retourner. M ou Échap pour fermer.');
  doc.body.append(dialogue);
  const toile = dialogue.querySelector('canvas');
  const liste = dialogue.querySelector('.nl-carte-salles');
  const fondu = doc.createElement('div');
  fondu.className = 'nl-fondu';
  fondu.setAttribute('aria-hidden', 'true');
  doc.body.append(fondu);
  let cadre = null;
  let zones = [];

  const ouvert = () => Boolean(dialogue.open);
  const reprendreSouris = () => {
    if (tactile) return;
    try {
      canvasJeu?.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      // refusé : un clic sur la scène la reprendra
    }
  };

  const remplirListe = (compte, lucioles) => {
    liste.textContent = '';
    for (const z of zones) {
      const li = doc.createElement('li');
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.zone = z.id;
      const vue = suivi.visitees.has(z.id);
      const ici = z.id === suivi.zone;
      const c = compte.get(z.id);
      const detail = ici ? T('tu es ici') : vue ? (c?.total ? T('{r} / {t} souvenirs', { r: c.reveillees, t: c.total }) : T('visitée')) : T('pas encore visitée');
      b.textContent = `${z.nom ?? z.id} · ${detail}`;
      b.disabled = ici || !vue || !aller;
      if (ici) b.setAttribute('aria-current', 'location');
      li.append(b);
      liste.append(li);
    }
    const li = doc.createElement('li');
    li.className = 'nl-carte-lucioles';
    li.textContent = T('Lucioles retrouvées : {n} / {t}', { n: lucioles, t: TOTAL_LUCIOLES });
    liste.append(li);
  };

  const dessiner = () => {
    if (!ouvert()) return false;
    const plan = planDe();
    zones = zonesDuPlan(plan, lang);
    const compte = compterParSalle(plan, suivi.reveillees);
    const trouvees = lireLucioles(stockage);
    const points = (plan?.lucioles ?? []).filter((l) => trouvees.has(String(l.annee))).map((l) => [l.position[0], l.position[2]]);
    remplirListe(compte, trouvees.size);
    const largeur = toile.clientWidth || 480;
    const hauteur = toile.clientHeight || 480;
    const dpr = Math.min(2, doc.defaultView?.devicePixelRatio || 1);
    toile.width = Math.round(largeur * dpr);
    toile.height = Math.round(hauteur * dpr);
    const c2d = toile.getContext?.('2d');
    if (!c2d) return false;
    const j = joueur();
    cadre = dessinerPlan(c2d, {
      largeur,
      hauteur,
      dpr,
      zones,
      visitees: suivi.visitees,
      zone: suivi.zone,
      compte,
      joueur: j,
      lucioles: points,
      couleurs: couleursDe(doc),
    });
    return true;
  };

  const ouvrir = () => {
    if (ouvert()) return false;
    if (doc.pointerLockElement) doc.exitPointerLock?.();
    if (typeof dialogue.showModal === 'function') dialogue.showModal();
    else dialogue.setAttribute('open', '');
    dessiner();
    // la toile n'a sa vraie taille qu'une fois la fenêtre mise en page : on redessine à l'image suivante
    doc.defaultView?.requestAnimationFrame?.(() => dessiner());
    return true;
  };
  const fermer = ({ souris = false } = {}) => {
    if (!ouvert()) return false;
    if (typeof dialogue.close === 'function') dialogue.close();
    else dialogue.removeAttribute('open');
    if (souris) reprendreSouris();
    return true;
  };
  const basculer = (o) => (ouvert() ? fermer(o) : ouvrir());

  // aller dans une salle : fondu au noir, on y est, le noir se lève
  const allerA = (id) => {
    const z = zones.find((v) => v.id === id);
    if (!z || !aller || !suivi.visitees.has(id) || id === suivi.zone) return false;
    const p = pointEntree(z);
    fermer({ souris: true });
    if (calme()) {
      aller(p);
      return true;
    }
    fondu.classList.add('actif');
    minuterie(() => {
      aller(p);
      fondu.classList.remove('actif');
    }, FONDU_MS);
    return true;
  };

  liste.addEventListener('click', (e) => {
    const id = e.target?.closest?.('button[data-zone]')?.dataset.zone;
    if (id) allerA(id);
  });
  toile.addEventListener('click', (e) => {
    if (!cadre) return;
    const r = toile.getBoundingClientRect();
    const [x, z] = versMonde(cadre, e.clientX - r.left, e.clientY - r.top);
    const id = zoneIci(x, z, planDe()?.places ?? []);
    if (id) allerA(id);
  });
  dialogue.querySelector('[data-fermer]').addEventListener('click', () => fermer({ souris: true }));
  dialogue.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (String(e.key).toLowerCase() === 'm' && !e.repeat) {
      e.preventDefault();
      fermer({ souris: true });
    }
  });
  bouton.addEventListener('click', () => basculer());
  const surReveil = () => dessiner();
  const desabonner = suivi.surChangement(surReveil);
  const fenetre = doc.defaultView;
  fenetre?.addEventListener('resize', surReveil);

  return {
    bouton,
    dialogue,
    ouvrir,
    fermer,
    basculer,
    dessiner,
    allerA,
    get ouvert() {
      return ouvert();
    },
    demonter() {
      desabonner();
      fenetre?.removeEventListener('resize', surReveil);
      fermer();
      bouton.remove();
      dialogue.remove();
      fondu.remove();
    },
  };
}
