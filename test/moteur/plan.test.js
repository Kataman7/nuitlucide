import { describe, expect, it } from 'vitest';
import {
  AILE,
  BAIE,
  BORNES,
  couperAuxPortes,
  devant,
  FORMES,
  GALERIE,
  HALL,
  mursDeGalerie,
  PHARES_DU_HALL,
  pharesDu,
  placerLucioles,
  placerOeuvres,
  placerSalles,
  placesDeSalle,
  planMusee,
  zoneDe,
} from '../../www/musee/moteur/plan.js';

const SALLES = [
  { id: 'hall', nom: 'Hall', ordre: 0 },
  { id: 'sante', nom: 'Santé', ordre: 1 },
  { id: 'climat', nom: 'Climat', ordre: 2 },
  { id: 'espace', nom: 'Espace', ordre: 3 },
  { id: 'savoir', nom: 'Savoir', ordre: 4 },
  { id: 'entraide', nom: 'Entraide', ordre: 5 },
  { id: 'nuit-info', nom: '20 ans', ordre: 6 },
  { id: 'guide', nom: 'Guide', ordre: 7 },
  { id: 'machine', nom: 'Machine', ordre: 8 },
  { id: 'labo', nom: 'Labo', ordre: 9 },
];
const fiche = (id, salle) => ({ id, salle, titre: id });
const OEUVRES = ['sante', 'climat', 'espace', 'savoir', 'entraide'].flatMap((s) => Array.from({ length: 8 }, (_, i) => fiche(`${s}-${i}`, s)));
OEUVRES.push(fiche('film-trou-noir-2036', 'espace'), fiche('tuile-mer-2034', 'climat'));

describe('le plan du musée', () => {
  it('coupe un mur aux portes, sans morceau minuscule', () => {
    expect(couperAuxPortes(0, 10, [{ centre: 5, largeur: 2 }])).toEqual([
      { debut: 0, fin: 4 },
      { debut: 6, fin: 10 },
    ]);
    expect(couperAuxPortes(0, 10, [{ centre: 0.02, largeur: 0.1 }, { centre: 20, largeur: 2 }])).toEqual([{ debut: 0.07, fin: 10 }]);
    expect(couperAuxPortes(0, 4, [{ centre: 2, largeur: 4 }])).toEqual([]);
  });

  it('range les salles le long de la galerie, ouest et est en alternance, et la salle des 20 ans au fond', () => {
    const places = placerSalles(SALLES);
    expect(places.map((p) => p.id)).not.toContain('hall');
    expect(places).toHaveLength(9);
    const [sante, climat] = places;
    expect(sante).toMatchObject({ cote: 'ouest', x1: GALERIE.x0 });
    expect(climat).toMatchObject({ cote: 'est', x0: GALERIE.x1 });
    expect(sante.cz).toBe(climat.cz);
    const finale = places.find((p) => p.id === 'nuit-info');
    expect(finale.cote).toBe('nord');
    expect(finale.z1).toBe(GALERIE.z0);
    // aucune salle ne déborde sur une autre
    for (const a of places) for (const b of places) if (a !== b) expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0).toBe(true);
  });

  it('respecte la disposition donnée par salles.json', () => {
    const salles = SALLES.map((s) => (s.id === 'sante' ? { ...s, disposition: { centre: [-30, -20], taille: [10, 8], hauteur: 7 } } : s));
    const sante = placerSalles(salles).find((p) => p.id === 'sante');
    expect(sante).toMatchObject({ x0: -35, x1: -25, z0: -24, z1: -16, hauteur: 7 });
  });

  it('perce les murs de la galerie aux portes des salles', () => {
    const places = placerSalles(SALLES);
    const murs = mursDeGalerie(places);
    const ouest = murs.filter((m) => m.x0 === GALERIE.x0);
    const sante = places[0];
    // aucun morceau du mur ouest ne recouvre la porte de la salle Santé
    for (const m of ouest) expect(m.z1 <= sante.porte.z - 1.2 || m.z0 >= sante.porte.z + 1.2).toBe(true);
  });

  it('accroche les tableaux aux murs et pose les objets en volume sur des socles', () => {
    const places = placerSalles(SALLES);
    const espace = places.find((p) => p.id === 'espace');
    const oeuvres = OEUVRES.filter((o) => o.salle === 'espace');
    const placees = placerOeuvres(espace, oeuvres);
    expect(placees).toHaveLength(9);
    const trou = placees.find((o) => o.id === 'film-trou-noir-2036');
    expect(trou).toMatchObject({ support: 'socle', forme: FORMES['film-trou-noir-2036'] });
    expect(placees.filter((o) => o.support === 'mur')).toHaveLength(7);
    // le surplus passe sur un chevalet (socle), jamais hors de la salle
    for (const o of placees) {
      expect(o.x).toBeGreaterThanOrEqual(espace.x0);
      expect(o.x).toBeLessThanOrEqual(espace.x1);
      expect(o.z).toBeGreaterThanOrEqual(espace.z0);
      expect(o.z).toBeLessThanOrEqual(espace.z1);
    }
    expect(placees.filter((o) => o.forme === 'visuel').length).toBeGreaterThan(0);
  });

  it('place une œuvre à l’endroit imposé par la disposition', () => {
    const espace = placerSalles(SALLES).find((p) => p.id === 'espace');
    const [o] = placerOeuvres(espace, [fiche('x', 'espace')], { oeuvres: [{ id: 'x', position: [1, 2], orientation: 90, support: 'mur' }] });
    expect(o).toMatchObject({ x: espace.cx + 1, z: espace.cz + 2, support: 'mur', forme: 'tableau' });
    expect(o.orientation).toBeCloseTo(Math.PI / 2, 12);
    const [s] = placerOeuvres(espace, [fiche('y', 'espace')], { oeuvres: [{ id: 'y', position: [0, 0] }] });
    expect(s).toMatchObject({ support: 'mur', orientation: 0 });
  });

  it('les tableaux d’une salle regardent l’intérieur de la salle', () => {
    for (const s of placerSalles(SALLES)) {
      const { murs, centre } = placesDeSalle(s);
      for (const m of murs) {
        const versCentre = [centre[0] - m.position[0], centre[1] - m.position[1]];
        const regard = [Math.sin(m.orientation), Math.cos(m.orientation)];
        expect(versCentre[0] * regard[0] + versCentre[1] * regard[1]).toBeGreaterThan(0);
      }
    }
  });

  it('se place devant une œuvre, tourné vers elle', () => {
    const p = devant({ x: 0, z: 0, orientation: Math.PI / 2 });
    expect(p.x).toBeCloseTo(2.4, 12);
    expect(p.z).toBeCloseTo(0, 12);
    expect(p.yaw).toBeCloseTo(Math.PI / 2, 12);
    expect(devant({ x: 1, z: 1, orientation: 0 }, 3)).toMatchObject({ x: 1, z: 4 });
    // une œuvre du hall n'a pas d'orientation : jamais de NaN, on la regarde depuis +z
    expect(devant({ x: 0, z: 2.2 })).toEqual({ x: 0, z: 4.6, yaw: 0, pitch: -0.12 });
    // une œuvre suspendue : on lève les yeux
    expect(devant({ x: 0, z: 0, orientation: 0, support: 'suspendu' }).pitch).toBeGreaterThan(0.3);
  });

  it('cache vingt lucioles, une par édition, et suit les places imposées', () => {
    const places = placerSalles(SALLES);
    const annees = Array.from({ length: 20 }, (_, i) => 2007 + i);
    const l = placerLucioles(places, annees, [{ annee: 2020, position: [1, 2, 3] }]);
    expect(l.map((x) => x.annee)).toEqual(annees);
    expect(l.find((x) => x.annee === 2020).position).toEqual([1, 2, 3]);
    expect(new Set(l.map((x) => x.position.join(','))).size).toBe(20);
  });

  it('choisit les phares du hall dans les données, une œuvre par place', () => {
    // les fiches marquent leurs phares : leur ordre fait foi, trois au plus
    const marquees = [fiche('c', 'climat'), fiche('a', 'sante'), fiche('b', 'espace'), fiche('d', 'savoir')];
    Object.assign(marquees[0], { phare: 3 });
    Object.assign(marquees[1], { phare: 1 });
    Object.assign(marquees[2], { phare: 2 });
    Object.assign(marquees[3], { phare: 4 });
    expect(pharesDu(marquees)).toEqual(['a', 'b', 'c']);
    // sans marque : les phares du hall
    expect(pharesDu([fiche('tuile-mer-2034', 'climat'), fiche('atelier-vaccins-2031', 'sante')])).toEqual(PHARES_DU_HALL);
    expect(pharesDu([])).toEqual(PHARES_DU_HALL);
  });

  it('les phares quittent les salles, les objets du manifeste vont sur un socle', () => {
    const fiches = [...OEUVRES, fiche('atelier-vaccins-2031', 'sante'), fiche('objet-2040', 'sante')];
    const plan = planMusee(SALLES, fiches, { objets: new Set(['objet-2040']) });
    expect(plan.phares).toEqual(PHARES_DU_HALL);
    const ids = plan.exposition.flatMap((e) => e.oeuvres.map((o) => o.id));
    expect(ids).not.toContain('atelier-vaccins-2031');
    const objet = plan.exposition.flatMap((e) => e.oeuvres).find((o) => o.id === 'objet-2040');
    expect(objet).toMatchObject({ forme: 'visuel', support: 'socle' });
  });

  it('ajoute la baie au-delà de la salle des 20 ans, sans rien déplacer d’autre', () => {
    const avec = [...SALLES, { id: 'baie', nom: 'La baie d’observation', type: 'special', ordre: 10 }];
    const sans = planMusee(SALLES, OEUVRES);
    const plan = planMusee(avec, OEUVRES);
    const finale = plan.places.find((p) => p.id === 'nuit-info');
    const baie = plan.places.find((p) => p.id === 'baie');
    // les mesures attendues par le module monde : 22 × 20 m, 8 m sous plafond, la vitre au nord
    expect(baie).toMatchObject({ x0: -11, x1: 11, z0: -93, z1: -73, hauteur: BAIE.hauteur, cote: 'fond', via: 'nuit-info', annexe: true, vitre: 'nord' });
    expect(baie.porte).toMatchObject({ x: 0, z: finale.z0, axe: 'x' });
    // les autres salles, leurs œuvres et les lucioles ne bougent pas
    const lieux = (p) => p.places.filter((s) => s.id !== 'baie').map(({ id, x0, x1, z0, z1 }) => ({ id, x0, x1, z0, z1 }));
    expect(lieux(plan)).toEqual(lieux(sans));
    expect(plan.lucioles).toEqual(sans.lucioles);
    expect(plan.exposition.filter((e) => e.salle.id !== 'baie').map((e) => e.oeuvres)).toEqual(sans.exposition.map((e) => e.oeuvres));
    // le mur nord des 20 ans est percé de la porte, la baie n'a pas de mur d'entrée en double
    const nordFinale = plan.murs.filter((m) => m.salle === 'nuit-info' && m.z0 === finale.z0 && m.z1 === finale.z0);
    expect(nordFinale).toHaveLength(2);
    for (const m of nordFinale) expect(m.x1 <= -1.3 || m.x0 >= 1.3).toBe(true);
    // il monte jusqu'au plafond de la baie
    for (const m of nordFinale) expect(m.hauteur).toBe(BAIE.hauteur);
    const mursBaie = plan.murs.filter((m) => m.salle === 'baie');
    // deux piliers et l'allège de la vitre, deux côtés, et les deux bouts de mur d'entrée qui dépassent des 20 ans
    expect(mursBaie).toHaveLength(7);
    expect(mursBaie.filter((m) => m.z0 === baie.z0 && m.z1 === baie.z0).map((m) => m.hauteur)).toEqual([BAIE.hauteur, BAIE.hauteur, BAIE.allege]);
    const entree = mursBaie.filter((m) => m.z0 === finale.z0 && m.z1 === finale.z0);
    expect(entree.map((m) => [m.x0, m.x1])).toEqual([
      [-11, -8],
      [8, 11],
    ]);
    expect(zoneDe(0, baie.cz, plan.places)).toBe('baie');
  });

  it('sans salle des 20 ans, la baie ferme la galerie avec son propre mur d’entrée', () => {
    const plan = planMusee([...SALLES.filter((s) => s.id !== 'nuit-info'), { id: 'baie', nom: 'Baie', ordre: 10 }], OEUVRES);
    const baie = plan.places.find((p) => p.id === 'baie');
    expect(baie).toMatchObject({ z1: GALERIE.z0, cote: 'nord', via: 'galerie' });
    expect(plan.murs.filter((m) => m.salle === 'baie')).toHaveLength(7);
  });

  it('ouvre l’aile du casino au fond de la salle de la machine, sans rien déplacer d’autre', () => {
    const avec = [...SALLES, { id: 'casino', nom: 'La salle de jeu des souvenirs', type: 'special', ordre: 11 }];
    const sans = planMusee(SALLES, OEUVRES);
    const plan = planMusee(avec, OEUVRES);
    const machine = plan.places.find((p) => p.id === 'machine');
    const casino = plan.places.find((p) => p.id === 'casino');
    expect(machine.cote).toBe('ouest');
    expect(casino).toMatchObject({ x1: machine.x0, x0: machine.x0 - AILE.largeur, cz: machine.cz, hauteur: AILE.hauteur, cote: 'aile', via: 'machine', versHote: 'est', annexe: true });
    expect(casino.z1 - casino.z0).toBe(AILE.profondeur);
    expect(casino.porte).toMatchObject({ x: machine.x0, z: machine.cz, axe: 'z', vers: 'casino' });
    // aucune salle n'en chevauche une autre
    for (const a of plan.places) for (const b of plan.places) if (a !== b) expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0).toBe(true);
    // les autres salles et les lucioles ne bougent pas ; le mur du fond de la machine est percé et monte à 6 m
    const lieux = (p) => p.places.filter((s) => s.id !== 'casino').map(({ id, x0, x1, z0, z1 }) => ({ id, x0, x1, z0, z1 }));
    expect(lieux(plan)).toEqual(lieux(sans));
    expect(plan.lucioles).toEqual(sans.lucioles);
    const fond = plan.murs.filter((m) => m.salle === 'machine' && m.x0 === machine.x0 && m.x1 === machine.x0);
    expect(fond).toHaveLength(2);
    for (const m of fond) expect(m.z1 <= machine.cz - 1.3 || m.z0 >= machine.cz + 1.3).toBe(true);
    for (const m of fond) expect(m.hauteur).toBe(AILE.hauteur);
    // l'aile : fond, deux côtés, et les deux bouts qui dépassent de la machine
    expect(plan.murs.filter((m) => m.salle === 'casino')).toHaveLength(5);
    // la borne de la machine quitte l'axe des deux portes
    const borne = plan.bornes.find((b) => b.salle === 'machine');
    expect(Math.abs(borne.position[1] - machine.cz)).toBeGreaterThan(2);
    expect(sans.bornes.find((b) => b.salle === 'machine').position[1]).toBe(machine.cz);
    expect(zoneDe(casino.cx, casino.cz, plan.places)).toBe('casino');
  });

  it('sans salle de la machine, pas d’aile ; une machine à l’est ouvre l’aile à l’est', () => {
    const sansHote = planMusee([...SALLES.filter((s) => s.id !== 'machine'), { id: 'casino', nom: 'Casino', ordre: 11 }], OEUVRES);
    expect(sansHote.places.find((p) => p.id === 'casino')).toBeUndefined();
    const ordre = SALLES.map((s) => (s.id === 'machine' ? { ...s, ordre: 8.5 } : s.id === 'labo' ? { ...s, ordre: 8 } : s));
    const plan = planMusee([...ordre, { id: 'casino', nom: 'Casino', ordre: 11 }], OEUVRES);
    const machine = plan.places.find((p) => p.id === 'machine');
    const casino = plan.places.find((p) => p.id === 'casino');
    expect(machine.cote).toBe('est');
    expect(casino).toMatchObject({ x0: machine.x1, x1: machine.x1 + AILE.largeur, versHote: 'ouest' });
  });

  it('assemble le plan : murs, exposition sans doublon, bornes des défis, zones', () => {
    const plan = planMusee(SALLES, OEUVRES);
    const ids = plan.exposition.flatMap((e) => e.oeuvres.map((o) => o.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of PHARES_DU_HALL) expect(ids).not.toContain(id);
    expect(plan.bornes.map((b) => b.salle).sort()).toEqual(Object.keys(BORNES).sort());
    expect(plan.lucioles).toHaveLength(20);
    expect(plan.murs.length).toBeGreaterThan(20);
    expect(zoneDe(0, 0, plan.places)).toBe('hall');
    expect(zoneDe(0, (GALERIE.z0 + GALERIE.z1) / 2, plan.places)).toBe('galerie');
    const sante = plan.places[0];
    expect(zoneDe(sante.cx, sante.cz, plan.places)).toBe('sante');
    expect(zoneDe(HALL.x1 + 50, 0, plan.places)).toBeNull();
  });
});
