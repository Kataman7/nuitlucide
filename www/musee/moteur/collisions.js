// Collisions simples dans le plan du sol : le visiteur est un disque, les murs et les socles sont des boîtes.

// boîte { minX, maxX, minZ, maxZ } d'un segment de mur (x0, z0) → (x1, z1), axe-aligné, d'une épaisseur donnée
export function boiteDuMur({ x0, z0, x1, z1 }, epaisseur = 0.3) {
  const e = epaisseur / 2;
  return { minX: Math.min(x0, x1) - e, maxX: Math.max(x0, x1) + e, minZ: Math.min(z0, z1) - e, maxZ: Math.max(z0, z1) + e };
}

export function boiteCentree(x, z, largeur, profondeur) {
  return { minX: x - largeur / 2, maxX: x + largeur / 2, minZ: z - profondeur / 2, maxZ: z + profondeur / 2 };
}

// repousse le disque (p.x, p.z, rayon) hors d'une boîte ; rend vrai s'il y avait contact
export function repousser(p, rayon, b) {
  const cx = Math.min(Math.max(p.x, b.minX), b.maxX);
  const cz = Math.min(Math.max(p.z, b.minZ), b.maxZ);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rayon * rayon) return false;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    p.x += (dx / d) * (rayon - d);
    p.z += (dz / d) * (rayon - d);
    return true;
  }
  // centre dans la boîte : sortie par le côté le plus proche
  const sorties = [
    [b.minX - rayon - p.x, 0],
    [b.maxX + rayon - p.x, 0],
    [0, b.minZ - rayon - p.z],
    [0, b.maxZ + rayon - p.z],
  ];
  let [sx, sz] = sorties[0];
  for (const [x, z] of sorties) if (Math.abs(x) + Math.abs(z) < Math.abs(sx) + Math.abs(sz)) [sx, sz] = [x, z];
  p.x += sx;
  p.z += sz;
  return true;
}

// le segment (ax, az) → (bx, bz) traverse-t-il la boîte ? (méthode des dalles)
export function segmentCoupe(ax, az, bx, bz, b) {
  let t0 = 0;
  let t1 = 1;
  for (const [a, d, min, max] of [
    [ax, bx - ax, b.minX, b.maxX],
    [az, bz - az, b.minZ, b.maxZ],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (a < min || a > max) return false;
      continue;
    }
    let u = (min - a) / d;
    let v = (max - a) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

// rien entre a et b (murs seulement)
export function aVue(a, b, murs) {
  return !murs.some((m) => segmentCoupe(a.x, a.z, b.x, b.z, m));
}

// déplace p de (dx, dz) en glissant le long des boîtes ; rend p modifié
export function deplacer(p, dx, dz, rayon, boites) {
  // pas de plus de 0,25 m à la fois : on ne traverse pas un mur fin à grande vitesse
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let i = 0; i < n; i++) {
    p.x += dx / n;
    p.z += dz / n;
    for (let passe = 0; passe < 2; passe++) {
      let contact = false;
      for (const b of boites) contact = repousser(p, rayon, b) || contact;
      if (!contact) break;
    }
  }
  return p;
}
