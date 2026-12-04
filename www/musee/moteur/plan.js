// Le plan du musée, sans WebGL : salles, galerie, portes, murs, places des œuvres, des lucioles et des bornes.
// Plan par défaut : le hall au sud (0, 0) ; au nord, une grande galerie bordée de huit salles (ouest et est en
// alternance, dans l'ordre de salles.json) ; la salle des 20 ans de Nuit de l'Info ferme la galerie au nord.
// salles.json peut tout préciser champ par champ dans `disposition` (centre, taille, hauteur, oeuvres, lucioles, ambiance).
// Repère : x vers l'est, z vers le sud ; une orientation est l'angle (radians) dont on tourne +z autour de y.

export const EPAISSEUR = 0.3;
export const LARGEUR_PORTE = 2.6;
export const HAUTEUR_PORTE = 3.4;
export const HALL = { id: 'hall', x0: -7, x1: 7, z0: -9, z1: 9, hauteur: 6.5 };
export const GALERIE = { id: 'galerie', nom: 'La grande galerie', x0: -3, x1: 3, z0: -57, z1: -9, hauteur: 5.2 };
const SALLE = { profondeur: 14, longueur: 11, pas: 12, hauteur: 5 };
const FINALE = { x0: -8, x1: 8, z0: -73, z1: -57, hauteur: 6 };
// la baie d'observation (id « baie ») : au-delà de la salle des 20 ans, centrée sur elle, on y entre par son mur nord ;
// au nord, une vitre de toute la largeur (entre deux piliers, au-dessus d'une allège) donne sur la Terre
export const BAIE = { largeur: 22, profondeur: 20, hauteur: 8, pilier: 1.5, allege: 0.9 };
// l'aile du casino (id « casino ») : derrière la salle de la machine à souvenirs, par une porte au fond de celle-ci
export const AILE = { hote: 'machine', largeur: 20, profondeur: 14, hauteur: 6 };
// œuvres exposées dans le hall (et nulle part ailleurs)
export const PHARES_DU_HALL = ['tuile-mer-2034', 'atelier-vaccins-2031', 'courbe-redescend-2033'];
// les trois œuvres du hall, une par place : celles que les fiches marquent phare (champ `phare` : 1, 2, 3), sinon
// les phares du hall
export function pharesDu(fiches) {
  const marquees = fiches.filter((f) => f.phare).sort((a, b) => (Number(a.phare) || 0) - (Number(b.phare) || 0));
  return marquees.length ? marquees.slice(0, 3).map((f) => f.id) : PHARES_DU_HALL;
}
// œuvres qui ont un objet en volume (posé sur un socle) plutôt qu'un tableau
export const FORMES = {
  'tuile-mer-2034': 'visuel',
  'atelier-vaccins-2031': 'helice',
  'courbe-redescend-2033': 'accord',
  'film-trou-noir-2036': 'anneau',
  'ciel-autre-terre-2045': 'hexagones',
  'potager-lunaire-2039': 'potager',
};
export const AMBIANCES = {
  sante: { mur: 0x5f6f62, sol: 0xb3a690 },
  climat: { mur: 0x7a6a4c, sol: 0xb3a690 },
  espace: { mur: 0x2a3550, sol: 0x7d7f86, etoiles: true },
  savoir: { mur: 0x6b3a35, sol: 0xa89a86 },
  entraide: { mur: 0x7a5040, sol: 0xb3a690 },
  'nuit-info': { mur: 0x2c4a4e, sol: 0x8f8a80 },
  baie: { mur: 0x1d2430, sol: 0x6f727a },
  casino: { mur: 0x4a1d22, sol: 0x24382c },
  guide: { mur: 0x5e5850, sol: 0xa89a86 },
  machine: { mur: 0x5a2c2c, sol: 0x8f8a80 },
  labo: { mur: 0x3f4a52, sol: 0x9a968e },
  defaut: { mur: 0x6e665b, sol: 0xb3a690 },
};
// bornes des salles de défis : titre affiché et action
export const BORNES = {
  guide: { titre: 'Parler au guide', action: { type: 'guide' } },
  machine: { titre: 'La machine à souvenirs', action: { type: 'lien', href: '/machine' } },
  labo: { titre: 'Le labo de vérification', action: { type: 'lien', href: '/labo/' } },
};

const hacher = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

// coupe une ligne de mur (horizontale ou verticale) aux portes : [{ debut, fin }] le long de l'axe
export function couperAuxPortes(debut, fin, portes) {
  const trous = portes.map((p) => [p.centre - p.largeur / 2, p.centre + p.largeur / 2]).sort((a, b) => a[0] - b[0]);
  const morceaux = [];
  let a = debut;
  for (const [t0, t1] of trous) {
    if (t1 <= a || t0 >= fin) continue;
    if (t0 > a) morceaux.push({ debut: a, fin: t0 });
    a = Math.max(a, t1);
  }
  if (a < fin) morceaux.push({ debut: a, fin });
  return morceaux.filter((m) => m.fin - m.debut > 0.05);
}

const rect = (r) => ({ ...r, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2 });

// place des salles (hors hall) : la salle des 20 ans au fond, les autres le long de la galerie
export function placerSalles(salles) {
  const autres = salles.filter((s) => s.id !== 'hall').sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));
  const finale = autres.find((s) => s.id === 'nuit-info') ?? null;
  const baie = autres.find((s) => s.id === 'baie') ?? null;
  const casino = autres.find((s) => s.id === 'casino') ?? null;
  const cotes = autres.filter((s) => s !== finale && s !== baie && s !== casino);
  const places = [];
  cotes.forEach((s, k) => {
    const cote = k % 2 === 0 ? 'ouest' : 'est';
    const rang = Math.floor(k / 2);
    const cz = GALERIE.z1 - 1 - SALLE.longueur / 2 - SALLE.pas * rang;
    const x0 = cote === 'ouest' ? GALERIE.x0 - SALLE.profondeur : GALERIE.x1;
    let r = rect({ x0, x1: x0 + SALLE.profondeur, z0: cz - SALLE.longueur / 2, z1: cz + SALLE.longueur / 2, hauteur: SALLE.hauteur });
    r = appliquerDisposition(r, s.disposition);
    const xPorte = cote === 'ouest' ? GALERIE.x0 : GALERIE.x1;
    places.push({ ...r, id: s.id, nom: s.nom, type: s.type, cote, porte: { x: xPorte, z: r.cz, axe: 'z', largeur: LARGEUR_PORTE } });
  });
  let fond = { id: 'galerie', ...GALERIE, x0: FINALE.x0, x1: FINALE.x1 };
  if (finale) {
    const r = appliquerDisposition(rect({ ...FINALE }), finale.disposition);
    fond = { ...r, id: finale.id, nom: finale.nom, type: finale.type, cote: 'nord', porte: { x: 0, z: GALERIE.z0, axe: 'x', largeur: LARGEUR_PORTE } };
    places.push(fond);
  }
  if (baie) {
    // la baie prolonge le musée au nord : son mur sud est le mur nord de la salle qu'elle prolonge, percé d'une porte
    const cx = (fond.x0 + fond.x1) / 2;
    const r = rect({ x0: cx - BAIE.largeur / 2, x1: cx + BAIE.largeur / 2, z0: fond.z0 - BAIE.profondeur, z1: fond.z0, hauteur: BAIE.hauteur });
    const porte = { x: cx, z: r.z1, axe: 'x', largeur: LARGEUR_PORTE, vers: baie.id };
    // sans salle des 20 ans, la baie ferme la galerie à sa place (côté nord, avec son propre mur d'entrée)
    places.push({ ...r, id: baie.id, nom: baie.nom, type: baie.type, cote: finale ? 'fond' : 'nord', via: fond.id, annexe: true, porte, vitre: 'nord', entree: { x0: fond.x0, x1: fond.x1 } });
    if (finale) {
      fond.portesFond = [porte];
      // le mur percé monte jusqu'au plafond de la baie (caché au-dessus du plafond des 20 ans)
      fond.hauteurFond = Math.max(fond.hauteur, BAIE.hauteur);
    }
  }
  const hote = casino && places.find((s) => s.id === AILE.hote && (s.cote === 'ouest' || s.cote === 'est'));
  if (hote) places.push(placerAile(casino, hote));
  return places;
}

// l'aile s'ouvre dans le mur extérieur de sa salle hôte (côté opposé à la galerie), centrée sur elle
function placerAile(s, hote) {
  const ouest = hote.cote === 'ouest';
  const xPorte = ouest ? hote.x0 : hote.x1;
  const r = rect({
    x0: ouest ? xPorte - AILE.largeur : xPorte,
    x1: ouest ? xPorte : xPorte + AILE.largeur,
    z0: hote.cz - AILE.profondeur / 2,
    z1: hote.cz + AILE.profondeur / 2,
    hauteur: AILE.hauteur,
  });
  const porte = { x: xPorte, z: hote.cz, axe: 'z', largeur: LARGEUR_PORTE, vers: s.id };
  hote.portesFond = [...(hote.portesFond ?? []), porte];
  hote.hauteurFond = Math.max(hote.hauteur, AILE.hauteur);
  return { ...r, id: s.id, nom: s.nom, type: s.type, cote: 'aile', versHote: ouest ? 'est' : 'ouest', via: hote.id, annexe: true, porte, entree: { z0: hote.z0, z1: hote.z1 } };
}

function appliquerDisposition(r, d) {
  if (!d) return r;
  const [cx, cz] = Array.isArray(d.centre) ? d.centre : [r.cx, r.cz];
  const [l, p] = Array.isArray(d.taille) ? d.taille : [r.x1 - r.x0, r.z1 - r.z0];
  return rect({ x0: cx - l / 2, x1: cx + l / 2, z0: cz - p / 2, z1: cz + p / 2, hauteur: d.hauteur ?? r.hauteur });
}

// murs d'une salle le long de la galerie : trois côtés (le quatrième est le mur de la galerie)
function mursDeSalle(s) {
  const m = [];
  const ajouter = (x0, z0, x1, z1) => m.push({ x0, z0, x1, z1, salle: s.id, hauteur: s.hauteur });
  if (s.cote === 'ouest' || s.cote === 'est') {
    const exterieur = s.cote === 'ouest' ? s.x0 : s.x1;
    // le mur extérieur, percé s'il s'ouvre sur une aile (le casino derrière la machine)
    const h = s.hauteurFond ?? s.hauteur;
    for (const morceau of couperAuxPortes(s.z0, s.z1, (s.portesFond ?? []).map((p) => ({ centre: p.z, largeur: p.largeur })))) m.push({ x0: exterieur, z0: morceau.debut, x1: exterieur, z1: morceau.fin, salle: s.id, hauteur: h });
    ajouter(s.x0, s.z0, s.x1, s.z0);
    ajouter(s.x0, s.z1, s.x1, s.z1);
  } else if (s.cote === 'aile') {
    // l'aile : le mur du fond, ses deux côtés, et du côté de l'hôte ce qui dépasse de son mur percé
    const fond = s.porte.x === s.x0 ? s.x1 : s.x0;
    ajouter(fond, s.z0, fond, s.z1);
    ajouter(s.x0, s.z0, s.x1, s.z0);
    ajouter(s.x0, s.z1, s.x1, s.z1);
    if (s.entree.z0 > s.z0) ajouter(s.porte.x, s.z0, s.porte.x, s.entree.z0);
    if (s.entree.z1 < s.z1) ajouter(s.porte.x, s.entree.z1, s.porte.x, s.z1);
  } else {
    if (s.vitre === 'nord') {
      // la vitre : deux piliers pleins, et une allège basse entre eux (le verre est posé par salles3d)
      ajouter(s.x0, s.z0, s.x0 + BAIE.pilier, s.z0);
      ajouter(s.x1 - BAIE.pilier, s.z0, s.x1, s.z0);
      m.push({ x0: s.x0 + BAIE.pilier, z0: s.z0, x1: s.x1 - BAIE.pilier, z1: s.z0, salle: s.id, hauteur: BAIE.allege });
    } else {
      // mur du fond, percé s'il donne sur une salle plus loin (la baie)
      const h = s.hauteurFond ?? s.hauteur;
      for (const morceau of couperAuxPortes(s.x0, s.x1, (s.portesFond ?? []).map((p) => ({ centre: p.x, largeur: p.largeur })))) m.push({ x0: morceau.debut, z0: s.z0, x1: morceau.fin, z1: s.z0, salle: s.id, hauteur: h });
    }
    ajouter(s.x0, s.z0, s.x0, s.z1);
    ajouter(s.x1, s.z0, s.x1, s.z1);
    // côté entrée : le mur percé de la porte ; pour la baie, seulement ce qui dépasse de la salle qu'elle prolonge
    if (s.cote === 'nord') for (const morceau of couperAuxPortes(s.x0, s.x1, [{ centre: s.porte.x, largeur: s.porte.largeur }])) ajouter(morceau.debut, s.z1, morceau.fin, s.z1);
    else if (s.entree) {
      if (s.entree.x0 > s.x0) ajouter(s.x0, s.z1, s.entree.x0, s.z1);
      if (s.entree.x1 < s.x1) ajouter(s.entree.x1, s.z1, s.x1, s.z1);
    }
  }
  return m;
}

// murs de la galerie : ses deux longs côtés, percés des portes des salles
export function mursDeGalerie(places) {
  const m = [];
  for (const [x, cote] of [
    [GALERIE.x0, 'ouest'],
    [GALERIE.x1, 'est'],
  ]) {
    const portes = places.filter((s) => s.cote === cote).map((s) => ({ centre: s.porte.z, largeur: s.porte.largeur }));
    for (const morceau of couperAuxPortes(GALERIE.z0, GALERIE.z1, portes)) m.push({ x0: x, z0: morceau.debut, x1: x, z1: morceau.fin, salle: 'galerie', hauteur: GALERIE.hauteur });
  }
  return m;
}

// repère d'une salle : direction de la porte vers le fond, et vecteur latéral (pour placer les choses)
function repere(s) {
  if (s.cote === 'ouest') return { fond: [-1, 0], cote: [0, 1], porte: [GALERIE.x0, s.cz], profondeur: s.x1 - s.x0, largeur: s.z1 - s.z0 };
  if (s.cote === 'est') return { fond: [1, 0], cote: [0, -1], porte: [GALERIE.x1, s.cz], profondeur: s.x1 - s.x0, largeur: s.z1 - s.z0 };
  return { fond: [0, -1], cote: [-1, 0], porte: [s.porte.x, s.z1], profondeur: s.z1 - s.z0, largeur: s.x1 - s.x0 };
}
const angleVers = (dx, dz) => Math.atan2(dx, dz);

// places libres d'une salle : tableaux aux murs (face à l'intérieur) et socles au milieu
export function placesDeSalle(s) {
  const R = repere(s);
  const point = (d, l) => [R.porte[0] + R.fond[0] * d + R.cote[0] * l, R.porte[1] + R.fond[1] * d + R.cote[1] * l];
  const versPorte = angleVers(-R.fond[0], -R.fond[1]);
  const L = R.largeur / 2 - EPAISSEUR / 2 - 0.05;
  const D = R.profondeur - EPAISSEUR / 2 - 0.05;
  const murs = [
    // mur du fond, face à la porte
    ...[-0.32, 0, 0.32].map((f) => ({ position: point(D, f * R.largeur), orientation: versPorte })),
    // murs latéraux, face au milieu de la salle
    ...[0.3, 0.68].map((f) => ({ position: point(f * R.profondeur, L), orientation: angleVers(-R.cote[0], -R.cote[1]) })),
    ...[0.3, 0.68].map((f) => ({ position: point(f * R.profondeur, -L), orientation: angleVers(R.cote[0], R.cote[1]) })),
  ];
  const socles = [
    [0.5, 0],
    [0.3, -0.22],
    [0.3, 0.22],
    [0.7, -0.22],
    [0.7, 0.22],
  ].map(([d, l]) => ({ position: point(d * R.profondeur, l * R.largeur), orientation: versPorte }));
  // aCote : au milieu de la salle mais hors de l'axe des portes (quand le fond s'ouvre sur une aile)
  return { murs, socles, centre: point(R.profondeur / 2, 0), aCote: point(R.profondeur / 2, 0.28 * R.largeur), versPorte };
}

// répartit les œuvres d'une salle : objets en volume sur socle, tableaux aux murs, le surplus sur chevalet
// objets : ids des œuvres qui ont un objet en volume (manifeste de l'atelier) : elles vont sur un socle
export function placerOeuvres(s, oeuvres, disposition = null, objets = new Set()) {
  const { murs, socles } = placesDeSalle(s);
  const imposees = new Map((disposition?.oeuvres ?? []).map((o) => [o.id, o]));
  const resultat = [];
  const socleLibre = [...socles];
  const murLibre = [...murs];
  for (const o of oeuvres) {
    const d = imposees.get(o.id);
    if (d) {
      resultat.push({
        id: o.id,
        x: s.cx + d.position[0],
        z: s.cz + d.position[1],
        orientation: ((d.orientation ?? 0) * Math.PI) / 180,
        support: d.support ?? 'mur',
        forme: FORMES[o.id] ?? (d.support === 'mur' ? 'tableau' : 'visuel'),
      });
      continue;
    }
    const forme = FORMES[o.id] ?? (objets.has(o.id) ? 'visuel' : undefined);
    const place = forme ? socleLibre.shift() : (murLibre.shift() ?? socleLibre.shift());
    if (!place) continue;
    const auMur = !forme && murs.includes(place);
    resultat.push({ id: o.id, x: place.position[0], z: place.position[1], orientation: place.orientation, support: auMur ? 'mur' : 'socle', forme: forme ?? (auMur ? 'tableau' : 'visuel') });
  }
  return resultat;
}

// devant une œuvre : à bonne distance, le regard tourné vers elle
// regard levé vers une œuvre suspendue (objet vers 2,8 m, yeux à 1,62 m, à 2,4 m de distance)
export const REGARD_SUSPENDU = 0.45;

export function devant(place, recul = 2.4) {
  // une œuvre sans orientation (celles du hall) regarde +z
  const o = Number.isFinite(place.orientation) ? place.orientation : 0;
  return { x: place.x + Math.sin(o) * recul, z: place.z + Math.cos(o) * recul, yaw: o, pitch: place.support === 'suspendu' ? REGARD_SUSPENDU : -0.12 };
}

// 20 lucioles, une par édition : deux par salle dans les coins sombres, le reste dans la galerie
export function placerLucioles(places, annees, imposees = []) {
  const parAnnee = new Map(imposees.map((l) => [String(l.annee), l]));
  const coins = [];
  // les annexes (la baie) n'ont pas de luciole : celles des autres salles ne bougent pas quand on en ajoute une
  places.filter((s) => !s.annexe).forEach((s, i) => {
    const h = hacher(i + 1);
    coins.push([s.x0 + 0.7, 0.35 + h * 0.4, s.z0 + 0.7], [s.x1 - 0.7, s.hauteur - 0.7 - h * 0.6, s.z1 - 0.7]);
  });
  coins.push([GALERIE.x0 + 0.5, 4.2, GALERIE.z1 - 3], [GALERIE.x1 - 0.5, 0.4, (GALERIE.z0 + GALERIE.z1) / 2], [HALL.x0 + 0.6, 0.4, HALL.z1 - 0.6], [HALL.x1 - 0.6, 5.6, HALL.z0 + 0.6]);
  return annees.map((annee, k) => {
    const d = parAnnee.get(String(annee));
    return { annee, position: d?.position ?? coins[k % coins.length] };
  });
}

// le plan complet
export function planMusee(salles, oeuvres, { objets = new Set(), phares = pharesDu(oeuvres) } = {}) {
  const places = placerSalles(salles);
  const murs = [...mursDeGalerie(places), ...places.flatMap(mursDeSalle)];
  const parSalle = new Map(places.map((s) => [s.id, []]));
  for (const o of oeuvres) if (!phares.includes(o.id) && parSalle.has(o.salle)) parSalle.get(o.salle).push(o);
  const disposition = new Map(salles.map((s) => [s.id, s.disposition]));
  const exposition = places.map((s) => ({ salle: s, oeuvres: placerOeuvres(s, parSalle.get(s.id), disposition.get(s.id), objets) }));
  const lucioles = placerLucioles(
    places,
    Array.from({ length: 20 }, (_, i) => 2007 + i),
    salles.flatMap((s) => s.disposition?.lucioles ?? []),
  );
  const bornes = places
    .filter((s) => BORNES[s.id])
    .map((s) => {
      const p = placesDeSalle(s);
      return { salle: s.id, ...BORNES[s.id], position: s.portesFond?.length ? p.aCote : p.centre, orientation: p.versPorte };
    });
  return { places, murs, exposition, lucioles, bornes, phares };
}

// zone où se trouve un point : 'hall', 'galerie', l'id d'une salle, ou null
export function zoneDe(x, z, places) {
  const dans = (r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  if (dans(HALL)) return 'hall';
  if (dans(GALERIE)) return 'galerie';
  return places.find(dans)?.id ?? null;
}
