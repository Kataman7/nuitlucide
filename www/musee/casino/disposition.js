// La disposition de la salle de jeu, sans WebGL : où sont les machines à sous, la table de
// blackjack, les tabourets, le croupier, les cartes ; où le visiteur pose les yeux une fois assis.
// Repère local de la salle : origine au centre, +z vers la porte d'entrée, y vers le haut.
// versMonde() passe dans le repère du musée (celui du moteur).

export const HAUTEUR_TABLE = 0.9;
// Table demi-lune : centre du disque, rayon, côté plat vers le croupier (−z).
export const TABLE = { rayon: 1.1, centreZ: -0.4 };
// Angles des quatre places autour de l'arc, depuis l'axe +z (radians), de gauche à droite vues du croupier.
export const ANGLES_PLACES = [0.95, 0.32, -0.32, -0.95];
export const ECART_MACHINES = 1.3;
export const NOMBRE_MACHINES = 4;

// Les rouleaux d'une machine (repère de la machine : face avant vers +z, pied en y = 0).
export const ROULEAUX = { y: 1.18, z: 0.03, rayon: 0.12, largeur: 0.17, x: [-0.2, 0, 0.2] };

export function disposition({ largeur = 20, profondeur = 14 } = {}) {
  const fond = -profondeur / 2;
  const machines = Array.from({ length: NOMBRE_MACHINES }, (_, i) => ({
    id: `machine-${i + 1}`,
    x: -largeur / 2 + 2 + i * ECART_MACHINES,
    z: fond + 0.6,
  }));
  const tables = [{ id: 'blackjack-1', x: largeur / 4, z: -profondeur / 8 }];
  const poker = { id: 'poker-1', x: -largeur / 4 + 1, z: profondeur / 6 };
  return { largeur, profondeur, machines, tables, poker };
}

// Assise devant une machine : tabouret, yeux, point regardé (les rouleaux).
export function assiseMachine(m) {
  return {
    tabouret: { x: m.x, z: m.z + 0.78 },
    yeux: { x: m.x, y: 1.28, z: m.z + 1.05 },
    regard: { x: m.x + 0.12, y: ROULEAUX.y + 0.02, z: m.z + ROULEAUX.z },
    invite: { x: m.x, y: 1.1, z: m.z + 0.6 },
  };
}

// Point de la table à un angle et une distance du centre du disque (repère de la salle).
function surArc(t, angle, r) {
  return { x: t.x + r * Math.sin(angle), z: t.z + TABLE.centreZ + r * Math.cos(angle) };
}

// Les quatre places d'une table : tabouret, yeux, regard (le centre de la table, côté croupier), cartes, jetons.
export function placesTable(t) {
  const regard = { x: t.x, y: HAUTEUR_TABLE, z: t.z + TABLE.centreZ + 0.15 };
  return ANGLES_PLACES.map((angle, i) => ({
    numero: i + 1,
    angle,
    tabouret: surArc(t, angle, 1.5),
    yeux: { ...surArc(t, angle, 1.42), y: 1.32 },
    regard,
    invite: { ...surArc(t, angle, 1.2), y: 1.0 },
    cartes: surArc(t, angle, 0.72),
    jetons: surArc(t, angle, 0.92),
  }));
}

// Le croupier, debout derrière le côté plat, et la place de ses cartes.
export function croupierTable(t) {
  return { x: t.x, z: t.z + TABLE.centreZ - 0.5, cartes: { x: t.x, z: t.z + TABLE.centreZ + 0.25 }, sabot: { x: t.x + 0.7, z: t.z + TABLE.centreZ + 0.12 } };
}

// Cartes d'une main posées en éventail : décalées vers la droite (vu du joueur) et un peu vers le croupier.
export const PAS_CARTE = { lateral: 0.06, profondeur: -0.012 };
export function posesCartes(centre, angle, n, out = []) {
  out.length = n;
  const cx = Math.cos(angle);
  const sx = -Math.sin(angle);
  for (let k = 0; k < n; k += 1) {
    const d = (k - (n - 1) / 2) * PAS_CARTE.lateral;
    // vu du joueur, la droite de la place est perpendiculaire à son axe
    out[k] = { x: centre.x + d * cx - PAS_CARTE.profondeur * k * Math.sin(angle), z: centre.z + d * sx - PAS_CARTE.profondeur * k * Math.cos(angle), y: HAUTEUR_TABLE + 0.002 + k * 0.0006, rot: angle };
  }
  return out;
}

// Repère de la salle dans le musée : centre et rotation autour de y (le +z local regarde la porte).
export function versMonde(p, repere) {
  const c = Math.cos(repere.angle);
  const s = Math.sin(repere.angle);
  return { x: repere.cx + p.x * c + p.z * s, y: p.y ?? 0, z: repere.cz - p.x * s + p.z * c };
}

// Repère d'une zone du moteur ({ x0, x1, z0, z1 } et la porte { x, z }) : centre de la zone, +z vers la porte.
export function repereDeZone(zone) {
  const cx = (zone.x0 + zone.x1) / 2;
  const cz = (zone.z0 + zone.z1) / 2;
  const porte = zone.porte ?? { x: cx, z: zone.z1 };
  const angle = Math.atan2(porte.x - cx, porte.z - cz);
  // largeur : le côté perpendiculaire à la direction de la porte
  const versX = Math.abs(Math.sin(angle)) > Math.abs(Math.cos(angle));
  const lx = zone.x1 - zone.x0;
  const lz = zone.z1 - zone.z0;
  return { cx, cz, angle, largeur: versX ? lz : lx, profondeur: versX ? lx : lz };
}

// ---------- table de poker ovale : le visiteur au sud (+z), trois automates autour ----------
export const POKER = { a: 1.2, b: 0.7 };
export const ANGLES_POKER = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const surOvale = (t, angle, k) => ({ x: t.x + (POKER.a + k) * Math.sin(angle), z: t.z + (POKER.b + k) * Math.cos(angle) });

export function placesPoker(t) {
  const regard = { x: t.x, y: HAUTEUR_TABLE, z: t.z };
  return ANGLES_POKER.map((angle, i) => ({
    numero: i + 1,
    angle,
    tabouret: surOvale(t, angle, 0.45),
    yeux: { ...surOvale(t, angle, 0.42), y: 1.34 },
    regard,
    invite: { ...surOvale(t, angle, 0.2), y: 1.0 },
    cartes: surOvale(t, angle, -0.38),
    jetons: surOvale(t, angle, -0.6),
  }));
}

// Les cinq cartes du tableau, en ligne au milieu, lisibles depuis la place du visiteur ; le pot devant.
export function posesBoard(t, n, out = []) {
  out.length = n;
  for (let k = 0; k < n; k += 1) out[k] = { x: t.x + (k - 2) * 0.1, y: HAUTEUR_TABLE + 0.002, z: t.z - 0.06, rot: 0 };
  return out;
}
export const potPoker = (t) => ({ x: t.x, z: t.z + 0.16 });

// ---------- collisions : ce que le visiteur ne traverse pas ----------
// Boîtes du repère de la salle { minX, maxX, minZ, maxZ }, tenues à l'écart des places assises
// (le moteur pose le visiteur assis là où sont ses yeux : aucune boîte ne doit l'en repousser).
export function boitesSalle(d) {
  const b = (x0, x1, z0, z1) => ({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
  const boites = d.machines.map((m) => b(m.x - 0.47, m.x + 0.47, m.z - 0.3, m.z + 0.4));
  for (const t of d.tables) {
    const c = t.z + TABLE.centreZ;
    boites.push(b(t.x - 0.8, t.x + 0.8, c - 0.1, c + 0.8));
    const cr = croupierTable(t);
    boites.push(b(cr.x - 0.3, cr.x + 0.3, cr.z - 0.25, cr.z + 0.25));
  }
  if (d.poker) {
    const t = d.poker;
    boites.push(b(t.x - 0.95, t.x + 0.95, t.z - 0.5, t.z + 0.5));
    for (const p of placesPoker(t).slice(1)) boites.push(b(p.tabouret.x - 0.25, p.tabouret.x + 0.25, p.tabouret.z - 0.25, p.tabouret.z + 0.25));
  }
  return boites;
}

// Une boîte de la salle dans le repère du musée : la boîte englobante de ses quatre coins tournés.
export function boiteMonde(b, repere) {
  const coins = [versMonde({ x: b.minX, z: b.minZ }, repere), versMonde({ x: b.maxX, z: b.minZ }, repere), versMonde({ x: b.minX, z: b.maxZ }, repere), versMonde({ x: b.maxX, z: b.maxZ }, repere)];
  const xs = coins.map((c) => c.x);
  const zs = coins.map((c) => c.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}
