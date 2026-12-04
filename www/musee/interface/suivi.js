// Le suivi de la visite : la salle où l'on est, celles déjà visitées, les souvenirs réveillés. Il nourrit le plan
// (touche M) et la reprise de la visite. À chaque image, rien n'est alloué : la salle est relue quatre fois par seconde.
import { GALERIE, HALL } from '../moteur/plan.js';

export const PERIODE = 0.25;

const dans = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

// la zone d'un point : 'hall', 'galerie', l'id d'une salle, ou null (même règle que le plan du moteur)
export function zoneIci(x, z, places = []) {
  if (dans(HALL, x, z)) return 'hall';
  if (dans(GALERIE, x, z)) return 'galerie';
  for (let i = 0; i < places.length; i++) if (dans(places[i], x, z)) return places[i].id;
  return null;
}

// la salle de chaque œuvre exposée (les phares sont dans le hall)
export function sallesDesOeuvres(plan) {
  const m = new Map();
  for (const id of plan?.phares ?? []) m.set(id, 'hall');
  for (const e of plan?.exposition ?? []) for (const o of e.oeuvres ?? []) m.set(o.id, e.salle.id);
  return m;
}

// par salle : nombre d'œuvres et nombre de réveillées
export function compterParSalle(plan, reveillees) {
  const compte = new Map();
  for (const [id, salle] of sallesDesOeuvres(plan)) {
    const c = compte.get(salle) ?? { total: 0, reveillees: 0 };
    c.total++;
    if (reveillees.has(id)) c.reveillees++;
    compte.set(salle, c);
  }
  return compte;
}

export function creerSuivi({ doc = globalThis.document, depart = {} } = {}) {
  const visitees = new Set(Array.isArray(depart.visitees) ? depart.visitees : []);
  const reveillees = new Set(Array.isArray(depart.reveillees) ? depart.reveillees : []);
  const abonnes = new Set();
  let zone = null;
  let attente = 0;
  const prevenir = (quoi) => {
    for (const fn of abonnes) {
      try {
        fn(quoi);
      } catch {
        // un abonné en panne n'arrête pas le suivi
      }
    }
  };
  const surReveil = (e) => {
    const id = e?.detail?.id;
    if (!id || reveillees.has(id)) return;
    reveillees.add(id);
    prevenir('reveil');
  };
  doc?.addEventListener?.('souvenir-reveille', surReveil);
  return {
    // rend vrai quand le visiteur change de salle
    maj(dt, x, z, places) {
      attente -= dt;
      if (attente > 0) return false;
      attente = PERIODE;
      const ici = zoneIci(x, z, places);
      if (!ici || ici === zone) return false;
      zone = ici;
      visitees.add(ici);
      prevenir('zone');
      return true;
    },
    get zone() {
      return zone;
    },
    visitees,
    reveillees,
    surChangement(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    demonter() {
      doc?.removeEventListener?.('souvenir-reveille', surReveil);
      abonnes.clear();
    },
  };
}
